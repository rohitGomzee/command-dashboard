import { NextResponse } from 'next/server';
import { createHmac } from 'crypto';

// ============================================================================
// Live positions route (Stage 1)
// Pulls OPEN positions from Delta Exchange (BTCUSD perp) and Dhan (NIFTY/BANKNIFTY options)
// in parallel. Realized P&L (closed trades) is a separate route.
//
// Delta: requires HMAC-SHA256 signing of (method + timestamp + path + body).
//        /v2/positions requires underlying_asset_symbol or product_id query param.
//        Delta returns only size+entry_price; mark price comes from /v2/tickers.
// Dhan:  GET /v2/positions (no body) returns all positions across segments.
//
// Sources are isolated so a failure in one doesn't break the other.
// ============================================================================

const DELTA_BASE = 'https://api.india.delta.exchange';
const DHAN_BASE  = 'https://api.dhan.co';

const DELTA_KEY    = (process.env.DELTA_API_KEY    || '').trim();
const DELTA_SECRET = (process.env.DELTA_API_SECRET || '').trim();
const DHAN_TOKEN   = (process.env.DHAN_ACCESS_TOKEN || '').trim();
const DHAN_CLIENT  = (process.env.DHAN_CLIENT_ID   || '').trim();

export const dynamic = 'force-dynamic';
export const maxDuration = 20;

// -------- Types --------------------------------------------------------------

export interface LivePosition {
  id: string;
  instrument: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD' | 'OTHER';
  underlying: string;
  side: 'LONG' | 'SHORT';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  contractMultiplier: number;
  marginUsed?: number;
  openedAt: string | null;
  source: string;
  raw?: any;
}

interface LivePositionsResponse {
  positions: LivePosition[];
  byInstrument: {
    nifty: LivePosition[];
    banknifty: LivePosition[];
    btcusd: LivePosition[];
  };
  totals: {
    niftyUnrealized: number;
    bankniftyUnrealized: number;
    btcusdUnrealized: number;
    totalUnrealized: number;
    positionCount: number;
  };
  capital: {
    delta:     { balance: number; currency: 'USD'; balanceInr: number; ok: boolean; error?: string };
    dhan:      { balance: number; currency: 'INR'; balanceInr: number; ok: boolean; error?: string };
    indmoney:  { balance: number; currency: 'INR'; balanceInr: number; ok: boolean; error?: string; note?: string };
    totalInr:  number;
    fxUsed:    number;
  };
  sources: {
    delta: { ok: boolean; error?: string; ts: string };
    dhan:  { ok: boolean; error?: string; ts: string };
  };
  timestamp: string;
}

// -------- Delta: signed REST -----------------------------------------------

async function deltaSignedGet(path: string, timeoutMs = 6000): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  if (!DELTA_KEY || !DELTA_SECRET) {
    return { ok: false, status: 0, data: null, error: 'delta_not_configured' };
  }
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const message = 'GET' + timestamp + path;
  const signature = createHmac('sha256', DELTA_SECRET).update(message).digest('hex');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${DELTA_BASE}${path}`, {
      method: 'GET',
      headers: {
        'api-key': DELTA_KEY,
        'timestamp': timestamp,
        'signature': signature,
        'User-Agent': 'Mozilla/5.0',
      },
      signal: ctrl.signal,
    });
    const txt = await res.text();
    let json: any = txt;
    try { json = JSON.parse(txt); } catch {}
    return { ok: res.ok, status: res.status, data: json };
  } catch (e: any) {
    return { ok: false, status: 0, data: null, error: e?.name === 'AbortError' ? 'timeout' : e?.message || 'fetch_error' };
  } finally {
    clearTimeout(timer);
  }
}

// Delta contract multipliers (per contract). For BTCUSD perp = 1 contract = 0.001 BTC
// (so 1 contract notional at $64k â‰ˆ $64, 45 contracts â‰ˆ $2,880 notional)
const DELTA_CONTRACT_MULTIPLIERS: Record<string, number> = {
  BTCUSD: 0.001,
  ETHUSD: 0.01,
};

async function fetchDeltaPositions(): Promise<{ ok: boolean; positions: LivePosition[]; error?: string; ts: string }> {
  const ts = new Date().toISOString();

  // 1) Get all open positions for underlying BTC (user trades BTCUSD).
  // 2) Get mark price for BTCUSD product_id 27.
  const [posRes, tickerRes] = await Promise.all([
    deltaSignedGet('/v2/positions?underlying_asset_symbol=BTC'),
    deltaSignedGet('/v2/tickers/BTCUSD'),
  ]);

  if (!posRes.ok) {
    const code = posRes.data?.error?.code || `http_${posRes.status}`;
    return { ok: false, positions: [], error: code, ts };
  }

  const markPrice = parseFloat(tickerRes.data?.result?.mark_price ?? '0') || 0;
  const rows: any[] = Array.isArray(posRes.data?.result) ? posRes.data.result : [];

  const positions: LivePosition[] = [];
  for (const r of rows) {
    const size = Number(r.size ?? r.contract_size ?? 0);
    if (!size) continue;

    const symbol: string = r.product_symbol || r.symbol || '';
    const upper = symbol.toUpperCase();
    let instrument: LivePosition['instrument'] = 'OTHER';
    if (upper === 'BTCUSD' || upper.startsWith('BTC')) instrument = 'BTCUSD';

    const sideRaw = (r.side || '').toString().toLowerCase();
    // If side missing but size positive, assume long (Delta default for spot-style perps)
    const side: 'LONG' | 'SHORT' = sideRaw === 'short' || sideRaw === 'sell' ? 'SHORT' : 'LONG';

    const entryPrice = Number(r.entry_price ?? r.avg_entry_price ?? 0);
    const multiplier = DELTA_CONTRACT_MULTIPLIERS[upper] ?? 0.001;
    // Unrealized PnL in USD: size Ã— (mark - entry) Ã— multiplier Ã— side_sign
    const sideSign = side === 'LONG' ? 1 : -1;
    const unrealized = (markPrice && entryPrice)
      ? size * (markPrice - entryPrice) * multiplier * sideSign
      : 0;

    positions.push({
      id: `delta:${r.product_id ?? symbol}`,
      instrument,
      underlying: symbol,
      side,
      size,
      entryPrice,
      markPrice,
      unrealizedPnl: unrealized,
      contractMultiplier: multiplier,
      openedAt: r.created_at || r.updated_at || null,
      source: 'delta',
      raw: r,
    });
  }
  return { ok: true, positions, ts };
}

// -------- Dhan: positions (GET, no body) ----------------------------------

async function fetchDhanPositions(): Promise<{ ok: boolean; positions: LivePosition[]; error?: string; ts: string }> {
  const ts = new Date().toISOString();
  if (!DHAN_TOKEN || !DHAN_CLIENT) {
    return { ok: false, positions: [], error: 'dhan_not_configured', ts };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${DHAN_BASE}/v2/positions`, {
      method: 'GET',
      headers: {
        'access-token': DHAN_TOKEN,
        'client-id': DHAN_CLIENT,
      },
      signal: ctrl.signal,
    });
    const txt = await res.text();
    let json: any = txt;
    try { json = JSON.parse(txt); } catch {}
    if (!res.ok) {
      return { ok: false, positions: [], error: `http_${res.status}:${(txt || '').slice(0, 100)}`, ts };
    }

    // Dhan /v2/positions (GET) returns an array directly: [ ... ]
    const rows: any[] = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
    const positions: LivePosition[] = [];
    for (const p of rows) {
      const netQty = Number(p.netQty ?? p.quantity ?? 0);
      if (!netQty) continue;

      const exchange = (p.exchangeSegment || '').toUpperCase();
      const securityId = String(p.securityId ?? '');
      const tradingSymbol: string = (p.tradingSymbol || p.symbol || '').toUpperCase();

      // Classify: NIFTY / BANKNIFTY by trading symbol prefix
      let instrument: LivePosition['instrument'] = 'OTHER';
      if (tradingSymbol.startsWith('NIFTY')) instrument = 'NIFTY';
      else if (tradingSymbol.startsWith('BANKNIFTY') || tradingSymbol.startsWith('BANKEX')) instrument = 'BANKNIFTY';

      const side: 'LONG' | 'SHORT' = netQty > 0 ? 'LONG' : 'SHORT';
      const entryPrice = Number(p.buyAvg ?? p.costPrice ?? p.avgPrice ?? 0);
      const markPrice  = Number(p.ltp ?? p.lastTradedPrice ?? entryPrice);

      // Dhan provides unrealizedProfit directly; fall back to qty * (ltp - avg)
      let unrealized = Number(p.unrealizedProfit ?? p.unrealized_pnl ?? p.markToMarket ?? 0);
      if (!unrealized && entryPrice && markPrice) {
        unrealized = netQty * (markPrice - entryPrice);
      }

      positions.push({
        id: `dhan:${exchange}:${securityId}:${tradingSymbol}`,
        instrument,
        underlying: tradingSymbol || securityId,
        side,
        size: Math.abs(netQty),
        entryPrice,
        markPrice,
        unrealizedPnl: unrealized,
        contractMultiplier: 1,
        marginUsed: Number(p.realizedPnl ?? p.marginUsed ?? 0) || undefined,
        openedAt: p.exchangeTradeTime || p.tradeDate || null,
        source: 'dhan',
        raw: p,
      });
    }
    return { ok: true, positions, ts };
  } catch (e: any) {
    return { ok: false, positions: [], error: e?.name === 'AbortError' ? 'timeout' : e?.message || 'fetch_error', ts };
  } finally {
    clearTimeout(timer);
  }
}

// -------- Capital: Delta wallet + Dhan funds + IndMoney (manual) ----------

async function fetchDeltaCapital(): Promise<{ ok: boolean; balance: number; error?: string }> {
  if (!DELTA_KEY || !DELTA_SECRET) {
    return { ok: false, balance: 0, error: 'delta_not_configured' };
  }
  const r = await deltaSignedGet('/v2/wallet/balances');
  if (!r.ok) {
    return { ok: false, balance: 0, error: r.data?.error?.code || `http_${r.status}` };
  }
  // Pick USD balance (asset_symbol === 'USD'). Ignore REF_USD and others.
  const rows: any[] = Array.isArray(r.data?.result) ? r.data.result : [];
  const usd = rows.find((x) => (x.asset_symbol || '').toUpperCase() === 'USD');
  const bal = parseFloat(usd?.balance || '0') || 0;
  return { ok: true, balance: bal };
}

async function fetchDhanCapital(): Promise<{ ok: boolean; balance: number; error?: string }> {
  if (!DHAN_TOKEN || !DHAN_CLIENT) {
    return { ok: false, balance: 0, error: 'dhan_not_configured' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${DHAN_BASE}/v2/fundlimit`, {
      method: 'GET',
      headers: { 'access-token': DHAN_TOKEN, 'client-id': DHAN_CLIENT },
      signal: ctrl.signal,
    });
    const txt = await res.text();
    let json: any = txt;
    try { json = JSON.parse(txt); } catch {}
    if (!res.ok) {
      return { ok: false, balance: 0, error: `http_${res.status}:${(txt || '').slice(0, 100)}` };
    }
    const bal = parseFloat(json?.availabelBalance ?? json?.availableBalance ?? '0') || 0;
    return { ok: true, balance: bal };
  } catch (e: any) {
    return { ok: false, balance: 0, error: e?.name === 'AbortError' ? 'timeout' : e?.message || 'fetch_error' };
  } finally {
    clearTimeout(timer);
  }
}

// -------- Route handler -----------------------------------------------------

export async function GET() {
  const [delta, dhan, deltaCap, dhanCap] = await Promise.all([
    fetchDeltaPositions(),
    fetchDhanPositions(),
    fetchDeltaCapital(),
    fetchDhanCapital(),
  ]);

  // Capital: env-driven for IndMoney (no API). USD→INR conversion via env var.
  const indmoneyCapitalInr = Number(process.env.INDMONEY_CAPITAL_INR || 0);
  const usdInr = Number(process.env.USD_TO_INR || 85);

  const capital = {
    delta:    { balance: deltaCap.balance, currency: 'USD' as const, balanceInr: deltaCap.balance * usdInr, ok: deltaCap.ok, error: deltaCap.error },
    dhan:     { balance: dhanCap.balance,  currency: 'INR' as const, balanceInr: dhanCap.balance, ok: dhanCap.ok, error: dhanCap.error },
    indmoney: {
      balance: indmoneyCapitalInr,
      currency: 'INR' as const,
      balanceInr: indmoneyCapitalInr,
      ok: indmoneyCapitalInr > 0,
      note: indmoneyCapitalInr > 0 ? undefined : 'set INDMONEY_CAPITAL_INR env var (no API)',
    },
    totalInr: (deltaCap.balance * usdInr) + dhanCap.balance + indmoneyCapitalInr,
    fxUsed: usdInr,
  };

  const all: LivePosition[] = [...delta.positions, ...dhan.positions];

  const byInstrument = {
    nifty:     all.filter((p) => p.instrument === 'NIFTY'),
    banknifty: all.filter((p) => p.instrument === 'BANKNIFTY'),
    btcusd:    all.filter((p) => p.instrument === 'BTCUSD'),
  };

  const sumUnrealized = (arr: LivePosition[]) => arr.reduce((s, p) => s + (p.unrealizedPnl || 0), 0);

  const response: LivePositionsResponse = {
    positions: all,
    byInstrument,
    totals: {
      niftyUnrealized:     sumUnrealized(byInstrument.nifty),
      bankniftyUnrealized: sumUnrealized(byInstrument.banknifty),
      btcusdUnrealized:    sumUnrealized(byInstrument.btcusd),
      totalUnrealized:     sumUnrealized(all),
      positionCount:       all.length,
    },
    capital,
    sources: {
      delta: { ok: delta.ok, error: delta.error, ts: delta.ts },
      dhan:  { ok: dhan.ok,  error: dhan.error,  ts: dhan.ts  },
    },
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(response);
}