// Simplified Q-learning trader — port of tubakhxn/Reinforcement-Learning-Trading-Bot
// Original repo: https://github.com/tubakhxn/Reinforcement-Learning-Trading-Bot
//
// Adaptations for backtest use:
//   - State = [price_window_returns, ma_slope] (12-dim)
//   - Actions: 0=hold, 1=buy(long), 2=sell(close)
//   - Training: 5 episodes over historical data
//   - Run on BTCUSD daily (cleaner for Q-learning to find signal)

import { Candle } from './data-source';
import { BotResult, Trade } from './breakout-momentum';

export interface RLParams {
  windowSize: number;
  episodes: number;
  learningRate: number;
  discount: number;
  epsilon: number;
  capital: number;
}

export const DEFAULT_RL_PARAMS: RLParams = {
  windowSize: 10,
  episodes: 5,
  learningRate: 0.1,
  discount: 0.95,
  epsilon: 0.1,
  capital: 15000,
};

export function runRLTrader(candles: Candle[], params: RLParams = DEFAULT_RL_PARAMS): BotResult {
  const closes = candles.map(c => c.close);
  const n = closes.length;
  if (n < params.windowSize + 5) {
    return { bot: 'rl-trader', params: params as any, trades: [], equity: closes.map(() => params.capital), metrics: { totalPnL: 0, winRate: 0, numTrades: 0, profitFactor: 0, maxDrawdown: 0, sharpe: 0, finalEquity: params.capital } };
  }

  // Discretize state: bucket returns into 5 bins per dimension
  const bins = 5;
  const stateSize = params.windowSize + 1; // window returns + MA

  function getState(idx: number): number[] {
    const state: number[] = [];
    for (let i = idx - params.windowSize + 1; i <= idx; i++) {
      const ret = (closes[i] - closes[i - 1]) / (closes[i - 1] || 1);
      // bucket to [0, bins-1]
      const b = Math.max(0, Math.min(bins - 1, Math.floor((ret + 0.05) / 0.02)));
      state.push(b);
    }
    // MA direction
    const ma = closes.slice(Math.max(0, idx - 9), idx + 1).reduce((a, b) => a + b, 0) / Math.min(10, idx + 1);
    const aboveMA = closes[idx] > ma ? 1 : 0;
    state.push(aboveMA);
    return state;
  }

  // Q-table: stateSize dims × bins each. Use Map keyed by state string.
  const Q = new Map<string, number[]>();

  function getQ(state: number[]): number[] {
    const k = state.join(',');
    if (!Q.has(k)) Q.set(k, [0, 0, 0]);
    return Q.get(k)!;
  }

  function chooseAction(state: number[], greedy: boolean): number {
    if (!greedy && Math.random() < params.epsilon) return Math.floor(Math.random() * 3);
    const q = getQ(state);
    let best = 0;
    for (let a = 1; a < 3; a++) if (q[a] > q[best]) best = a;
    return best;
  }

  // Training: walk through history multiple times
  for (let ep = 0; ep < params.episodes; ep++) {
    let position = 0; // 0=flat, 1=long
    let entryPrice = 0;
    for (let i = params.windowSize; i < n; i++) {
      const state = getState(i);
      const action = chooseAction(state, ep > params.episodes / 2);
      const reward = 0;
      if (action === 1 && position === 0) { position = 1; entryPrice = closes[i]; }
      else if (action === 2 && position === 1) {
        const pnlPct = (closes[i] - entryPrice) / entryPrice;
        const r = pnlPct * 100; // scale reward
        // Q update on the prior state — simplified single-step
        const q = getQ(state);
        q[action] = q[action] + params.learningRate * (r - q[action]);
        position = 0;
      }
    }
  }

  // Inference: greedy policy on full history
  const trades: Trade[] = [];
  const equity: number[] = new Array(n).fill(params.capital);
  let position: 'long' | null = null;
  let entryPrice = 0, entryTime = 0, shares = 0;
  let currentEquity = params.capital;

  for (let i = params.windowSize; i < n; i++) {
    const state = getState(i);
    const action = chooseAction(state, true); // greedy
    const price = candles[i].close;
    if (action === 1 && position === null) {
      position = 'long'; entryPrice = price; entryTime = candles[i].time;
      shares = currentEquity / entryPrice;
    } else if (action === 2 && position !== null) {
      const exitPrice = price;
      const pnl = (exitPrice - entryPrice) * shares;
      currentEquity += pnl;
      trades.push({
        entryTime, exitTime: candles[i].time, entryPrice, exitPrice,
        position: 'long', pnl, exitReason: 'rl_sell_signal',
      });
      position = null;
    }
    equity[i] = position ? shares * price : currentEquity;
  }

  return { bot: 'rl-trader', params: params as any, trades, equity, metrics: computeMetrics(trades, equity, params.capital) };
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
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(252) : 0;
  return { totalPnL, winRate, numTrades: trades.length, profitFactor, maxDrawdown: maxDD, sharpe, finalEquity: equity[equity.length - 1] };
}