import { NextResponse } from 'next/server';

// Dhan API Configuration (24h tokens — refresh daily via Dhan app)
const DHAN_CONFIG = {
  baseUrl: 'https://api.dhan.co',
  accessToken: process.env.DHAN_ACCESS_TOKEN || '',
  clientId: process.env.DHAN_CLIENT_ID || '1110924063',
};

// Index security IDs (Dhan IDX_I segment)
// 13 = NIFTY 50, 25 = BANKNIFTY (verified live 2026-06-22)
const INDICES = {
  NIFTY: { segment: 'IDX_I', securityId: 13, symbol: 'NIFTY' },
  BANKNIFTY: { segment: 'IDX_I', securityId: 25, symbol: 'BANKNIFTY' },
};

interface DhanQuote {
  last_price?: number;
  ohlc?: { open: number; close: number; high: number; low: number };
  volume?: number;
  oi?: number;
  net_change?: number;
}

interface IndexRow {
  symbol: string;
  lastPrice: number;
  change: number;
  pChange: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  source: string;
}

// Process-wide token bucket: Dhan quote rate limit is 1 req/sec
let lastDhanCallAt = 0;
async function dhanRateGate(): Promise<void> {
  const minGapMs = 1100; // 1.1s — safely below the 1 req/sec ceiling
  const now = Date.now();
  const wait = Math.max(0, lastDhanCallAt + minGapMs - now);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastDhanCallAt = Date.now();
}

async function dhanFetchWithRetry(
  url: string,
  body: Record<string, number[]>,
  label: string,
  maxRetries = 2,
): Promise<any> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await dhanRateGate();
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'access-token': DHAN_CONFIG.accessToken,
          'Content-Type': 'application/json',
          'client-id': DHAN_CONFIG.clientId,
        },
        body: JSON.stringify(body),
      });
      if (r.status === 429) {
        // Rate-limit hit: back off exponentially and retry
        const backoff = 1500 * Math.pow(2, attempt);
        console.warn(`[Dhan] ${label} 429 — backoff ${backoff}ms (attempt ${attempt + 1})`);
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }
      if (r.status === 401) {
        // Auth: surface immediately, don't retry
        const txt = await r.text();
        throw new Error(`Dhan ${label} 401: ${txt.slice(0, 200)}`);
      }
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`Dhan ${label} ${r.status}: ${txt.slice(0, 200)}`);
      }
      const j = await r.json();
      if (j.status !== 'success') {
        throw new Error(`Dhan ${label} failed: ${JSON.stringify(j.data)}`);
      }
      return j;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (lastErr.message.includes('401')) throw lastErr; // don't retry auth errors
      if (attempt < maxRetries) {
        const backoff = 800 * Math.pow(2, attempt);
        console.warn(`[Dhan] ${label} error — retry ${attempt + 1}/${maxRetries} after ${backoff}ms: ${lastErr.message}`);
        await new Promise(r => setTimeout(r, backoff));
      }
    }
  }
  throw lastErr || new Error(`Dhan ${label} exhausted retries`);
}

function buildDhanBody(segIdPairs: Array<[string, number]>): Record<string, number[]> {
  const body: Record<string, number[]> = {};
  for (const [seg, id] of segIdPairs) {
    if (!body[seg]) body[seg] = [];
    body[seg].push(id);
  }
  return body;
}

async function fetchDhanLTP(segIdPairs: Array<[string, number]>): Promise<Record<string, DhanQuote>> {
  if (segIdPairs.length === 0) return {};
  const j = await dhanFetchWithRetry(
    `${DHAN_CONFIG.baseUrl}/v2/marketfeed/ltp`,
    buildDhanBody(segIdPairs),
    'LTP',
  );
  const out: Record<string, DhanQuote> = {};
  for (const [seg, ids] of Object.entries(j.data || {})) {
    for (const [idStr, quote] of Object.entries(ids as Record<string, DhanQuote>)) {
      out[`${seg}:${idStr}`] = quote;
    }
  }
  return out;
}

async function fetchDhanOHLC(segIdPairs: Array<[string, number]>): Promise<Record<string, DhanQuote>> {
  if (segIdPairs.length === 0) return {};
  const j = await dhanFetchWithRetry(
    `${DHAN_CONFIG.baseUrl}/v2/marketfeed/ohlc`,
    buildDhanBody(segIdPairs),
    'OHLC',
  );
  const out: Record<string, DhanQuote> = {};
  for (const [seg, ids] of Object.entries(j.data || {})) {
    for (const [idStr, quote] of Object.entries(ids as Record<string, DhanQuote>)) {
      out[`${seg}:${idStr}`] = quote;
    }
  }
  return out;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') || 'all';

  const results: any = {
    timestamp: new Date().toISOString(),
    source: 'dhan-live',
    token_configured: !!DHAN_CONFIG.accessToken,
  };

  if (!DHAN_CONFIG.accessToken) {
    return NextResponse.json({
      ...results,
      source: 'dhan-no-token',
      error: 'DHAN_ACCESS_TOKEN not configured',
    }, { status: 503 });
  }

  if (type === 'all' || type === 'indices') {
    try {
      const segIdPairs: Array<[string, number]> = [
        [INDICES.NIFTY.segment, INDICES.NIFTY.securityId],
        [INDICES.BANKNIFTY.segment, INDICES.BANKNIFTY.securityId],
      ];

      // Single /quote call returns LTP + OHLC + depth in one round-trip
      // (halves Dhan quota and removes the 1.1s inter-call delay)
      const j = await dhanFetchWithRetry(
        `${DHAN_CONFIG.baseUrl}/v2/marketfeed/quote`,
        buildDhanBody(segIdPairs),
        'QUOTE',
      );
      const quoteMap: Record<string, DhanQuote> = {};
      for (const [seg, ids] of Object.entries(j.data || {})) {
        for (const [idStr, quote] of Object.entries(ids as Record<string, DhanQuote>)) {
          quoteMap[`${seg}:${idStr}`] = quote;
        }
      }

      const rows: IndexRow[] = [];
      for (const idx of [INDICES.NIFTY, INDICES.BANKNIFTY]) {
        const key = `${idx.segment}:${idx.securityId}`;
        const q = quoteMap[key];
        const ltp = q?.last_price ?? 0;
        const ohlc = q?.ohlc;
        const prevClose = ohlc?.close ?? 0;
        const change = ltp - prevClose;
        const pChange = prevClose > 0 ? (change / prevClose) * 100 : 0;
        rows.push({
          symbol: idx.symbol,
          lastPrice: ltp,
          change: Number(change.toFixed(2)),
          pChange: Number(pChange.toFixed(2)),
          open: ohlc?.open ?? 0,
          high: ohlc?.high ?? 0,
          low: ohlc?.low ?? 0,
          prevClose,
          source: 'dhan-live',
        });
      }

      results.indices = rows;
      results.source = 'dhan-live';
    } catch (err) {
      console.error('[Dhan] error:', err);
      results.source = 'dhan-error';
      results.error_message = err instanceof Error ? err.message : String(err);
      results.indices = [];
    }
  }

  return NextResponse.json(results);
}