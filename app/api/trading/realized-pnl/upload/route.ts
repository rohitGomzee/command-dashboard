import { NextRequest, NextResponse } from 'next/server';
import { appendLedgerEntries } from '../route';

// ============================================================================
// Realized P&L ingestion endpoint
// POST /api/trading/realized-pnl/upload
// Body: JSON { source, entries: [...] } OR text/csv (IndMoney export)
// ============================================================================

interface IncomingEntry {
  id?: string;
  source?: string;
  instrument?: string;
  symbol?: string;
  side?: string;
  quantity?: number;
  entryPrice?: number;
  exitPrice?: number;
  pnl?: number;
  currency?: string;
  openedAt?: string;
  closedAt?: string;
  ref?: string;
}

// Parse IndMoney trade-book CSV. Expected columns (varies by export):
//   Symbol, Buy Date, Sell Date, Qty, Buy Price, Sell Price, P&L, ...
// We try to be tolerant of column names.
function parseIndmoneyCsv(csv: string): IncomingEntry[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Parse header (handle quoted fields with commas)
  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = (...names: string[]) => {
    for (const n of names) {
      const i = header.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };

  const iSymbol = idx('symbol', 'scrip', 'trading symbol', 'instrument');
  const iBuyDate = idx('buy date', 'buy_date', 'entry date', 'trade date');
  const iSellDate = idx('sell date', 'sell_date', 'exit date');
  const iQty = idx('qty', 'quantity', 'shares');
  const iBuyPrice = idx('buy price', 'buy_price', 'entry price', 'avg buy price');
  const iSellPrice = idx('sell price', 'sell_price', 'exit price', 'avg sell price');
  const iPnl = idx('p&l', 'pnl', 'profit', 'profit/loss', 'net p&l', 'realized pnl');

  const out: IncomingEntry[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const symbol = iSymbol >= 0 ? cols[iSymbol]?.trim() : '';
    if (!symbol) continue;

    const upper = symbol.toUpperCase();
    let instrument: 'NIFTY' | 'BANKNIFTY' | 'OTHER' = 'OTHER';
    if (upper.startsWith('NIFTY')) instrument = 'NIFTY';
    else if (upper.startsWith('BANKNIFTY')) instrument = 'BANKNIFTY';

    const pnl = iPnl >= 0 ? parseFloat(cols[iPnl]?.replace(/[^\d.\-]/g, '') || '0') : 0;
    const qty = iQty >= 0 ? parseFloat(cols[iQty]?.replace(/[^\d.\-]/g, '') || '0') : 0;
    const buyPrice = iBuyPrice >= 0 ? parseFloat(cols[iBuyPrice]?.replace(/[^\d.\-]/g, '') || '0') : 0;
    const sellPrice = iSellPrice >= 0 ? parseFloat(cols[iSellPrice]?.replace(/[^\d.\-]/g, '') || '0') : 0;

    const closedAt = iSellDate >= 0 ? cols[iSellDate]?.trim() : '';
    const openedAt = iBuyDate >= 0 ? cols[iBuyDate]?.trim() : '';

    out.push({
      source: 'indmoney',
      instrument,
      symbol,
      quantity: qty || undefined,
      entryPrice: buyPrice || undefined,
      exitPrice: sellPrice || undefined,
      pnl,
      currency: 'INR',
      openedAt: openedAt || undefined,
      closedAt: closedAt || new Date().toISOString(),
      id: `indmoney:${symbol}:${closedAt}:${r}`,  // dedup key
    });
  }
  return out;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function normalizeEntries(raw: IncomingEntry[]): any[] {
  return raw
    .filter((e) => e && (e.pnl !== undefined || (e.exitPrice && e.entryPrice)))
    .map((e, i) => {
      const instRaw = (e.instrument || '').toUpperCase();
      let instrument: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD' | 'OTHER' = 'OTHER';
      if (instRaw === 'NIFTY' || instRaw.startsWith('NIFTY')) instrument = 'NIFTY';
      else if (instRaw === 'BANKNIFTY' || instRaw.startsWith('BANKNIFTY')) instrument = 'BANKNIFTY';
      else if (instRaw === 'BTCUSD' || instRaw.startsWith('BTC')) instrument = 'BTCUSD';
      else {
        const sym = (e.symbol || '').toUpperCase();
        if (sym.startsWith('NIFTY')) instrument = 'NIFTY';
        else if (sym.startsWith('BANKNIFTY')) instrument = 'BANKNIFTY';
        else if (sym.startsWith('BTC')) instrument = 'BTCUSD';
      }

      const pnl = Number(e.pnl ?? 0);
      const source = (e.source || 'manual').toLowerCase();
      const ref = e.ref || e.id || `manual:${e.symbol || ''}:${e.closedAt || ''}:${i}`;
      return {
        id: `${source}:${ref}`,
        source,
        instrument,
        symbol: e.symbol,
        side: e.side,
        quantity: e.quantity ? Number(e.quantity) : undefined,
        entryPrice: e.entryPrice ? Number(e.entryPrice) : undefined,
        exitPrice: e.exitPrice ? Number(e.exitPrice) : undefined,
        pnl,
        currency: e.currency || (instrument === 'BTCUSD' ? 'USD' : 'INR'),
        openedAt: e.openedAt || null,
        closedAt: e.closedAt || new Date().toISOString(),
        ref,
      };
    });
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';

  try {
    let rawEntries: IncomingEntry[] = [];

    if (contentType.includes('application/json')) {
      const body = await req.json();
      rawEntries = Array.isArray(body) ? body : (Array.isArray(body.entries) ? body.entries : []);
    } else if (contentType.includes('text/csv') || contentType.includes('text/plain')) {
      const csv = await req.text();
      rawEntries = parseIndmoneyCsv(csv);
    } else {
      return NextResponse.json({ error: 'unsupported content-type; use application/json or text/csv' }, { status: 415 });
    }

    if (rawEntries.length === 0) {
      return NextResponse.json({ added: 0, skipped: 0, note: 'no entries found' }, { status: 200 });
    }

    const entries = normalizeEntries(rawEntries);
    const { added, skipped, ledger } = appendLedgerEntries(entries);

    return NextResponse.json({
      added,
      skipped,
      received: rawEntries.length,
      normalized: entries.length,
      totals: ledger.totals,
      totalsByInstrument: ledger.totalsByInstrument,
    });
  } catch (e: any) {
    console.error('[realized-pnl/upload] error:', e);
    return NextResponse.json({ error: e?.message || 'ingest failed' }, { status: 500 });
  }
}