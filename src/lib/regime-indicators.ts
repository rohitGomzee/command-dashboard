/**
 * regime-indicators.ts
 *
 * Real indicator computation for the signal-gate regime classifier.
 *
 * Before this existed, /api/trading/run-cycle passed NO indicators to the
 * gate, so classifyRegime() fell back to defaultIndicators() which hacked
 * priceVs200ma from the signal's CALL/PUT type -> regime calls were guesses.
 * It also fed Math.random()-synthesized closes to the credit-spread RV
 * estimate, so IV was junk.
 *
 * This module computes the real numbers the gate expects, from real daily
 * OHLC (Yahoo ^NSEI / ^NSEBANK via backtest/data-source):
 *   - ADX(14)        trend strength (>22 trend, <18 range, per classifyRegime)
 *   - RSI(14)        momentum
 *   - priceVs200ma   +1 if last close above SMA(200), -1 if below, 0 if
 *                    insufficient history
 *   - closes         raw close array (reused by credit-spread-live for RV)
 *
 * Pure, no I/O. Standard Wilder ADX + Wilder RSI.
 */

import { Candle } from './backtest/data-source';

export interface RegimeIndicators {
  adx: number;
  rsi: number;
  priceVs200ma: number; // 1, -1, or 0
  closes: number[];
}

/** Simple moving average of the last `period` closes. NaN if not enough data. */
function smaLast(closes: number[], period: number): number {
  if (closes.length < period) return NaN;
  let s = 0;
  for (let i = closes.length - period; i < closes.length; i++) s += closes[i];
  return s / period;
}

/** Wilder's RSI(14). Returns the latest value, or 50 if insufficient data. */
export function calcRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gains += d;
    else losses -= d;
  }
  let avgG = gains / period;
  let avgL = losses / period;
  let rsi = 100 - 100 / (1 + avgG / (avgL || 1e-8));
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgG = (avgG * (period - 1) + g) / period;
    avgL = (avgL * (period - 1) + l) / period;
    rsi = 100 - 100 / (1 + avgG / (avgL || 1e-8));
  }
  return rsi;
}

/** Wilder's ADX(14). Returns the latest ADX, or 0 if insufficient data. */
export function calcADX(highs: number[], lows: number[], closes: number[], period = 14): number {
  const n = closes.length;
  if (n < period * 2 + 1) return 0; // need enough bars for smoothed DX to stabilize
  const tr: number[] = new Array(n).fill(0);
  const plusDM: number[] = new Array(n).fill(0);
  const minusDM: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const up = highs[i] - highs[i - 1];
    const dn = lows[i - 1] - lows[i];
    tr[i] = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
    plusDM[i] = up > dn && up > 0 ? up : 0;
    minusDM[i] = dn > up && dn > 0 ? dn : 0;
  }
  // Wilder smoothing of first `period` values
  let smTR = 0;
  let smPlus = 0;
  let smMinus = 0;
  for (let i = 1; i <= period; i++) {
    smTR += tr[i];
    smPlus += plusDM[i];
    smMinus += minusDM[i];
  }
  const dx: number[] = [];
  for (let i = period + 1; i < n; i++) {
    smTR = smTR - smTR / period + tr[i];
    smPlus = smPlus - smPlus / period + plusDM[i];
    smMinus = smMinus - smMinus / period + minusDM[i];
    const plusDI = (smPlus / (smTR || 1e-8)) * 100;
    const minusDI = (smMinus / (smTR || 1e-8)) * 100;
    const diSum = plusDI + minusDI;
    dx.push((Math.abs(plusDI - minusDI) / (diSum || 1e-8)) * 100);
  }
  if (dx.length < period) return dx.length ? dx[dx.length - 1] : 0;
  // ADX = Wilder smoothed DX
  let adx = 0;
  for (let i = 0; i < period; i++) adx += dx[i];
  adx /= period;
  for (let i = period; i < dx.length; i++) {
    adx = (adx * (period - 1) + dx[i]) / period;
  }
  return adx;
}

/**
 * Compute the indicator bundle the gate expects, from daily candles.
 * `candles` should be oldest-first (Yahoo order from fetchYahooOHLC).
 */
export function computeRegimeIndicators(candles: Candle[]): RegimeIndicators {
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const lastClose = closes.length ? closes[closes.length - 1] : 0;
  const sma200 = smaLast(closes, 200);
  let priceVs200ma = 0;
  if (!Number.isNaN(sma200)) {
    priceVs200ma = lastClose > sma200 ? 1 : lastClose < sma200 ? -1 : 0;
  }
  return {
    adx: Math.round(calcADX(highs, lows, closes, 14) * 100) / 100,
    rsi: Math.round(calcRSI(closes, 14) * 100) / 100,
    priceVs200ma,
    closes,
  };
}