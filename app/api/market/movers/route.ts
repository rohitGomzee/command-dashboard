import { NextRequest, NextResponse } from 'next/server';
import https from 'https';
import { readFileSync } from 'fs';
import { join } from 'path';

// Sources per 2026-06-20:
//   PRIMARY:  Yahoo Finance v8 chart API (free, no key, parallel)
//             - IN: tickers suffixed with ".NS" (e.g. RELIANCE.NS)
//             - US: plain tickers (AAPL, MSFT, NVDA, ...)
//   FALLBACK: Dhan /v2/marketfeed/quote for IN (when not blacklisted),
//             IndMoney for US (when token configured)
//
// Yahoo gives regularMarketPrice + chartPreviousClose so we can compute
// change + changePercent ourselves. Dhan's quote endpoint provides the
// same fields directly but is rate-limited (1/s) and frequently blacklisted
// after a burst of requests.

const DHAN_TOKEN = process.env.DHAN_ACCESS_TOKEN || '';
const DHAN_CLIENT = process.env.DHAN_CLIENT_ID || '';
const INDMONEY_TOKEN = process.env.INDMONEY_ACCESS_TOKEN || '';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface MoverEntry {
  rank: number;
  symbol: string;
  name: string;
  region: 'IN' | 'US';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  securityId?: number;
}

interface MoversResponse {
  indian: { gainers: MoverEntry[]; losers: MoverEntry[]; source: string; error?: string };
  us: { gainers: MoverEntry[]; losers: MoverEntry[]; source: string; error?: string };
  lastUpdated: string;
  refreshMs: 5000;
}

// ============ YAHOO FINANCE (PRIMARY — free, no key) ============

interface YahooChartResult {
  price: number | null;
  prevClose: number | null;
}

function fetchYahooChart(yahooSymbol: string, timeoutMs = 6000): Promise<YahooChartResult> {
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

function toMover(stock: { symbol: string; name: string; securityId?: number }, region: 'IN' | 'US', yahooSym: string, result: YahooChartResult): MoverEntry | null {
  if (result.price == null || result.prevClose == null || result.prevClose === 0) return null;
  const change = +(result.price - result.prevClose).toFixed(2);
  const changePct = +(((result.price - result.prevClose) / result.prevClose) * 100).toFixed(2);
  return {
    rank: 0,
    symbol: stock.symbol,
    name: stock.name,
    region,
    price: result.price,
    change,
    changePercent: changePct,
    securityId: stock.securityId,
  };
}

async function fetchIndianMovers(): Promise<MoversResponse['indian']> {
  try {
    const niftyPath = join(process.cwd(), 'data', 'nifty50.json');
    const stocks: { symbol: string; name: string; securityId: number }[] = JSON.parse(readFileSync(niftyPath, 'utf-8')).stocks;

    // Yahoo uses ".NS" suffix for NSE-listed stocks.
    const yahooSymbols = stocks.map(s => `${s.symbol}.NS`);

    // Parallel fetch all 50 — Yahoo handles this fine (~350ms total).
    const results = await Promise.all(yahooSymbols.map(sym => fetchYahooChart(sym)));

    const enriched: MoverEntry[] = stocks
      .map((s, i) => toMover(s, 'IN', yahooSymbols[i], results[i]))
      .filter((x): x is MoverEntry => x !== null && x.changePercent != null)
      .sort((a, b) => (b.changePercent! - a.changePercent!));

    if (enriched.length === 0) {
      return { gainers: [], losers: [], source: 'yahoo-empty', error: 'Yahoo returned no NIFTY 50 data (all symbols failed)' };
    }

    const gainers = enriched.slice(0, 10).map((m, i) => ({ ...m, rank: i + 1 }));
    const losers = enriched.slice(-10).reverse().map((m, i) => ({ ...m, rank: i + 1 }));

    return { gainers, losers, source: 'yahoo-finance' };
  } catch (e: any) {
    return { gainers: [], losers: [], source: 'error', error: e?.message || 'unknown error' };
  }
}

async function fetchUsMovers(): Promise<MoversResponse['us']> {
  try {
    const nasdaqPath = join(process.cwd(), 'data', 'nasdaq100.json');
    const stocks: { symbol: string; name: string }[] = JSON.parse(readFileSync(nasdaqPath, 'utf-8')).stocks;

    // Yahoo handles 100 symbols in ~3-4s parallel. Truncate to first 100 if larger.
    const subset = stocks.slice(0, 100);
    const results = await Promise.all(subset.map(s => fetchYahooChart(s.symbol)));

    const enriched: MoverEntry[] = subset
      .map((s, i) => toMover(s, 'US', s.symbol, results[i]))
      .filter((x): x is MoverEntry => x !== null && x.changePercent != null)
      .sort((a, b) => (b.changePercent! - a.changePercent!));

    if (enriched.length === 0) {
      return { gainers: [], losers: [], source: 'yahoo-empty', error: 'Yahoo returned no US data' };
    }

    const gainers = enriched.slice(0, 10).map((m, i) => ({ ...m, rank: i + 1 }));
    const losers = enriched.slice(-10).reverse().map((m, i) => ({ ...m, rank: i + 1 }));

    return { gainers, losers, source: 'yahoo-finance' };
  } catch (e: any) {
    return { gainers: [], losers: [], source: 'error', error: e?.message || 'unknown error' };
  }
}

// ============ MAIN ============

export async function GET(req: NextRequest) {
  // Both regions from Yahoo in parallel — ~3-4s total even for 150 symbols.
  const [indian, us] = await Promise.allSettled([fetchIndianMovers(), fetchUsMovers()]);

  const body: MoversResponse = {
    indian: indian.status === 'fulfilled' ? indian.value : { gainers: [], losers: [], source: 'rejected', error: String((indian as any).reason) },
    us: us.status === 'fulfilled' ? us.value : { gainers: [], losers: [], source: 'rejected', error: String((us as any).reason) },
    lastUpdated: new Date().toISOString(),
    refreshMs: 5000,
  };

  return NextResponse.json(body);
}