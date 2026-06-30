// Port of tubakhxn/mean-reversion-bot to TypeScript
// Original repo: https://github.com/tubakhxn/mean-reversion-bot
// Z-score based mean reversion on BANKNIFTY 5-min

import { Candle } from './data-source';
import { BotResult, Trade } from './breakout-momentum';

export interface MeanReversionParams {
  window: number;
  entryZ: number;       // enter when |z| > this
  exitZ: number;        // exit when z crosses 0
  fee: number;          // 0.001 = 0.1% per trade
  capital: number;
}

export const DEFAULT_MEAN_REVERSION_PARAMS: MeanReversionParams = {
  window: 30,           // 30 × 5min = 2.5 hour window
  entryZ: 2.0,
  exitZ: 0.5,
  fee: 0.0005,
  capital: 15000,
};

export function runMeanReversion(candles: Candle[], params: MeanReversionParams = DEFAULT_MEAN_REVERSION_PARAMS): BotResult {
  const closes = candles.map(c => c.close);
  const rollingMean: number[] = new Array(closes.length).fill(NaN);
  const rollingStd: number[] = new Array(closes.length).fill(NaN);
  for (let i = params.window - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - params.window + 1; j <= i; j++) sum += closes[j];
    const mean = sum / params.window;
    let sq = 0;
    for (let j = i - params.window + 1; j <= i; j++) sq += (closes[j] - mean) ** 2;
    rollingMean[i] = mean;
    rollingStd[i] = Math.sqrt(sq / params.window);
  }
  const zscore: number[] = closes.map((_, i) =>
    isNaN(rollingMean[i]) || isNaN(rollingStd[i]) || rollingStd[i] === 0 ? 0 :
    (closes[i] - rollingMean[i]) / rollingStd[i]
  );

  const trades: Trade[] = [];
  const equity: number[] = new Array(closes.length).fill(params.capital);
  let position: 'long' | 'short' | null = null;
  let entryPrice = 0, entryTime = 0, shares = 0;
  let currentEquity = params.capital;

  for (let i = params.window; i < candles.length; i++) {
    const z = zscore[i];
    const price = candles[i].close;
    if (position === null) {
      if (z < -params.entryZ) {
        position = 'long';
        entryPrice = price; entryTime = candles[i].time;
        shares = (currentEquity * (1 - params.fee)) / entryPrice;
        currentEquity -= currentEquity * params.fee;
      } else if (z > params.entryZ) {
        position = 'short';
        entryPrice = price; entryTime = candles[i].time;
        shares = (currentEquity * (1 - params.fee)) / entryPrice;
        currentEquity -= currentEquity * params.fee;
      }
    } else {
      const shouldExit = (position === 'long' && z > -params.exitZ) || (position === 'short' && z < params.exitZ);
      if (shouldExit) {
        const exitPrice = price;
        const pnlPct = position === 'long' ? (exitPrice - entryPrice) / entryPrice : (entryPrice - exitPrice) / entryPrice;
        currentEquity = currentEquity * (1 + pnlPct - params.fee);
        trades.push({
          entryTime, exitTime: candles[i].time, entryPrice, exitPrice,
          position: position, pnl: currentEquity * pnlPct, exitReason: 'z_exit',
        });
        position = null;
      }
    }
    // Mark-to-market
    if (position === 'long') equity[i] = currentEquity * (price / entryPrice) * (1 - params.fee);
    else if (position === 'short') equity[i] = currentEquity * (entryPrice / price) * (1 - params.fee);
    else equity[i] = currentEquity;
  }

  return { bot: 'mean-reversion', params: params as any, trades, equity, metrics: computeMetrics(trades, equity, params.capital) };
}

function computeMetrics(trades: Trade[], equity: number[], startCap: number): BotResult['metrics'] {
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