import { NextRequest, NextResponse } from 'next/server';
import https from 'https';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const WATCHLIST_PATH = join(process.cwd(), 'data', 'watchlist.json');

interface Quote {
  symbol: string;
  region: 'IN' | 'US';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  prevClose: number | null;
  source: string;
}

interface CacheEntry {
  data: Quote[];
  expiresAt: number;
}

// In-memory cache: 30s TTL — protects Yahoo from a hammering refresh loop
const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30_000;

function readWatchlist(): { indian: Array<{symbol: string; name: string}>; us: Array<{symbol: string; name: string; exchange?: string}> } {
  if (!existsSync(WATCHLIST_PATH)) return { indian: [], us: [] };
  try {
    return JSON.parse(readFileSync(WATCHLIST_PATH, 'utf-8'));
  } catch {
    return { indian: [], us: [] };
  }
}

function fetchYahooChart(yahooSymbol: string, timeoutMs = 6000): Promise<{ price: number | null; prevClose: number | null }> {
  return new Promise((resolve) => {
    const req = https.request({
      method: 'GET',
      hostname: 'query1.finance.yahoo.com',
      path: `/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=2d`,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/json',
      },
      timeout: timeoutMs,
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try {
          const j = JSON.parse(chunks);
          const m = j?.chart?.result?.[0]?.meta;
          if (!m || m.regularMarketPrice == null) {
            resolve({ price: null, prevClose: null });
            return;
          }
          resolve({
            price: parseFloat(m.regularMarketPrice),
            prevClose: parseFloat(m.chartPreviousClose),
          });
        } catch {
          resolve({ price: null, prevClose: null });
        }
      });
    });
    req.on('error', () => resolve({ price: null, prevClose: null }));
    req.on('timeout', () => { req.destroy(new Error('timeout')); resolve({ price: null, prevClose: null }); });
    req.end();
  });
}

function toQuote(symbol: string, region: 'IN' | 'US', result: { price: number | null; prevClose: number | null }): Quote {
  if (result.price == null || result.prevClose == null || result.prevClose === 0) {
    return { symbol, region, price: null, change: null, changePercent: null, prevClose: null, source: 'yahoo-empty' };
  }
  const change = +(result.price - result.prevClose).toFixed(2);
  const changePct = +(((result.price - result.prevClose) / result.prevClose) * 100).toFixed(2);
  return {
    symbol,
    region,
    price: result.price,
    change,
    changePercent: changePct,
    prevClose: result.prevClose,
    source: 'yahoo-finance',
  };
}

export async function GET(req: NextRequest) {
  const cacheKey = 'all';
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json({
      quotes: cached.data,
      lastUpdated: new Date(cached.expiresAt - CACHE_TTL_MS).toISOString(),
      cached: true,
      refreshMs: CACHE_TTL_MS,
    });
  }

  const wl = readWatchlist();
  const tasks: Array<{ sym: string; region: 'IN' | 'US'; yahooSym: string }> = [];
  for (const e of wl.indian) tasks.push({ sym: e.symbol, region: 'IN', yahooSym: `${e.symbol}.NS` });
  for (const e of wl.us) tasks.push({ sym: e.symbol, region: 'US', yahooSym: e.symbol });

  if (tasks.length === 0) {
    return NextResponse.json({ quotes: [], lastUpdated: new Date().toISOString(), cached: false, refreshMs: CACHE_TTL_MS });
  }

  const results = await Promise.all(tasks.map(t => fetchYahooChart(t.yahooSym)));
  const quotes: Quote[] = tasks.map((t, i) => toQuote(t.sym, t.region, results[i]));

  cache.set(cacheKey, { data: quotes, expiresAt: now + CACHE_TTL_MS });

  return NextResponse.json({
    quotes,
    lastUpdated: new Date(now).toISOString(),
    cached: false,
    refreshMs: CACHE_TTL_MS,
  });
}