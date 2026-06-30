import { NextRequest, NextResponse } from 'next/server';
import https from 'https';
import crypto from 'crypto';
import { getOrFetch } from '@/lib/cache';

// ============ CONFIG ============
// Sources (verified live 2026-06-22 14:55 IST):
//   Indian stocks/indices → Dhan (primary, verified working today)
//   US stocks/indices    → Yahoo Finance (primary, free, no key)
//                          + IndMoney kept as last-resort fallback when IndMoney partner API recovers
//                          (IndMoney partner API has been returning HTTP 500 since 2026-06-19)
//   BTCUSD               → Delta Exchange (primary) + Yahoo BTC-USD fallback
// NSE India route retained for Indian fallback when Dhan token is stale/expired.

const DHAN_TOKEN = process.env.DHAN_ACCESS_TOKEN || '';
const DHAN_CLIENT = process.env.DHAN_CLIENT_ID || '';
const INDMONEY_TOKEN = process.env.INDMONEY_ACCESS_TOKEN || '';
const INDMONEY_PARTNER = process.env.INDMONEY_PARTNER_ID || '11022';
const DELTA_KEY = process.env.DELTA_API_KEY || '';
const DELTA_SECRET = process.env.DELTA_API_SECRET || '';
const ALPHA_KEY = process.env.ALPHA_VANTAGE_KEY || '';
// Disable IndMoney for US quotes while partner API is in 3+ day outage. Flip to false to re-enable.
const INDMONEY_US_ENABLED = false;

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface IndexCard {
  id: string;
  symbol: string;
  name: string;
  region: 'IN' | 'US' | 'CRYPTO';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  sparkline: number[];
  lastUpdated: string;
  source: string;
  error?: string;
}

// ============ HELPERS ============

function httpsJson(url, options = {}, timeoutMs = 10000) {
  // CloudFront (CDN) on api.delta.exchange blocks default Node.js User-Agent; spoof a real browser.
  // Use https.request() (not https.get) because the shorthand silently drops options.headers on many URLs.
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const reqOpts: any = {
      method: 'GET',
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        ...(options.headers || {}),
      },
    };
    if (options.timeout != null) reqOpts.timeout = options.timeout;
    const req = https.request(reqOpts, (res) => {
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(chunks) }); }
        catch { resolve({ status: res.statusCode, data: chunks }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    
  });
}

function httpsPostJson(url, body, headers = {}, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = JSON.stringify(body);
    const opts = {
      method: 'POST',
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        ...headers,
      },
      timeout: timeoutMs,
    };
    const req = https.request(url, opts, (res) => {
      let chunks = '';
      res.on('data', (c) => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(chunks) }); }
        catch { resolve({ status: res.statusCode, data: chunks }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.write(data);
    req.end();
  });
}

function emptyCard(symbol: string, name: string, region: 'IN' | 'US' | 'CRYPTO', error: string, source: string): IndexCard {
  return {
    id: symbol, symbol, name, region,
    price: null, change: null, changePercent: null, previousClose: null,
    sparkline: [], lastUpdated: new Date().toISOString(),
    source, error,
  };
}

function calcChange(price: number | null, prevClose: number | null) {
  if (price == null || prevClose == null || prevClose === 0) {
    return { change: null, changePercent: null };
  }
  const change = +(price - prevClose).toFixed(4);
  const changePercent = +(((price - prevClose) / prevClose) * 100).toFixed(4);
  return { change, changePercent };
}

// ============ NSE INDIA (Indian indices — free, no auth, live) ============
// NSE blocks unauthenticated cookie-less requests to /api endpoints. We need to:
//   1. warm up session by hitting a public NSE HTML page (sets cookies)
//   2. then call /api/allIndices with the session cookies attached
//   3. parse 139-row data array, extract NIFTY 50, NIFTY BANK, SENSEX
// Edge CDN (Akamai/Edgio) does NOT require this warmup for /api/allIndices alone,
// but the cookie jar means subsequent calls reuse the session.
// Live as of 2026-06-24: returns NIFTY 23,840 / BANKNIFTY 57,386 with no token.

const NSE_HOST = 'www.nseindia.com';
const NSE_INDIAN_INDICES: Array<{ symbol: string; name: string }> = [
  { symbol: 'NIFTY 50', name: 'NIFTY 50' },
  { symbol: 'NIFTY BANK', name: 'NIFTY BANK' },
  // SENSEX is BSE-listed and not on NSE's allIndices feed; skip here.
];

let nseSessionCookies: string | null = null;
let nseWarmupAtMs = 0;
const NSE_WARMUP_MS = 5 * 60 * 1000; // re-warm every 5 min

function nseWarmup(): Promise<void> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://www.nseindia.com/market-data/live-equity-market',
    };
    const req = https.request({
      method: 'GET',
      hostname: NSE_HOST,
      path: '/market-data/live-equity-market',
      headers,
      timeout: 4000,
    }, (res) => {
      const setCookies: string[] = (res.headers['set-cookie'] as string[] | undefined) || [];
      const cookies: string[] = [];
      for (const sc of setCookies) {
        const pair = sc.split(';')[0];
        if (pair) cookies.push(pair);
      }
      // merge with existing cookies (simple merge: overwrite by name)
      const merged: Record<string, string> = {};
      if (nseSessionCookies) {
        for (const c of nseSessionCookies.split('; ')) {
          const idx = c.indexOf('=');
          if (idx > 0) merged[c.substring(0, idx)] = c.substring(idx + 1);
        }
      }
      for (const c of cookies) {
        const idx = c.indexOf('=');
        if (idx > 0) merged[c.substring(0, idx)] = c.substring(idx + 1);
      }
      nseSessionCookies = Object.entries(merged).map(([k, v]) => `${k}=${v}`).join('; ');
      nseWarmupAtMs = Date.now();
      res.on('data', () => {});
      res.on('end', () => resolve());
    });
    req.on('error', () => resolve());
    req.on('timeout', () => { req.destroy(new Error('nse warmup timeout')); resolve(); });
    req.end();
  });
}

function nseFetchJson(path: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://www.nseindia.com/market-data/live-equity-market',
      'Origin': 'https://www.nseindia.com',
    };
    if (nseSessionCookies) headers['Cookie'] = nseSessionCookies;
    const req = https.request({
      method: 'GET',
      hostname: NSE_HOST,
      path,
      headers,
      timeout: 5000,
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(chunks) }); }
        catch { resolve({ status: res.statusCode, data: chunks }); }
      });
    });
    req.on('error', e => resolve({ status: 0, data: { error: e.message } }));
    req.on('timeout', () => { req.destroy(new Error('nse timeout')); resolve({ status: 0, data: { error: 'timeout' } }); });
    req.end();
  });
}

async function fetchNseIndices(): Promise<IndexCard[]> {
  if (!nseSessionCookies || Date.now() - nseWarmupAtMs > NSE_WARMUP_MS) {
    await nseWarmup();
  }
  let res = await nseFetchJson('/api/allIndices');
  if (res.status === 401 || res.status === 403 || !res.data?.data) {
    // Cookie expired/cleared — re-warm and retry once
    await nseWarmup();
    res = await nseFetchJson('/api/allIndices');
  }
  if (!res.data?.data || !Array.isArray(res.data.data)) {
    return NSE_INDIAN_INDICES.map(i => emptyCard(
      i.symbol === 'NIFTY 50' ? 'NIFTY' : i.symbol === 'NIFTY BANK' ? 'BANKNIFTY' : i.symbol,
      i.name, 'IN', `nse ${res.status}: ${JSON.stringify(res.data).slice(0, 100)}`, 'nse'));
  }
  const rows = res.data.data;
  const out: IndexCard[] = [];
  for (const want of NSE_INDIAN_INDICES) {
    const row = rows.find((r: any) => r.indexSymbol === want.symbol || r.index === want.symbol);
    if (!row) {
      const id = want.symbol === 'NIFTY 50' ? 'NIFTY' : 'BANKNIFTY';
      out.push(emptyCard(id, want.name, 'IN', 'not in NSE feed', 'nse'));
      continue;
    }
    const price = parseFloat(row.last ?? row.lastPrice ?? row.value) || null;
    const prevClose = parseFloat(row.previousClose ?? row.prevClose) || null;
    const { change, changePercent } = calcChange(price, prevClose);
    const id = want.symbol === 'NIFTY 50' ? 'NIFTY' : 'BANKNIFTY';
    out.push({
      id, symbol: id, name: want.name, region: 'IN',
      price, change, changePercent, previousClose: prevClose,
      sparkline: [], lastUpdated: new Date().toISOString(), source: 'nse-live',
    });
  }
  return out;
}

// ============ DHAN (Indian indices/stocks) ============

// Indian index security IDs — fetched together in ONE call to avoid Dhan's
// strict 1-request-per-second quote rate limit (parallel calls get 805-blocked).
const DHAN_INDIAN_INDICES: Array<{ securityId: number; symbol: string; name: string }> = [
  { securityId: 13,  symbol: 'NIFTY',     name: 'NIFTY 50' },
  { securityId: 25,  symbol: 'BANKNIFTY', name: 'BANKNIFTY' },
  { securityId: 1,   symbol: 'SENSEX',    name: 'SENSEX' },
];

async function fetchDhanIndices(): Promise<IndexCard[]> {
  if (!DHAN_TOKEN || !DHAN_CLIENT) {
    return DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', 'dhan not configured', 'dhan'));
  }
  try {
    const ids = DHAN_INDIAN_INDICES.map(i => i.securityId);
    // Dhan enforces 1 req/sec strictly. Use /ltp ONLY (~300ms) for current price.
    // prevClose is cached after the first successful /ohlc call and reused for ~24h.
    const ltpRes = await httpsPostJson(
      'https://api.dhan.co/v2/marketfeed/ltp',
      { IDX_I: ids },
      { 'access-token': DHAN_TOKEN, 'client-id': DHAN_CLIENT },
      3000
    ).catch(e => ({ status: 0, data: { error: e.message } }));
    const ltpBlock = ltpRes?.data?.data?.IDX_I || {};
    if (ltpRes?.status !== 200 || Object.keys(ltpBlock).length === 0) {
      return DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', ltpRes?.data?.errorMessage || 'ltp failed', 'dhan'));
    }
    return DHAN_INDIAN_INDICES.map(i => {
      const lp = ltpBlock[String(i.securityId)];
      if (!lp) return emptyCard(i.symbol, i.name, 'IN', 'no ltp data', 'dhan');
      const price = lp.last_price ?? null;
      // Try to get prevClose: prefer live OHLC, fall back to 24h cache
      const prevClose = getPrevClose(i.symbol, price);
      const { change, changePercent } = calcChange(price, prevClose);
      return {
        id: i.symbol, symbol: i.symbol, name: i.name, region: 'IN',
        price, change, changePercent, previousClose: prevClose,
        sparkline: [], lastUpdated: new Date().toISOString(), source: 'dhan',
      };
    });
  } catch (e: any) {
    return DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', e?.message || 'dhan error', 'dhan'));
  }
}

// PrevClose cache: refreshed once per day from NSE (which has free prevClose data).
// Dhan's /ohlc endpoint is rate-limited so we don't call it more than once per symbol per day.
const prevCloseCache: Record<string, { value: number; updatedAt: number }> = {};
const PREVCLOSE_TTL_MS = 24 * 60 * 60 * 1000;

function getPrevClose(symbol: string, _currentPrice: number | null): number | null {
  const cached = prevCloseCache[symbol];
  if (cached && Date.now() - cached.updatedAt < PREVCLOSE_TTL_MS) return cached.value;
  return null; // will be filled by background fetchPrevCloseFromNse()
}

export async function refreshPrevCloseFromNse(): Promise<void> {
  try {
    const res = await fetch('https://www.nseindia.com/api/allIndices', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Referer': 'https://www.nseindia.com/market-data/live-equity-market',
      },
    });
    if (!res.ok) return;
    const j = await res.json();
    const rows: any[] = j?.data || [];
    for (const row of rows) {
      const sym = row.indexSymbol === 'NIFTY 50' ? 'NIFTY'
        : row.indexSymbol === 'NIFTY BANK' ? 'BANKNIFTY'
        : row.indexSymbol === 'BSE SENSEX' ? 'SENSEX'
        : null;
      if (sym && row.previousClose != null) {
        prevCloseCache[sym] = { value: parseFloat(row.previousClose), updatedAt: Date.now() };
      }
    }
  } catch {/* ignore */}
}

// ============ INDMONEY (US stocks/indices) ============

async function fetchIndmoneyUs(symbol: string, name: string): Promise<IndexCard> {
  if (!INDMONEY_TOKEN) {
    return emptyCard(symbol, name, 'US', 'indmoney not configured', 'indmoney');
  }
  try {
    const url = `https://openapi.indmoney.com/us-stock/quote?symbol=${encodeURIComponent(symbol)}`;
    const res = await httpsJson(url, {
      headers: {
        'Authorization': `Bearer ${INDMONEY_TOKEN}`,
        'partner_id': INDMONEY_PARTNER,
        'Accept': 'application/json',
      },
    });
    const payload = res.data?.data ?? res.data ?? {};
    const price = parseFloat(payload.lastPrice ?? payload.ltp ?? payload.close ?? payload.price) || null;
    const prevClose = parseFloat(payload.previousClose ?? payload.prevClose ?? payload.open) || null;
    const { change, changePercent } = calcChange(price, prevClose);
    if (!price) return emptyCard(symbol, name, 'US', 'no price in payload', 'indmoney');
    return {
      id: symbol, symbol, name, region: 'US',
      price, change, changePercent, previousClose: prevClose,
      sparkline: [], lastUpdated: new Date().toISOString(), source: 'indmoney',
    };
  } catch (e: any) {
    return { ...emptyCard(symbol, name, 'US', e?.message || 'indmoney error', 'indmoney') };
  }
}

// Alpha Vantage kept as a fallback if IndMoney US is unavailable
async function fetchAlphaVantageUs(symbol: string, name: string): Promise<IndexCard> {
  const cacheKey = `alpha:${symbol}`;
  const { data: q } = await getOrFetch<any>(cacheKey, 60_000, () =>
    httpsJson(`https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_KEY}`).then(r => r.data)
  );
  const gq = q?.['Global Quote'] || {};
  const price = parseFloat(gq['05. price']) || null;
  const prevClose = parseFloat(gq['08. previous close']) || null;
  const change = parseFloat(gq['09. change']) || null;
  const changePctRaw = gq['10. change percent'] || '';
  const changePct = changePctRaw ? parseFloat(changePctRaw.replace('%', '')) : null;
  if (!price) return emptyCard(symbol, name, 'US', q?.Note || 'no data', 'alpha-vantage');
  return {
    id: symbol, symbol, name, region: 'US',
    price, change, changePercent: changePct, previousClose: prevClose,
    sparkline: [], lastUpdated: new Date().toISOString(), source: 'alpha-vantage-fallback',
  };
}

// ============ YAHOO FINANCE (US — free, no API key) ============
// query1.finance.yahoo.com/v8/finance/chart/{symbol} returns regularMarketPrice
// and chartPreviousClose. Supports US equities + ETFs + indices via tickers like
// SPY, QQQ, DIA, AAPL, MSFT, NVDA. ~200-400ms per call, parallel-friendly.
// The v7 /quote endpoint is locked behind auth — we compute change ourselves.
async function fetchYahooUs(symbol: string, name: string): Promise<IndexCard> {
  return new Promise((resolve) => {
    const req = https.request({
      method: 'GET',
      hostname: 'query1.finance.yahoo.com',
      path: `/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=2d`,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/json',
      },
      timeout: 6000,
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(chunks);
          const m = json?.chart?.result?.[0]?.meta;
          if (!m || m.regularMarketPrice == null) {
            resolve(emptyCard(symbol, name, 'US', json?.chart?.error?.description || 'no data', 'yahoo'));
            return;
          }
          const price = parseFloat(m.regularMarketPrice);
          const prevClose = parseFloat(m.chartPreviousClose);
          const { change, changePercent } = calcChange(price, prevClose);
          resolve({
            id: symbol, symbol, name, region: 'US',
            price, change, changePercent, previousClose: prevClose,
            sparkline: [], lastUpdated: new Date().toISOString(), source: 'yahoo-finance',
          });
        } catch (e: any) {
          resolve({ ...emptyCard(symbol, name, 'US', e?.message || 'parse error', 'yahoo') });
        }
      });
    });
    req.on('error', e => resolve({ ...emptyCard(symbol, name, 'US', e.message || 'yahoo error', 'yahoo') }));
    req.on('timeout', () => { req.destroy(new Error('timeout')); resolve({ ...emptyCard(symbol, name, 'US', 'timeout', 'yahoo') }); });
    req.end();
  });
}

async function fetchYahooBtc(): Promise<IndexCard | null> {
  // Yahoo's BTC-USD ticker works as a free crypto backup alongside Delta.
  return new Promise((resolve) => {
    const req = https.request({
      method: 'GET',
      hostname: 'query1.finance.yahoo.com',
      path: '/v8/finance/chart/BTC-USD?interval=1d&range=2d',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
      timeout: 5000,
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(chunks);
          const m = json?.chart?.result?.[0]?.meta;
          if (!m || m.regularMarketPrice == null) { resolve(null); return; }
          const price = parseFloat(m.regularMarketPrice);
          const prevClose = parseFloat(m.chartPreviousClose);
          const { change, changePercent } = calcChange(price, prevClose);
          resolve({
            id: 'BTCUSDT', symbol: 'BTCUSDT', name: 'Bitcoin (BTC/USD)', region: 'CRYPTO',
            price, change, changePercent, previousClose: prevClose,
            sparkline: [], lastUpdated: new Date().toISOString(), source: 'yahoo-finance',
          });
        } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(new Error('timeout')); resolve(null); });
    req.end();
  });
}

// ============ DELTA EXCHANGE (BTCUSD) ============


function deltaDirectRequest(url: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      method: 'GET',
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
    }, (res) => {
      let ch = '';
      res.on('data', c => ch += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(ch) }); }
        catch { resolve({ status: res.statusCode, data: ch }); }
      });
    });
    req.on('error', e => reject(e));
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.setTimeout(3500);
    req.end();
  });
}
async function fetchDeltaBtc(): Promise<IndexCard> {
  if (!DELTA_KEY || !DELTA_SECRET) {
    return emptyCard('BTCUSDT', 'Bitcoin (BTC/USDT)', 'CRYPTO', 'delta not configured', 'delta');
  }
  try {
    const url = 'https://api.delta.exchange/v2/tickers/BTCUSDT';
    const res = await deltaDirectRequest(url);
    const t = res.data?.result || {};
    const price = parseFloat(t.mark_price || t.last_price || t.close || t.spot_price) || null;
    const prevClose = parseFloat(t.close) || null;
    const { change, changePercent } = calcChange(price, prevClose);
    if (!price) return emptyCard('BTCUSDT', 'Bitcoin (BTC/USDT)', 'CRYPTO', 'no price in payload', 'delta');
    return {
      id: 'BTCUSDT', symbol: 'BTCUSDT', name: 'Bitcoin (BTC/USDT Perp)', region: 'CRYPTO',
      price, change, changePercent, previousClose: prevClose,
      sparkline: [], lastUpdated: new Date().toISOString(), source: 'delta',
    };
  } catch (e: any) {
    return { ...emptyCard('BTCUSDT', 'Bitcoin (BTC/USDT)', 'CRYPTO', e?.message || 'delta error', 'delta') };
  }
}

// ============ MAIN ============

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(label + ' timeout ' + ms + 'ms')), ms)),
  ]);
}

// US — fetched sequentially (1 at a time) to respect per-source rate limits,
// then falls back to Alpha Vantage for any IndMoney failures.
const US_SYMBOLS: Array<{ sym: string; name: string }> = [
  { sym: 'QQQ',  name: 'Invesco QQQ (NASDAQ-100)' },
  { sym: 'SPY',  name: 'SPDR S&P 500 ETF' },
  { sym: 'DIA',  name: 'SPDR DJIA Trust (DOW)' },
  { sym: 'AAPL', name: 'Apple Inc.' },
  { sym: 'MSFT', name: 'Microsoft Corp.' },
  { sym: 'NVDA', name: 'NVIDIA Corp.' },
];

// US — fetched in parallel from Yahoo Finance (free, no key, ~350ms total).
// IndMoney + Alpha Vantage reserved as last-resort fallback for any Yahoo failures
// (and only if INDMONEY_US_ENABLED is true, since IndMoney partner API is in 3+ day outage).
async function fetchIndianIndices(): Promise<IndexCard[]> {
  // Try Dhan first (authenticated, fastest, ~400ms). If Dhan returns all-empty
  // cards (token expired or rate-limited) or throws, fall back to NSE live.
  let dhanCards: IndexCard[] = [];
  try {
    dhanCards = await withTimeout(fetchDhanIndices(), 5000, 'dhan');
  } catch (e: any) {
    dhanCards = DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', e?.message || 'dhan timeout', 'dhan'));
  }
  const dhanHasData = dhanCards.some(c => c.price != null);
  if (dhanHasData) return dhanCards;
  // Dhan failed or stale — use NSE
  try {
    const nseCards = await withTimeout(fetchNseIndices(), 6000, 'nse');
    return nseCards;
  } catch (e: any) {
    return DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', e?.message || 'nse timeout', 'nse'));
  }
}

async function fetchUsIndicesParallel(): Promise<IndexCard[]> {
  const yahooCards = await Promise.all(
    US_SYMBOLS.map(s => withTimeout(fetchYahooUs(s.sym, s.name), 5000, s.sym))
  );

  const out: IndexCard[] = [];
  for (let i = 0; i < US_SYMBOLS.length; i++) {
    const card = yahooCards[i];
    if (card && card.price != null) {
      out.push(card);
    } else {
      // Try IndMoney first (if enabled), else Alpha Vantage
      let fallback: IndexCard;
      try {
        const im = INDMONEY_US_ENABLED
          ? await withTimeout(fetchIndmoneyUs(US_SYMBOLS[i].sym, US_SYMBOLS[i].name), 2500, US_SYMBOLS[i].sym)
          : null;
        fallback = (im && im.price != null)
          ? im
          : await withTimeout(fetchAlphaVantageUs(US_SYMBOLS[i].sym, US_SYMBOLS[i].name), 6000, 'alpha');
      } catch {
        fallback = emptyCard(US_SYMBOLS[i].sym, US_SYMBOLS[i].name, 'US', 'no fallback', 'yahoo');
      }
      out.push(fallback);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  // Cache 10s — frontend polls every 5s but upstream sources are slower
  const { data, cached } = await getOrFetch<{ indices: IndexCard[]; lastUpdated: string }>(
    'global-indices:v5',
    10_000,
    async () => {
      // Refresh prevClose cache from NSE in background (non-blocking, rate-limit friendly)
      void refreshPrevCloseFromNse();
      // Indian: Dhan primary, NSE live fallback (no auth needed). ~7s outer.
      const indianP = withTimeout(fetchIndianIndices(), 8000, 'indianP').catch(e =>
        DHAN_INDIAN_INDICES.map(i => emptyCard(i.symbol, i.name, 'IN', e?.message || 'indian timeout', 'dhan'))
      );

      // US: parallel from Yahoo, ~350ms total. 12s outer timeout covers Yahoo + fallback.
      const usP = withTimeout(fetchUsIndicesParallel(), 12_000, 'usP').catch(e =>
        US_SYMBOLS.map(s => emptyCard(s.sym, s.name, 'US', e?.message || 'us_timeout', 'yahoo'))
      );

      const cryptoP = withTimeout(fetchDeltaBtc(), 4000, 'delta').catch(async () => {
        // Delta failed — try Yahoo Finance BTC-USD as free fallback
        const yahooBtc = await fetchYahooBtc();
        return yahooBtc || emptyCard('BTCUSDT', 'Bitcoin (BTC/USDT)', 'CRYPTO', 'all sources failed', 'delta');
      });

      const [indianCards, usCards, btc] = await Promise.all([indianP, usP, cryptoP]);

      return {
        indices: [...indianCards, ...usCards, btc],
        lastUpdated: new Date().toISOString(),
      };
    }
  );

  return NextResponse.json({
    ...data,
    refreshMs: 5000,
    cached,
    sources: {
      IN: 'dhan+nse',
      US: 'yahoo-finance',
      CRYPTO: 'delta',
    },
  });
}
