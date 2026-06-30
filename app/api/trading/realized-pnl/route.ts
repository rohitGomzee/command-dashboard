import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

// ============================================================================
// Realized P&L ledger (Stage 2)
// Cumulative realized P&L across all instruments and all time. Append-only.
//
// Storage: /data/realized-pnl.json (project-level, gitignored).
// Sources: Delta fills (auto-ingest), Dhan trades (auto-ingest), IndMoney CSV
// (manual upload via POST /upload). Idempotent — duplicate (source, ref) skipped.
// ============================================================================

const LEDGER_PATH = join(process.cwd(), 'data', 'realized-pnl.json');

interface LedgerEntry {
  id: string;            // source:id (e.g. delta:fill_id)
  source: 'delta' | 'dhan' | 'indmoney';
  instrument: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD' | 'OTHER';
  symbol?: string;
  side?: 'LONG' | 'SHORT' | 'BUY' | 'SELL';
  quantity?: number;
  entryPrice?: number;
  exitPrice?: number;
  pnl: number;           // realized P&L in account currency (USD for delta, INR for indian)
  commission?: number;   // realized commission in account currency (allocated from fills)
  commissionCurrency?: 'USD' | 'INR';
  currency: 'USD' | 'INR';
  openedAt?: string | null;
  closedAt: string;
  ref?: string;          // source trade/fill id for dedup
  raw?: any;
}

interface InstrumentTotals {
  pnl: number;
  pnlInr: number;
  tradeCount: number;
  wins: number;
  losses: number;
  commission?: number;
  commissionInr?: number;
  net?: number;
  netInr?: number;
}

interface Totals {
  pnl: number;
  pnlInr: number;
  tradeCount: number;
  wins: number;
  losses: number;
  lastUpdated: string;
  fxUsed: number;
  commission?: number;
  commissionInr?: number;
  net?: number;
  netInr?: number;
  gst?: number;
  netAfterGstInr?: number;
}

interface Ledger {
  version: number;
  createdAt: string;
  note: string;
  trades: LedgerEntry[];
  totalsByInstrument: Record<string, InstrumentTotals>;
  totalsBySource?: Record<string, any>;
  totals: Totals;
}

function emptyLedger(): Ledger {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    note: 'Cumulative realized P&L ledger. Append-only.',
    trades: [],
    totalsByInstrument: {
      NIFTY:     { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      BANKNIFTY: { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      BTCUSD:    { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      OTHER:     { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
    },
    totals: { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, lastUpdated: new Date().toISOString(), fxUsed: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0, gst: 0, netAfterGstInr: 0 },
  };
}

function loadLedger(): Ledger {
  if (!existsSync(LEDGER_PATH)) return emptyLedger();
  try {
    const raw = readFileSync(LEDGER_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Ledger;
    if (!parsed.trades) parsed.trades = [];
    if (!parsed.totalsByInstrument) parsed.totalsByInstrument = emptyLedger().totalsByInstrument;
    if (!parsed.totals) parsed.totals = emptyLedger().totals;
    return parsed;
  } catch (e) {
    console.error('[realized-pnl] failed to load ledger, starting fresh:', e);
    return emptyLedger();
  }
}

function saveLedger(ledger: Ledger): void {
  ledger.totals.lastUpdated = new Date().toISOString();
  writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

function recomputeTotals(ledger: Ledger): void {
  const by = ledger.totalsByInstrument;
  for (const k of Object.keys(by)) by[k] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 };

  // FX rate (USD→INR). Same default as live-positions route.
  const usdInr = Number(process.env.USD_TO_INR || 85);
  ledger.totals.fxUsed = usdInr;

  const toInr = (pnl: number, currency: string) =>
    (currency || '').toUpperCase() === 'USD' ? pnl * usdInr : pnl;

  // Summary aggregates (e.g. FY 25-26 F&O_SUMMARY) are tracked separately and
  // excluded from active trading totals. They are accessible via the
  // summaries field but do not inflate pnlInr / tradeCount.
  const summaries = (ledger.trades as any[]).filter(t => t.kind === 'summary');
  const activeTrades = (ledger.trades as any[]).filter(t => t.kind !== 'summary');

  let totalPnlRaw = 0;
  let totalPnlInr = 0;
  let totalCommissionRaw = 0;
  let totalCommissionInr = 0;
  let totalTrades = 0;
  let wins = 0;
  let losses = 0;

  for (const t of activeTrades) {
    const inst = t.instrument || 'OTHER';
    if (!by[inst]) by[inst] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 };
    const pnl = t.pnl || 0;
    // Prefer stored pnlInr (authoritative for INR-native trades) when present;
    // fall back to converting pnl via toInr.
    const pnlInr = t.pnlInr != null ? t.pnlInr : toInr(pnl, t.currency);
    const comm = t.commission || 0;
    const commInr = t.commissionInr != null ? t.commissionInr : toInr(comm, t.commissionCurrency || t.currency || 'USD');

    by[inst].pnl += pnl;
    by[inst].pnlInr += pnlInr;
    by[inst].commission = (by[inst].commission || 0) + comm;
    by[inst].commissionInr = (by[inst].commissionInr || 0) + commInr;
    by[inst].net = (by[inst].pnl || 0) - (by[inst].commission || 0);
    by[inst].netInr = (by[inst].pnlInr || 0) - (by[inst].commissionInr || 0);
    by[inst].tradeCount += 1;
    if (pnl > 0) by[inst].wins += 1;
    else if (pnl < 0) by[inst].losses += 1;

    totalPnlRaw += pnl;
    totalPnlInr += pnlInr;
    totalCommissionRaw += comm;
    totalCommissionInr += commInr;
    totalTrades += 1;
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
  }

  ledger.totals.pnl = totalPnlRaw;
  ledger.totals.pnlInr = totalPnlInr;
  ledger.totals.commission = totalCommissionRaw;
  ledger.totals.commissionInr = totalCommissionInr;
  ledger.totals.net = totalPnlRaw - totalCommissionRaw;
  ledger.totals.netInr = totalPnlInr - totalCommissionInr;
  // GST @ 18% IGST on top of base commission (Delta's reported commission already includes GST;
  // we expose a derived gross-of-GST figure for the breakdown modal).
  ledger.totals.gst = totalCommissionInr * 18 / 118;
  ledger.totals.netAfterGstInr = totalPnlInr - totalCommissionInr;
  ledger.totals.tradeCount = totalTrades;
  ledger.totals.wins = wins;
  ledger.totals.losses = losses;

  // Build totalsBySource from active trades (excludes summaries)
  // Map ledger source keys to display keys for the 4-card dashboard:
  //   delta        → btcusd        (BTCUSD futures on Delta Exchange)
  //   indmoney-tax → indian-fno    (Indian F&O from IndMoney tax reports)
  //   indmoney-stocks → indian-stocks (future, equity delivery on IndMoney)
  //   us-stocks    → us-stocks     (future, US equities)
  const bySource: Record<string, { pnl: number; pnlInr: number; tradeCount: number; wins: number; losses: number; commissionInr: number; netInr: number }> = {};
  for (const t of activeTrades) {
    let src = t.source || 'unknown';
    if (src === 'delta') src = 'btcusd';
    if (src === 'indmoney-tax') src = 'indian-fno';
    if (!bySource[src]) bySource[src] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commissionInr: 0, netInr: 0 };
    const tp = t.pnl || 0;
    const tpi = t.pnlInr != null ? t.pnlInr : toInr(tp, t.currency);
    const tc = t.commission || 0;
    const tci = t.commissionInr != null ? t.commissionInr : toInr(tc, t.commissionCurrency || t.currency || 'USD');
    bySource[src].pnl += tp;
    bySource[src].pnlInr += tpi;
    bySource[src].commissionInr += tci;
    bySource[src].netInr = bySource[src].pnlInr - bySource[src].commissionInr;
    bySource[src].tradeCount += 1;
    if (tp > 0) bySource[src].wins += 1;
    else if (tp < 0) bySource[src].losses += 1;
  }
  ledger.totalsBySource = bySource;
}

export function appendLedgerEntries(entries: LedgerEntry[]): { added: number; skipped: number; ledger: Ledger } {
  const ledger = loadLedger();
  const existingIds = new Set(ledger.trades.map((t) => t.id));
  let added = 0;
  let skipped = 0;

  for (const e of entries) {
    if (!e.id || !e.pnl || !e.source) {
      skipped += 1;
      continue;
    }
    if (existingIds.has(e.id)) {
      skipped += 1;
      continue;
    }
    ledger.trades.push(e);
    existingIds.add(e.id);
    added += 1;
  }

  if (added > 0) {
    ledger.trades.sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
    recomputeTotals(ledger);
    saveLedger(ledger);
  }

  return { added, skipped, ledger };
}

export async function GET(req: NextRequest) {
  const ledger = loadLedger();
  // Always recompute on GET so pnlInr stays in sync (no separate persist path).
  recomputeTotals(ledger);
  saveLedger(ledger);
  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10) || 50, 500);

  // Optional: filter by instrument or source.
  // Source aliases for the 4-card dashboard layout:
  //   btcusd        → ledger source 'delta' (BTCUSD futures)
  //   indian-fno    → ledger source 'indmoney-tax' (F&O options tax reports)
  //   indian-stocks → ledger source 'indmoney-stocks' (future)
  //   us-stocks     → ledger source 'us-stocks' (future)
  const instrument = searchParams.get('instrument');
  const source = searchParams.get('source');
  const SOURCE_ALIAS: Record<string, string[]> = {
    'btcusd':        ['delta'],
    'indian-fno':    ['indmoney-tax', 'indmoney'],   // accept both legacy and new
    'indian-stocks': ['indmoney-stocks'],
    'us-stocks':     ['us-stocks'],
  };
  const INSTRUMENT_ALIAS: Record<string, string[]> = {
    'btcusd':        ['BTCUSD'],
    'indian-fno':    ['NIFTY', 'SENSEX', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'BANKEX', 'F&O_SUMMARY'],
    'indian-stocks': [],  // future: equity tickers
    'us-stocks':     [],  // future: US tickers
  };

  let trades = ledger.trades;
  if (instrument) trades = trades.filter((t) => t.instrument === instrument.toUpperCase());
  if (source) {
    const key = source.toLowerCase();
    const aliasSources = SOURCE_ALIAS[key];
    const aliasInstruments = INSTRUMENT_ALIAS[key];
    if (aliasSources) {
      trades = trades.filter((t) => {
        const srcMatch = aliasSources.includes((t.source || '').toLowerCase());
        if (!srcMatch) return false;
        // If alias also specifies instruments, intersect
        if (aliasInstruments && aliasInstruments.length > 0) {
          return aliasInstruments.includes(t.instrument || '');
        }
        return true;
      });
    } else {
      // Unrecognized source key — return empty
      trades = [];
    }
  }

  // Pull summary aggregates for the response (excluded from active totals)
  const summaries = (ledger.trades as any[]).filter(t => t.kind === 'summary');

  // Month-wise breakdown for the requested scope (default = all trades).
  const fxRate = ledger.totals.fxUsed || Number(process.env.USD_TO_INR || 85);
  const byMonth: Record<string, { pnlInr: number; commissionInr: number; netInr: number; tradeCount: number; wins: number; losses: number }> = {};
  for (const t of trades) {
    const month = (t.closedAt || '').substring(0, 7);
    if (!month) continue;
    if (!byMonth[month]) byMonth[month] = { pnlInr: 0, commissionInr: 0, netInr: 0, tradeCount: 0, wins: 0, losses: 0 };
    const pnlInr = (t.currency || '').toUpperCase() === 'USD' ? (t.pnl || 0) * fxRate : (t.pnl || 0);
    const commInr = ((t.commissionCurrency || t.currency || 'USD') as string).toUpperCase() === 'USD'
      ? (t.commission || 0) * fxRate
      : (t.commission || 0);
    byMonth[month].pnlInr += pnlInr;
    byMonth[month].commissionInr += commInr;
    byMonth[month].netInr += pnlInr - commInr;
    byMonth[month].tradeCount += 1;
    if ((t.pnl || 0) > 0) byMonth[month].wins += 1;
    else if ((t.pnl || 0) < 0) byMonth[month].losses += 1;
  }

  return NextResponse.json({
    totals: ledger.totals,
    totalsByInstrument: ledger.totalsByInstrument,
    totalsBySource: ledger.totalsBySource || {},
    byMonth,
    summaries: summaries.map(s => ({ id: s.id, symbol: s.symbol, pnlInr: s.pnlInr, commissionInr: s.commissionInr, fy: s.fy, note: s.note })),
    recentTrades: trades.slice(0, limit),
    totalTradesAll: ledger.trades.length,
    lastUpdated: ledger.totals.lastUpdated,
  });
}