// Port of tubakhxn/breakout-momentum-bot to TypeScript
// Adapted for NIFTY/BANKNIFTY 5-min candles with stricter risk rules.
// Original repo: https://github.com/tubakhxn/breakout-momentum-bot
//
// Key adaptations:
//   - Lookback tuned for 5-min (was daily)
//   - SL/TP tighter for intraday
//   - Position sizing respects Rohit's ₹15K budget rule

import { Candle } from './data-source';

export interface BreakoutParams {
  lookback: number;
  momentumType: 'rsi' | 'sma_slope' | 'macd';
  rsiPeriod: number;
  rsiThreshold: number;
  smaSlopePeriod: number;
  smaSlopeMin: number;
  stopLossPct: number;
  takeProfitPct: number;
  capital: number;
  riskPct: number;
  costPerTrade: number;     // brokerage + STT in ₹ per order leg (default 0 = off)
  minBarsBetween: number;   // cooldown to prevent overtrading
  trendFilter: 'none' | 'ema200' | 'adx';
  adxMin: number;
}

export const DEFAULT_BREAKOUT_PARAMS: BreakoutParams = {
  lookback: 12,
  momentumType: 'rsi',
  rsiPeriod: 14,
  rsiThreshold: 55,
  smaSlopePeriod: 10,
  smaSlopeMin: 0.05,
  stopLossPct: 0.0035,
  takeProfitPct: 0.007,
  capital: 15000,
  riskPct: 0.02,
  costPerTrade: 0,
  minBarsBetween: 0,
  trendFilter: 'none',
  adxMin: 20,
};

export interface Trade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  position: 'long' | 'short';
  pnl: number;
  exitReason: string;
}

export interface BotResult {
  bot: string;
  params: Record<string, any>;
  trades: Trade[];
  equity: number[];
  metrics: {
    totalPnL: number;
    winRate: number;
    numTrades: number;
    profitFactor: number;
    maxDrawdown: number;
    sharpe: number;
    finalEquity: number;
  };
}

function calcRSI(closes: number[], period: number): number[] {
  const out: number[] = new Array(closes.length).fill(50);
  if (closes.length < period + 1) return out;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  let avgG = gains / period, avgL = losses / period;
  out[period] = 100 - 100 / (1 + (avgG / (avgL || 1e-8)));
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgG = (avgG * (period - 1) + g) / period;
    avgL = (avgL * (period - 1) + l) / period;
    out[i] = 100 - 100 / (1 + (avgG / (avgL || 1e-8)));
  }
  return out;
}

function smaSlope(closes: number[], period: number): number[] {
  const out: number[] = new Array(closes.length).fill(0);
  if (closes.length < period + 1) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += closes[i];
  out[period - 1] = sum / period;
  for (let i = period; i < closes.length; i++) {
    sum += closes[i] - closes[i - period];
    out[i] = sum / period;
  }
  const slope: number[] = new Array(out.length).fill(0);
  for (let i = 1; i < out.length; i++) slope[i] = out[i] - out[i - 1];
  return slope;
}

function ema(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function macdLine(closes: number[], fast = 12, slow = 26): number[] {
  const emaFast = ema(closes, fast);
  const emaSlow = ema(closes, slow);
  return closes.map((_, i) => (isNaN(emaFast[i]) || isNaN(emaSlow[i]) ? 0 : emaFast[i] - emaSlow[i]));
}

function adx(highs: number[], lows: number[], closes: number[], period = 14): number[] {
  const out: number[] = new Array(closes.length).fill(0);
  if (closes.length < period + 1) return out;
  const tr: number[] = [0];
  const plusDM: number[] = [0];
  const minusDM: number[] = [0];
  for (let i = 1; i < closes.length; i++) {
    const up = highs[i] - highs[i - 1];
    const dn = lows[i - 1] - lows[i];
    plusDM.push(up > dn && up > 0 ? up : 0);
    minusDM.push(dn > up && dn > 0 ? dn : 0);
    tr.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
  }
  // Wilder smoothing
  let smTR = tr.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smPlus = plusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smMinus = minusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);
  for (let i = period; i < closes.length; i++) {
    if (i > period) {
      smTR = smTR - smTR / period + tr[i];
      smPlus = smPlus - smPlus / period + plusDM[i];
      smMinus = smMinus - smMinus / period + minusDM[i];
    }
    const plusDI = 100 * (smPlus / (smTR || 1));
    const minusDI = 100 * (smMinus / (smTR || 1));
    const dx = 100 * Math.abs(plusDI - minusDI) / ((plusDI + minusDI) || 1);
    if (i === period) out[i] = dx;
    else out[i] = (out[i - 1] * (period - 1) + dx) / period;
  }
  return out;
}

export function runBreakoutMomentum(candles: Candle[], params: BreakoutParams = DEFAULT_BREAKOUT_PARAMS): BotResult {
  const closes = candles.map(c => c.close);
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);
  const rsi = calcRSI(closes, params.rsiPeriod);
  const slope = smaSlope(closes, params.smaSlopePeriod);
  const macd = params.momentumType === 'macd' ? macdLine(closes) : [];
  const ema200 = params.trendFilter === 'ema200' ? ema(closes, 200) : [];
  const adxSeries = params.trendFilter === 'adx' ? adx(highs, lows, closes, 14) : [];

  // Rolling high/low with shift(1)
  const rollingHigh: number[] = new Array(closes.length).fill(NaN);
  const rollingLow: number[] = new Array(closes.length).fill(NaN);
  for (let i = params.lookback; i < closes.length; i++) {
    let h = -Infinity, l = Infinity;
    for (let j = i - params.lookback; j < i; j++) {
      if (candles[j].high > h) h = candles[j].high;
      if (candles[j].low < l) l = candles[j].low;
    }
    rollingHigh[i] = h;
    rollingLow[i] = l;
  }

  const trades: Trade[] = [];
  const equity: number[] = new Array(closes.length).fill(params.capital);
  let position: 'long' | 'short' | null = null;
  let entryPrice = 0, entryTime = 0, size = 0, stopLoss = 0, takeProfit = 0;
  let currentEquity = params.capital;
  let lastExitBar = -Infinity;

  function momentumLong(i: number): boolean {
    if (params.momentumType === 'rsi') return rsi[i] > params.rsiThreshold;
    if (params.momentumType === 'sma_slope') return slope[i] > params.smaSlopeMin;
    return macd[i] > 0;
  }
  function momentumShort(i: number): boolean {
    if (params.momentumType === 'rsi') return rsi[i] < (100 - params.rsiThreshold);
    if (params.momentumType === 'sma_slope') return slope[i] < -params.smaSlopeMin;
    return macd[i] < 0;
  }
  function trendLong(i: number): boolean {
    if (params.trendFilter === 'ema200') return !isNaN(ema200[i]) && closes[i] > ema200[i];
    if (params.trendFilter === 'adx') return adxSeries[i] >= params.adxMin;
    return true;
  }
  function trendShort(i: number): boolean {
    if (params.trendFilter === 'ema200') return !isNaN(ema200[i]) && closes[i] < ema200[i];
    if (params.trendFilter === 'adx') return adxSeries[i] >= params.adxMin;
    return true;
  }

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const cooldownOK = i - lastExitBar >= params.minBarsBetween;
    const longSignal = !isNaN(rollingHigh[i]) && c.close > rollingHigh[i] && momentumLong(i) && trendLong(i) && cooldownOK;
    const shortSignal = !isNaN(rollingLow[i]) && c.close < rollingLow[i] && momentumShort(i) && trendShort(i) && cooldownOK;

    if (position === null) {
      if (longSignal) {
        position = 'long';
        entryPrice = c.close; entryTime = c.time;
        size = (currentEquity * params.riskPct) / (params.stopLossPct * entryPrice);
        stopLoss = entryPrice * (1 - params.stopLossPct);
        takeProfit = entryPrice * (1 + params.takeProfitPct);
      } else if (shortSignal) {
        position = 'short';
        entryPrice = c.close; entryTime = c.time;
        size = (currentEquity * params.riskPct) / (params.stopLossPct * entryPrice);
        stopLoss = entryPrice * (1 + params.stopLossPct);
        takeProfit = entryPrice * (1 - params.takeProfitPct);
      }
    } else {
      let exit = false, exitPrice = c.close, exitReason = 'reverse';
      if (position === 'long') {
        if (c.low <= stopLoss) { exit = true; exitPrice = stopLoss; exitReason = 'stop_loss'; }
        else if (c.high >= takeProfit) { exit = true; exitPrice = takeProfit; exitReason = 'take_profit'; }
        else if (shortSignal) { exit = true; exitPrice = c.close; exitReason = 'reverse'; }
      } else {
        if (c.high >= stopLoss) { exit = true; exitPrice = stopLoss; exitReason = 'stop_loss'; }
        else if (c.low <= takeProfit) { exit = true; exitPrice = takeProfit; exitReason = 'take_profit'; }
        else if (longSignal) { exit = true; exitPrice = c.close; exitReason = 'reverse'; }
      }
      if (exit) {
        const grossPnl = position === 'long' ? (exitPrice - entryPrice) * size : (entryPrice - exitPrice) * size;
        // Round-trip cost (entry + exit) deducted from pnl
        const cost = params.costPerTrade * 2 * Math.max(1, Math.round(size));
        const pnl = grossPnl - cost;
        currentEquity += pnl;
        trades.push({ entryTime, exitTime: c.time, entryPrice, exitPrice, position: position, pnl, exitReason });
        position = null;
        lastExitBar = i;
      }
    }
    // Mark-to-market equity curve
    if (position === 'long') equity[i] = currentEquity + (c.close - entryPrice) * size;
    else if (position === 'short') equity[i] = currentEquity + (entryPrice - c.close) * size;
    else equity[i] = currentEquity;
  }

  return { bot: 'breakout-momentum', params: params as any, trades, equity, metrics: computeMetrics(trades, equity, params.capital) };
}

function computeMetrics(trades: Trade[], equity: number[], startCap: number): BotResult['metrics'] {
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const totalPnL = trades.reduce((s, t) => s + t.pnl, 0);
  const winRate = trades.length ? wins.length / trades.length : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  let maxDD = 0, peak = equity[0];
  for (const e of equity) { if (e > peak) peak = e; const dd = peak - e; if (dd > maxDD) maxDD = dd; }
  const rets: number[] = [];
  for (let i = 1; i < equity.length; i++) rets.push((equity[i] - equity[i - 1]) / equity[i - 1]);
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR = rets.length ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length) : 0;
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(252 * 75) : 0; // 252 trading days × 75 five-min bars per day
  return { totalPnL, winRate, numTrades: trades.length, profitFactor, maxDrawdown: maxDD, sharpe, finalEquity: equity[equity.length - 1] };
}