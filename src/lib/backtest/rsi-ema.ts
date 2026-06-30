// RSI + EMA Strategy Backtest - port of the original Hansal paper trader
// Original: obsolete/trading/hansal-bot (87.5% win rate, +Rs 68,699 on Rs 15K)
//
// Strategy:
//   - RSI(14) Oversold (<30) -> CALL (bullish reversal)
//   - RSI(14) Overbought (>70) -> PUT (bearish reversal)
//   - EMA(9) crosses above EMA(21) -> CALL
//   - EMA(9) crosses below EMA(21) -> PUT
//   - TP: 20% of premium (original) or configurable
//   - SL: 35% of premium
//   - REVERSAL: opposite signal closes current position
//
// Tests multiple TP levels (20%, 30%, 50%) to see which works with the same signal logic.

import { Candle } from './data-source';

export interface RSIPairParams {
  rsiPeriod: number;
  rsiOversold: number;
  rsiOverbought: number;
  emaFast: number;
  emaSlow: number;
  takeProfitPct: number;
  stopLossPct: number;
  costPerTrade: number;
  positionSize: number;       // qty per trade
  maxConcurrentPositions: number;
}

export const DEFAULT_PARAMS: RSIPairParams = {
  rsiPeriod: 14,
  rsiOversold: 30,
  rsiOverbought: 70,
  emaFast: 9,
  emaSlow: 21,
  takeProfitPct: 0.20,
  stopLossPct: 0.35,
  costPerTrade: 20,
  positionSize: 75,           // 1 lot NIFTY
  maxConcurrentPositions: 1,
};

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

export interface RsiEmaTrade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  position: 'CALL' | 'PUT';
  pnl: number;
  exitReason: 'TP' | 'SL' | 'REVERSAL' | 'EOD';
  entrySpot: number;
  exitSpot: number;
  signalType: string;
}

export interface RsiEmaResult {
  bot: string;
  params: any;
  trades: RsiEmaTrade[];
  equity: number[];
  metrics: {
    totalPnL: number;
    winRate: number;
    numTrades: number;
    profitFactor: number;
    maxDrawdown: number;
    sharpe: number;
    finalEquity: number;
    winsBySignalType: Record<string, number>;
    lossesBySignalType: Record<string, number>;
  };
}

/**
 * Estimate option premium from spot move.
 * For ATM option, delta ~0.5, so 1% move in spot = ~0.5% move in premium.
 * For deep ITM (delta 0.7+), 1% spot = ~0.7% premium.
 * Heuristic: premium = max(10, abs(spot - strike) * 0.5 + spot * 0.005) for ATM
 * This is rough - real option pricing needs Black-Scholes, but for signal backtest purposes
 * we use this to estimate TP/SL hit probability.
 */
function estimatePremium(spot: number, strike: number, side: 'CALL' | 'PUT', minutesToExpiry: number = 7 * 24 * 60): number {
  // ATM premium ~ 0.4-0.5% of spot for 1 week expiry
  // ITM adds intrinsic value
  let intrinsic = 0;
  if (side === 'CALL') intrinsic = Math.max(0, spot - strike);
  else intrinsic = Math.max(0, strike - spot);
  // Time value decays, use 0.4% spot as base
  const timeValue = spot * 0.004;
  return Math.max(5, intrinsic + timeValue);
}

/**
 * Run the RSI+EMA strategy backtest on intraday candles.
 * Uses close price to determine signals, option premium estimated from spot moves.
 */
export function runRsiEmaBacktest(candles: Candle[], params: RSIPairParams = DEFAULT_PARAMS): RsiEmaResult {
  const closes = candles.map(c => c.close);
  const rsi = calcRSI(closes, params.rsiPeriod);
  const emaFast = ema(closes, params.emaFast);
  const emaSlow = ema(closes, params.emaSlow);

  // Generate signal series
  const signals: ('CALL' | 'PUT' | null)[] = new Array(closes.length).fill(null);
  for (let i = 1; i < closes.length; i++) {
    // RSI signal
    if (rsi[i] < params.rsiOversold) signals[i] = 'CALL';
    else if (rsi[i] > params.rsiOverbought) signals[i] = 'PUT';
    // EMA crossover (overrides RSI for that bar)
    if (!isNaN(emaFast[i]) && !isNaN(emaSlow[i]) && !isNaN(emaFast[i-1]) && !isNaN(emaSlow[i-1])) {
      if (emaFast[i-1] <= emaSlow[i-1] && emaFast[i] > emaSlow[i]) signals[i] = 'CALL';
      else if (emaFast[i-1] >= emaSlow[i-1] && emaFast[i] < emaSlow[i]) signals[i] = 'PUT';
    }
  }

  // Run backtest
  const trades: RsiEmaTrade[] = [];
  const equity: number[] = new Array(closes.length).fill(params.positionSize * 50); // initial capital proxy
  let position: { side: 'CALL' | 'PUT'; entryTime: number; entryPrice: number; entrySpot: number; quantity: number; signalType: string } | null = null;
  let totalPnL = 0;

  for (let i = 1; i < closes.length; i++) {
    const sig = signals[i];
    if (position === null) {
      // No position - open on signal
      if (sig) {
        const strike = Math.round(closes[i] / 50) * 50; // ATM
        const premium = estimatePremium(closes[i], strike, sig);
        position = {
          side: sig,
          entryTime: candles[i].time,
          entryPrice: premium,
          entrySpot: closes[i],
          quantity: params.positionSize,
          signalType: rsi[i] < params.rsiOversold ? 'RSI Oversold' :
                      rsi[i] > params.rsiOverbought ? 'RSI Overbought' :
                      sig === 'CALL' ? 'EMA Bullish Crossover' : 'EMA Bearish Crossover',
        };
      }
    } else {
      // Position open - check REVERSAL first (this is the primary exit, like the original bot)
      // TP/SL are soft checks but the actual bot exits on REVERSAL signal most of the time
      const strike = Math.round(position.entrySpot / 50) * 50;
      const currentPremium = estimatePremium(closes[i], strike, position.side);
      let exitPrice: number | null = null;
      let exitReason: 'TP' | 'SL' | 'REVERSAL' | 'EOD' | null = null;

      // Opposite signal = REVERSAL exit (primary exit logic from original bot)
      if (sig && sig !== position.side) {
        exitPrice = currentPremium;
        exitReason = 'REVERSAL';
      } else {
        // TP/SL based on entry premium (secondary, only if no reversal)
        if (position.side === 'CALL') {
          if (currentPremium >= position.entryPrice * (1 + params.takeProfitPct)) {
            exitPrice = position.entryPrice * (1 + params.takeProfitPct);
            exitReason = 'TP';
          } else if (currentPremium <= position.entryPrice * (1 - params.stopLossPct)) {
            exitPrice = position.entryPrice * (1 - params.stopLossPct);
            exitReason = 'SL';
          }
        } else { // PUT
          if (currentPremium <= position.entryPrice * (1 - params.takeProfitPct)) {
            exitPrice = position.entryPrice * (1 - params.takeProfitPct);
            exitReason = 'TP';
          } else if (currentPremium >= position.entryPrice * (1 + params.stopLossPct)) {
            exitPrice = position.entryPrice * (1 + params.stopLossPct);
            exitReason = 'SL';
          }
        }
      }

      if (exitPrice !== null && exitReason) {
        const priceDiff = position.side === 'CALL' ? exitPrice - position.entryPrice : position.entryPrice - exitPrice;
        const grossPnl = priceDiff * position.quantity;
        const cost = params.costPerTrade * 2;
        const pnl = grossPnl - cost;
        totalPnL += pnl;
        trades.push({
          entryTime: position.entryTime,
          exitTime: candles[i].time,
          entryPrice: position.entryPrice,
          exitPrice,
          position: position.side,
          pnl,
          exitReason,
          entrySpot: position.entrySpot,
          exitSpot: closes[i],
          signalType: position.signalType,
        });
        position = null;
      }
    }
  }

  // Compute metrics
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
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

  const winsBySignalType: Record<string, number> = {};
  const lossesBySignalType: Record<string, number> = {};
  trades.forEach(t => {
    if (t.pnl > 0) winsBySignalType[t.signalType] = (winsBySignalType[t.signalType] || 0) + 1;
    else lossesBySignalType[t.signalType] = (lossesBySignalType[t.signalType] || 0) + 1;
  });

  return {
    bot: 'rsi-ema',
    params: params as any,
    trades,
    equity,
    metrics: {
      totalPnL,
      winRate,
      numTrades: trades.length,
      profitFactor,
      maxDrawdown: maxDD,
      sharpe,
      finalEquity: equity[equity.length - 1],
      winsBySignalType,
      lossesBySignalType,
    },
  };
}

/**
 * Sweep TP levels to see which is the sweet spot for RSI+EMA strategy.
 */
export function rsiEmaTpSweep(candles: Candle[]): Array<{ tp: number; result: RsiEmaResult }> {
  const tps = [0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.60, 0.80, 1.00];
  return tps.map(tp => ({
    tp,
    result: runRsiEmaBacktest(candles, { ...DEFAULT_PARAMS, takeProfitPct: tp }),
  }));
}