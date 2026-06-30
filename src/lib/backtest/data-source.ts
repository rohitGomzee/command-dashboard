// Yahoo Finance v8 chart fetcher for backtesting
// Free, no API key, no auth. Requires User-Agent header.
import https from 'https';

export interface Candle {
  time: number;      // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };

function fetchJson(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: HEADERS, timeout: 20000 }, (res) => {
      let body = '';
      res.on('data', (c) => body += c);
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
        }
        try { resolve(JSON.parse(body)); } catch { reject(new Error('Parse error: ' + body.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

/**
 * Fetch OHLC candles from Yahoo Finance.
 * @param symbol Yahoo symbol (e.g. "^NSEI", "^NSEBANK", "BTC-USD")
 * @param interval "1m" | "5m" | "15m" | "1h" | "1d"
 * @param range "1d" | "5d" | "1mo" | "60d" | "1y"
 */
export async function fetchYahooOHLC(symbol: string, interval: string, range: string): Promise<Candle[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;
  const json = await fetchJson(url);
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error('No result from Yahoo: ' + JSON.stringify(json).slice(0, 200));
  const q = result.indicators.quote[0];
  const ts = result.timestamp || [];
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const c = q.close[i], o = q.open[i], h = q.high[i], l = q.low[i];
    if (c == null || o == null || h == null || l == null) continue;
    out.push({
      time: ts[i],
      open: o, high: h, low: l, close: c,
      volume: q.volume?.[i] || 0,
    });
  }
  return out;
}

export const YAHOO_SYMBOLS = {
  NIFTY: '^NSEI',
  BANKNIFTY: '^NSEBANK',
  BTCUSD: 'BTC-USD',
};

// Yahoo interval limit: 1h capped at 730d, 4h not natively supported (use 1h x4), 1d up to 10y
export const YAHOO_INTERVALS = {
  '1m': '1d',
  '5m': '60d',
  '15m': '60d',
  '1h': '730d',
  '1d': '5y',
} as const;

/**
 * Resample candles into a larger timeframe (e.g. 1h -> 4h).
 * Groups every N consecutive candles. Standard OHLCV aggregation.
 */
export function resampleCandles(candles: Candle[], factor: number): Candle[] {
  if (factor <= 1) return candles;
  const out: Candle[] = [];
  for (let i = 0; i < candles.length; i += factor) {
    const slice = candles.slice(i, i + factor);
    if (slice.length === 0) continue;
    const first = slice[0];
    const last = slice[slice.length - 1];
    out.push({
      time: first.time,
      open: first.open,
      high: Math.max(...slice.map(c => c.high)),
      low: Math.min(...slice.map(c => c.low)),
      close: last.close,
      volume: slice.reduce((s, c) => s + (c.volume || 0), 0),
    });
  }
  return out;
}