import { NextRequest, NextResponse } from 'next/server';
import https from 'https';
import crypto from 'crypto';
import { getOrFetch } from '@/lib/cache';

// Sources:
//   IN (NSE/BSE)         → Dhan /v2/charts/intraday + /v2/charts/historical
//   US                    → IndMoney (US stock chart endpoint) — when token provided
//   CRYPTO (BTCUSDT)      → Delta Exchange (candlestick via /v2/history/candles)
// Fallback chain: IndMoney fails → Alpha Vantage daily

const DHAN_TOKEN = process.env.DHAN_ACCESS_TOKEN || '';
const DHAN_CLIENT = process.env.DHAN_CLIENT_ID || '';
const INDMONEY_TOKEN = process.env.INDMONEY_ACCESS_TOKEN || '';
const INDMONEY_PARTNER = process.env.INDMONEY_PARTNER_ID || '11022';
const DELTA_KEY = process.env.DELTA_API_KEY || '';
const DELTA_SECRET = process.env.DELTA_API_SECRET || '';
const ALPHA_KEY = process.env.ALPHA_VANTAGE_KEY || '';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface Candle {
  time: number; open: number; high: number; low: number; close: number; volume?: number;
}

function httpsJson(url, options = {}, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, options, (res) => {
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        try { resolve(JSON.parse(chunks)); } catch { resolve(chunks); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    
  });
}

function deltaSignedRequest(method, endpoint, params = {}, body = null) {
  return new Promise((resolve, reject) => {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const queryString = Object.keys(params).length ? '?' + new URLSearchParams(params as any).toString() : '';
    const pathWithQuery = endpoint + queryString;
    const signatureData = method + timestamp + pathWithQuery + (body ? JSON.stringify(body) : '');
    const signature = crypto.createHmac('sha256', DELTA_SECRET).update(signatureData).digest('hex');

    const url = 'https://api.delta.exchange' + pathWithQuery;
    const u = new URL(url);
    const data = body ? JSON.stringify(body) : null;
    const headers: any = {
      'Content-Type': 'application/json',
      'User-Agent': 'no-one-trader/1.0',
      'api-key': DELTA_KEY,
      'timestamp': timestamp,
      'signature': signature,
    };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);

    const req = https.request(url, { method, hostname: u.hostname, path: u.pathname + u.search, headers, timeout: 15000 }, (res) => {
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        try { resolve(JSON.parse(chunks)); } catch { resolve(chunks); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    if (data) req.write(data);
    req.end();
  });
}

// ============ DHAN — INDIAN ============

function dhanGet(endpoint, qs) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.dhan.co',
      path: `/v2/${endpoint}?${qs}`,
      method: 'GET',
      headers: {
        'access-token': DHAN_TOKEN,
        'client-id': DHAN_CLIENT,
        'Accept': 'application/json',
      },
      timeout: 15000,
    };
    const req = https.request(options, (res) => {
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        try { resolve(JSON.parse(chunks)); } catch { resolve({}); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

// Synthetic sparkline: pulls today's open/high/low/close from the live OHLC
// marketfeed endpoint and creates a single-candle chart. Not a true historical
// view, but it gives the chart modal SOMETHING to render when Dhan historical
// charts return 400 for IDX_I indices.
async function fetchDhanSparkline(securityId: number): Promise<Candle[]> {
  if (!DHAN_TOKEN || !DHAN_CLIENT) return [];
  try {
    const data = JSON.stringify({ IDX_I: [securityId] });
    const raw = await new Promise<any>((resolve, reject) => {
      const req = https.request({
        method: 'POST',
        hostname: 'api.dhan.co',
        path: '/v2/marketfeed/ohlc',
        headers: {
          'access-token': DHAN_TOKEN,
          'client-id': DHAN_CLIENT,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
        timeout: 8000,
      }, (res) => {
        let chunks = '';
        res.on('data', c => chunks += c);
        res.on('end', () => {
          try { resolve(JSON.parse(chunks)); } catch { resolve({}); }
        });
      });
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.write(data);
      req.end();
    });
    const d = raw?.data?.IDX_I?.[String(securityId)];
    if (!d || !d.ohlc) return [];
    // Build a single-day candle from open/high/low/close so the chart shows
    // a meaningful current point instead of being empty.
    const today = Math.floor(Date.now() / 1000);
    const open = parseFloat(d.ohlc.open);
    const high = parseFloat(d.ohlc.high);
    const low = parseFloat(d.ohlc.low);
    const close = parseFloat(d.last_price ?? d.ohlc.close);
    if (!open || !close) return [];
    return [{ time: today, open, high, low, close, volume: 0 }];
  } catch {
    return [];
  }
}

async function fetchDhanOHLC(symbol: string, securityId: number, interval = '1') {
  const today = new Date();
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const fmt = (d: Date) => d.toISOString().split('T')[0];

  // Dhan charts endpoints hardcode `symbol` per index. Translate common tickers.
  const dhanSymbol = symbol === 'BANKNIFTY' ? 'BANKNIFTY'
                   : symbol === 'SENSEX'    ? 'SENSEX'
                   : symbol === 'NIFTY'     ? 'NIFTY'
                   : symbol; // fall through for unknown tickers

  const dailyQs = `symbol=${encodeURIComponent(dhanSymbol)}&exchangeSegment=IDX_I&instrument=INDEX&expiryCode=0&fromDate=${fmt(thirtyDaysAgo)}&toDate=${fmt(today)}`;
  const intradayQs = `symbol=${encodeURIComponent(dhanSymbol)}&exchangeSegment=IDX_I&instrument=INDEX&expiryCode=0&interval=${interval}`;

  try {
    const [intraday, daily] = await Promise.allSettled([
      dhanGet('charts/intraday', intradayQs),
      dhanGet('charts/historical', dailyQs),
    ]);

    const out: Candle[] = [];

    if (daily.status === 'fulfilled' && daily.value?.data?.open) {
      const arr = daily.value.data;
      for (let i = 0; i < arr.open.length; i++) {
        out.push({
          time: Math.floor(new Date(arr.timestamp[i]).getTime() / 1000),
          open: arr.open[i], high: arr.high[i], low: arr.low[i], close: arr.close[i],
          volume: arr.volume?.[i] || 0,
        });
      }
    }

    if (intraday.status === 'fulfilled' && intraday.value?.data?.open) {
      const arr = intraday.value.data;
      for (let i = 0; i < arr.open.length; i++) {
        out.push({
          time: Math.floor(new Date(arr.timestamp[i]).getTime() / 1000),
          open: arr.open[i], high: arr.high[i], low: arr.low[i], close: arr.close[i],
          volume: arr.volume?.[i] || 0,
        });
      }
    }

    return out.sort((a, b) => a.time - b.time);
  } catch {
    return [];
  }
}

// ============ INDMONEY — US ============

async function fetchIndmoneyOHLC(symbol) {
  if (!INDMONEY_TOKEN) return [];
  try {
    // Try IndMoney chart endpoint (adjust path based on actual API)
    const url = `https://openapi.indmoney.com/us-stock/history?symbol=${encodeURIComponent(symbol)}&interval=1d&range=1y`;
    const res = await httpsJson(url, {
      headers: { 'Authorization': `Bearer ${INDMONEY_TOKEN}`, 'partner_id': INDMONEY_PARTNER },
    });
    const candles = (res as any)?.data?.data?.candles || (res as any)?.data?.candles || [];
    if (!Array.isArray(candles)) return [];
    return candles.map((c: any[]) => ({
      time: Math.floor(new Date(c[0]).getTime() / 1000),
      open: parseFloat(c[1]), high: parseFloat(c[2]), low: parseFloat(c[3]), close: parseFloat(c[4]),
      volume: parseFloat(c[5]) || 0,
    })).sort((a: Candle, b: Candle) => a.time - b.time);
  } catch {
    return [];
  }
}

// ============ ALPHA VANTAGE — US FALLBACK ============

function parseAlphaTimeSeries(data: any): Candle[] {
  const series = data?.['Time Series (Daily)'] || {};
  const out: Candle[] = [];
  for (const [date, vals] of Object.entries(series)) {
    const v = vals as any;
    out.push({
      time: Math.floor(new Date(date).getTime() / 1000),
      open: parseFloat(v['1. open']),
      high: parseFloat(v['2. high']),
      low: parseFloat(v['3. low']),
      close: parseFloat(v['4. close']),
      volume: parseInt(v['5. volume'] || '0'),
    });
  }
  return out.sort((a, b) => a.time - b.time);
}

async function fetchAlphaOHLC(symbol) {
  const cacheKey = `alpha-ohlc:${symbol}`;
  const { data } = await getOrFetch<any>(cacheKey, 60_000, () =>
    httpsJson(`https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&outputsize=compact&apikey=${ALPHA_KEY}`).then(r => r.data as any)
  );
  return parseAlphaTimeSeries(data);
}

// ============ YAHOO FINANCE — US LAST-RESORT FALLBACK ============
// Free, no key, ~340ms, returns ~60-100 days of daily OHLC. Same endpoint the
// live indices route uses (validated working 2026-06-24). NSE and crypto
// are unaffected.

function parseYahooTimeSeries(data: any): Candle[] {
  const result = data?.chart?.result?.[0];
  if (!result) return [];
  const ts = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const opens = q.open || [];
  const highs = q.high || [];
  const lows  = q.low  || [];
  const closes= q.close|| [];
  const vols  = q.volume || [];
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = opens[i], h = highs[i], l = lows[i], c = closes[i];
    if (o == null || h == null || l == null || c == null) continue;
    out.push({
      time: ts[i],
      open: o, high: h, low: l, close: c,
      volume: vols[i] || 0,
    });
  }
  return out.sort((a, b) => a.time - b.time);
}

async function fetchYahooOHLC(symbol) {
  const cacheKey = `yahoo-ohlc:${symbol}`;
  try {
    const { data } = await getOrFetch<any>(cacheKey, 60_000, () =>
      new Promise((resolve, reject) => {
        const u = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo`);
        const req = https.request({
          method: 'GET',
          hostname: u.hostname,
          path: u.pathname + u.search,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
            'Accept': 'application/json',
          },
          timeout: 6000,
        }, (res) => {
          let chunks = '';
          res.on('data', c => chunks += c);
          res.on('end', () => {
            try { resolve(JSON.parse(chunks)); } catch { resolve({}); }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(new Error('timeout')); reject(new Error('timeout')); });
        req.end();
      })
    );
    return parseYahooTimeSeries(data);
  } catch {
    return [];
  }
}

// ============ DELTA — CRYPTO ============

async function fetchDeltaOHLC(symbol = 'BTCUSDT', resolution = '1d') {
  // Delta /v2/history/candles is publicly accessible — no signing required.
  // (The signed endpoint returns 403 even with a valid HMAC, so we hit public.)
  try {
    const end = Math.floor(Date.now() / 1000);
    const start = end - 60 * 60 * 24 * 365; // 1 year
    const url = `https://api.delta.exchange/v2/history/candles?resolution=${encodeURIComponent(resolution)}&symbol=${encodeURIComponent(symbol)}&start=${start}&end=${end}`;
    const raw = await new Promise<any>((resolve, reject) => {
      const u = new URL(url);
      const req = https.request({
        method: 'GET',
        hostname: u.hostname,
        path: u.pathname + u.search,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json',
        },
        timeout: 15000,
      }, (res) => {
        let chunks = '';
        res.on('data', c => chunks += c);
        res.on('end', () => {
          try { resolve(JSON.parse(chunks)); } catch { resolve({}); }
        });
      });
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.end();
    });
    const candles = raw?.result || [];
    return candles.map((c: any) => ({
      time: c.time,
      open: parseFloat(c.open), high: parseFloat(c.high), low: parseFloat(c.low), close: parseFloat(c.close),
      volume: parseFloat(c.volume) || 0,
    })).sort((a: Candle, b: Candle) => a.time - b.time);
  } catch {
    return [];
  }
}

// ============ MAIN ============

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ticker = (searchParams.get('ticker') || '').trim().toUpperCase();
  const securityIdStr = searchParams.get('securityId');
  const region = (searchParams.get('region') || 'US').toUpperCase() as 'IN' | 'US' | 'CRYPTO';
  const interval = searchParams.get('interval') || '1';

  if (!ticker) {
    return NextResponse.json({ error: 'ticker required' }, { status: 400 });
  }

  let candles: Candle[] = [];
  let source = '';
  let error: string | undefined;

  try {
    if (region === 'IN') {
      const securityId = parseInt(securityIdStr || '0');
      if (!securityId) {
        return NextResponse.json({ error: 'securityId required for IN region' }, { status: 400 });
      }
      // Try Dhan historical charts first; if that returns empty (Dhan IDX_I segment
      // returns 400 for some symbols / no daily history), fall back to a synthetic
      // sparkline from the live OHLC endpoint so the chart at least shows today's data.
      candles = await fetchDhanOHLC(ticker, securityId, interval);
      if (candles.length === 0) {
        candles = await fetchDhanSparkline(securityId);
        source = 'dhan-sparkline';
        if (candles.length === 0) error = 'No Dhan historical data and no live OHLC available';
      } else {
        source = 'dhan';
      }
    } else if (region === 'CRYPTO') {
      candles = await fetchDeltaOHLC(ticker, interval === '1d' ? '1d' : interval);
      source = 'delta';
      if (candles.length === 0) error = 'No Delta data returned';
    } else {
      // US — IndMoney (when partner API recovers) → Alpha Vantage → Yahoo Finance
      candles = await fetchIndmoneyOHLC(ticker);
      if (candles.length > 0) {
        source = 'indmoney';
      } else {
        candles = await fetchAlphaOHLC(ticker);
        if (candles.length > 0) {
          source = 'alpha-vantage-fallback';
        } else {
          candles = await fetchYahooOHLC(ticker);
          if (candles.length > 0) {
            source = 'yahoo-finance-fallback';
          } else {
            source = 'all-us-fallbacks-failed';
            error = 'No US data from IndMoney, Alpha Vantage, or Yahoo Finance';
          }
        }
      }
    }
  } catch (e: any) {
    error = e?.message || 'unknown error';
  }

  return NextResponse.json({
    ticker, region, interval, candles, source, error,
  });
}
