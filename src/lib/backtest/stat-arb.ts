// Port of tubakhxn/Statistical-Arbitrage-Trading-Bot to TypeScript
// Original repo: https://github.com/tubakhxn/Statistical-Arbitrage-Trading-Bot
// Pairs trading: NIFTY vs BANKNIFTY spread (correlated Indian indices)

import { Candle } from './data-source';
import { BotResult, Trade } from './breakout-momentum';

export interface StatArbParams {
  window: number;
  entryZ: number;
  exitZ: number;
  capital: number;
  fee: number;
}

export const DEFAULT_STAT_ARB_PARAMS: StatArbParams = {
  window: 50,           // 50 × 5min = ~4 hour spread window
  entryZ: 1.5,
  exitZ: 0.1,
  capital: 30000,        // split between legs
  fee: 0.0005,
};

/**
 * Run stat-arb on a pair of candle series.
 * @param asset1 NIFTY candles
 * @param asset2 BANKNIFTY candles
 * Returns spread (asset1 - beta*asset2) trades.
 */
export function runStatArb(asset1: Candle[], asset2: Candle[], params: StatArbParams = DEFAULT_STAT_ARB_PARAMS): BotResult {
  const n = Math.min(asset1.length, asset2.length);
  if (n === 0) return emptyResult(params);

  // Compute hedge ratio (beta) via simple OLS on full sample
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    const x = asset2[i].close, y = asset1[i].close;
    sumX += x; sumY += y; sumXY += x * y; sumXX += x * x;
  }
  const beta = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX || 1e-8);
  const alpha = (sumY - beta * sumX) / n;

  const spread: number[] = [];
  for (let i = 0; i < n; i++) spread.push(asset1[i].close - beta * asset2[i].close - alpha);

  // Z-score on spread
  const spreadMean: number[] = new Array(n).fill(NaN);
  const spreadStd: number[] = new Array(n).fill(NaN);
  for (let i = params.window - 1; i < n; i++) {
    let s = 0;
    for (let j = i - params.window + 1; j <= i; j++) s += spread[j];
    const m = s / params.window;
    let sq = 0;
    for (let j = i - params.window + 1; j <= i; j++) sq += (spread[j] - m) ** 2;
    spreadMean[i] = m;
    spreadStd[i] = Math.sqrt(sq / params.window);
  }
  const zscore: number[] = spread.map((s, i) =>
    isNaN(spreadMean[i]) || isNaN(spreadStd[i]) || spreadStd[i] === 0 ? 0 :
    (s - spreadMean[i]) / spreadStd[i]
  );

  const trades: Trade[] = [];
  const equity: number[] = new Array(n).fill(params.capital);
  let position: 'long' | 'short' | null = null;
  let entrySpread = 0, entryTime = 0;
  let currentEquity = params.capital;

  for (let i = params.window; i < n; i++) {
    const z = zscore[i];
    if (position === null) {
      if (z < -params.entryZ) {
        position = 'long'; entrySpread = spread[i]; entryTime = asset1[i].time;
      } else if (z > params.entryZ) {
        position = 'short'; entrySpread = spread[i]; entryTime = asset1[i].time;
      }
    } else {
      const shouldExit = (position === 'long' && z > -params.exitZ) || (position === 'short' && z < params.exitZ);
      if (shouldExit) {
        const exitSpread = spread[i];
        const pnlPerUnit = position === 'long' ? exitSpread - entrySpread : entrySpread - exitSpread;
        // PnL scaled: spread is in NIFTY units, we trade 1 unit per side
        // Rough ₹ conversion: assume 1 NIFTY unit ≈ ₹25 BANKNIFTY unit (lotted)
        const pnl = pnlPerUnit * (params.capital / 2 / asset1[Math.min(i, asset1.length - 1)].close);
        const feeCost = params.capital * params.fee;
        currentEquity += pnl - feeCost;
        trades.push({
          entryTime, exitTime: asset1[i].time,
          entryPrice: entrySpread, exitPrice: exitSpread,
          position: position, pnl, exitReason: 'z_exit',
        });
        position = null;
      }
    }
    equity[i] = currentEquity;
  }

  return { bot: 'stat-arb', params: { ...params, beta, alpha } as any, trades, equity, metrics: computeMetrics(trades, equity, params.capital) };
}

function emptyResult(params: StatArbParams): BotResult {
  return { bot: 'stat-arb', params: params as any, trades: [], equity: [], metrics: { totalPnL: 0, winRate: 0, numTrades: 0, profitFactor: 0, maxDrawdown: 0, sharpe: 0, finalEquity: params.capital } };
}

function computeMetrics(trades: Trade[], equity: number[], startCap: number): BotResult['metrics'] {
  if (!equity.length) return { totalPnL: 0, winRate: 0, numTrades: 0, profitFactor: 0, maxDrawdown: 0, sharpe: 0, finalEquity: startCap };
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const totalPnL = equity[equity.length - 1] - startCap;
  const winRate = trades.length ? wins.length / trades.length : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  let maxDD = 0, peak = equity[0];
  for (const e of equity) { if (e > peak) peak = e; const dd = peak - e; if (dd > maxDD) maxDD = dd; }
  const rets: number[] = [];
  for (let i = 1; i < equity.length; i++) rets.push((equity[i] - equity[i - 1]) / Math.max(equity[i - 1], 1));
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR = rets.length ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length) : 0;
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(252 * 75) : 0;
  return { totalPnL, winRate, numTrades: trades.length, profitFactor, maxDrawdown: maxDD, sharpe, finalEquity: equity[equity.length - 1] };
}