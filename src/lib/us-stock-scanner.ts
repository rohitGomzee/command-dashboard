/**
 * US Stock Scanner — Alpaca + IndMoney watchlist
 *
 * 2026-06-24: Built for Rohit. Scans US stocks daily for swing trade entries.
 * Strategy: 1-2 week hold, simple MA crossover + RSI trigger.
 *
 * Watchlist source: IndMoney Global IFSC Schedule FA holdings + FY 2026-27 trading activity.
 * To add tickers, edit US_WATCHLIST below.
 */

import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || 'C:\\Users\\Rohit\\.openclaw\\workspace';
const MEMORY_DIR = join(WORKSPACE_ROOT, 'memory', 'agents');
const DATA_DIR = join(WORKSPACE_ROOT, 'trading', 'us-scanner');

/**
 * IndMoney US watchlist (extracted from FY 2026-27 Schedule FA + Alpaca activity).
 * Add/remove tickers here to customize.
 */
export const US_WATCHLIST: { symbol: string; name: string; notes: string }[] = [
  // From IndMoney Schedule FA (FY 2026-27 Alpaca holdings)
  { symbol: 'QQQ',  name: 'Invesco QQQ Trust',      notes: 'NASDAQ-100 ETF — best FY 2026-27 performer' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation',    notes: 'Most-traded US stock on Alpaca' },
  { symbol: 'AAPL', name: 'Apple Inc.',            notes: 'FY 2026-27 holding' },
  { symbol: 'EWT',  name: 'iShares MSCI Taiwan',   notes: 'FY 2026-27 win' },
  { symbol: 'XYLG', name: 'Xometry (placeholder)', notes: 'Schedule FA entry — verify ticker (XOM=Exxon, XMTRY=Xometry)' },
  // Popular Indian retail US picks
  { symbol: 'MSFT', name: 'Microsoft',             notes: 'Mega-cap tech' },
  { symbol: 'GOOGL', name: 'Alphabet',             notes: 'Mega-cap tech' },
  { symbol: 'META', name: 'Meta Platforms',        notes: 'Mega-cap tech' },
  { symbol: 'AMZN', name: 'Amazon',                notes: 'Mega-cap tech' },
  { symbol: 'TSLA', name: 'Tesla',                 notes: 'High vol' },
  { symbol: 'AMD',  name: 'Advanced Micro Devices', notes: 'AI / semis' },
  { symbol: 'NFLX', name: 'Netflix',               notes: 'Streaming' },
  { symbol: 'COIN', name: 'Coinbase',              notes: 'Crypto proxy' },
  { symbol: 'PLTR', name: 'Palantir',              notes: 'AI / defense' },
  { symbol: 'SMCI', name: 'Super Micro',           notes: 'AI servers' },
];

export interface ScannerSignal {
  symbol: string;
  name: string;
  action: 'BUY' | 'HOLD' | 'SKIP';
  reason: string;
  price?: number;
  sma20?: number;
  sma50?: number;
  rsi?: number;
  stopLoss: number;
  takeProfit: number;
  confidence: number;
  detectedAt: string;
}

export interface ScannerConfig {
  smaShort: number;       // 20
  smaLong: number;        // 50
  rsiPeriod: number;      // 14
  rsiBuyBelow: number;    // 35 — oversold entry
  rsiBuyAbove: number;    // 65 — momentum entry
  stopLossPct: number;    // -5% from entry
  takeProfitPct: number;  // +10% from entry (1:2 risk-reward)
  trailingStopPct: number;// 3% trailing
}

export const DEFAULT_SCANNER_CONFIG: ScannerConfig = {
  smaShort: 20,
  smaLong: 50,
  rsiPeriod: 14,
  rsiBuyBelow: 35,
  rsiBuyAbove: 65,
  stopLossPct: 0.05,
  takeProfitPct: 0.10,
  trailingStopPct: 0.03,
};

/**
 * Simple Moving Average
 */
function sma(prices: number[], period: number): number {
  if (prices.length < period) return NaN;
  const slice = prices.slice(-period);
  return slice.reduce((s, p) => s + p, 0) / period;
}

/**
 * RSI (Wilder's smoothing)
 */
function rsi(prices: number[], period: number = 14): number {
  if (prices.length < period + 1) return 50;
  const changes: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    changes.push(prices[i] - prices[i - 1]);
  }
  let avgGain = 0, avgLoss = 0;
  for (let i = 0; i < period; i++) {
    if (changes[i] > 0) avgGain += changes[i];
    else avgLoss -= changes[i];
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = period; i < changes.length; i++) {
    const change = changes[i];
    if (change > 0) {
      avgGain = (avgGain * (period - 1) + change) / period;
      avgLoss = (avgLoss * (period - 1)) / period;
    } else {
      avgLoss = (avgLoss * (period - 1) - change) / period;
      avgGain = (avgGain * (period - 1)) / period;
    }
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function analyzeSymbol(
  symbol: string,
  name: string,
  closes: number[],
  config: ScannerConfig = DEFAULT_SCANNER_CONFIG
): ScannerSignal {
  const detectedAt = new Date().toISOString();
  if (closes.length < config.smaLong) {
    return {
      symbol, name, action: 'SKIP',
      reason: `Insufficient history (${closes.length} < ${config.smaLong})`,
      stopLoss: 0, takeProfit: 0, confidence: 0,
      detectedAt,
    };
  }
  const last = closes[closes.length - 1];
  const sma20 = sma(closes, config.smaShort);
  const sma50 = sma(closes, config.smaLong);
  const rsiVal = rsi(closes, config.rsiPeriod);
  const trendUp = sma20 > sma50;
  const trendDown = sma20 < sma50;
  const bullishCross = sma20 > sma50 && closes[closes.length - 2] < sma(closes.slice(0, -1), config.smaShort);

  let action: 'BUY' | 'HOLD' | 'SKIP' = 'SKIP';
  let reason = '';
  let confidence = 0;

  // BUY signal: golden cross + RSI not overbought, or oversold bounce
  if (bullishCross && rsiVal < 70 && rsiVal > 40) {
    action = 'BUY';
    reason = `Golden cross (SMA20>${config.smaLong}), RSI ${rsiVal.toFixed(1)} in healthy range`;
    confidence = 0.7;
  } else if (rsiVal < config.rsiBuyBelow && trendUp) {
    action = 'BUY';
    reason = `Oversold pullback in uptrend, RSI ${rsiVal.toFixed(1)} < ${config.rsiBuyBelow}`;
    confidence = 0.65;
  } else if (rsiVal > config.rsiBuyAbove && trendUp) {
    action = 'BUY';
    reason = `Momentum breakout, RSI ${rsiVal.toFixed(1)} > ${config.rsiBuyAbove} with uptrend`;
    confidence = 0.55;
  } else if (trendDown && rsiVal > 70) {
    action = 'SKIP';
    reason = `Downtrend with overbought RSI ${rsiVal.toFixed(1)} — wait for reversal`;
    confidence = 0.8;
  } else {
    action = 'HOLD';
    reason = `No clear setup: SMA20 ${trendUp ? '>' : '<'} SMA${config.smaLong}, RSI ${rsiVal.toFixed(1)}`;
    confidence = 0.4;
  }

  return {
    symbol, name, action, reason,
    price: last,
    sma20: Math.round(sma20 * 100) / 100,
    sma50: Math.round(sma50 * 100) / 100,
    rsi: Math.round(rsiVal * 10) / 10,
    stopLoss: Math.round(last * (1 - config.stopLossPct) * 100) / 100,
    takeProfit: Math.round(last * (1 + config.takeProfitPct) * 100) / 100,
    confidence,
    detectedAt,
  };
}

/**
 * Persist scanner output to a daily log file
 */
export function saveScanResult(signals: ScannerSignal[]): string {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);
  const file = join(DATA_DIR, `${today}.json`);
  const out = { date: today, count: signals.length, signals };
  writeFileSync(file, JSON.stringify(out, null, 2), 'utf8');
  // Also log to Hansal/Rahul memory if any BUY signals
  const buys = signals.filter(s => s.action === 'BUY');
  if (buys.length > 0) {
    const logFile = join(MEMORY_DIR, 'rahul', `${today}.md`);
    if (!existsSync(join(MEMORY_DIR, 'rahul'))) mkdirSync(join(MEMORY_DIR, 'rahul'), { recursive: true });
    if (!existsSync(logFile)) {
      writeFileSync(logFile, `# US SCANNER - ${today}\n\n`, 'utf8');
    }
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const entry = `\n\n## ${timeStr} IST — US Scanner BUY signals\n\n` +
      buys.map(b => `- **${b.symbol}** (${b.name}) @ $${b.price} | SL $${b.stopLoss} / TP $${b.takeProfit} | ${b.reason} | conf ${(b.confidence * 100).toFixed(0)}%`).join('\n');
    appendFileSync(logFile, entry, 'utf8');
  }
  return file;
}

/**
 * Load cached closes (placeholder — real implementation would fetch from Yahoo Finance)
 */
export function loadCloses(symbol: string): number[] {
  const file = join(DATA_DIR, `${symbol}-closes.json`);
  if (existsSync(file)) {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      if (Array.isArray(data.closes)) return data.closes;
    } catch {}
  }
  return [];
}

export function saveCloses(symbol: string, closes: number[]): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  const file = join(DATA_DIR, `${symbol}-closes.json`);
  writeFileSync(file, JSON.stringify({ symbol, closes, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}
