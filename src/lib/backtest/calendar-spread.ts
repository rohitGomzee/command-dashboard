// Calendar Spread Backtest
// Sell near-month option, buy far-month option at SAME STRIKE.
// Profit from faster theta decay of near-month.
// Win if underlying stays near strike at near expiry, so we can roll or close at profit.
//
// Example BANKNIFTY:
//   Sell 0 DTE (same week) 56000 CE @ 30
//   Buy 30 DTE 56000 CE @ 90
//   Net debit: 60 (we pay this)
//   Wait until near expiry - if spot stays near 56000, near-month expires worthless, far-month has time value
//   Close when near-month drops 50% (we capture Rs 15) - P&L = Rs 15 - Rs 60 = -Rs 45... LOSS
//
// Actually calendar spreads are LONG theta positions, harder to backtest with weekly expiry.
// Skip for now - need monthly expiries which we don't have in 60-day window.
//
// Simplified version: Use 7 DTE vs 14 DTE difference (weekly calendar)

import { Candle } from './data-source';
import { bsGreeks, realizedVolFromCloses, estimateIV } from './black-scholes';

export interface CalendarParams {
  shortDte: number;         // days to expiry for short leg (e.g. 7)
  longDte: number;          // days to expiry for long leg (e.g. 14)
  targetProfitPct: number;   // close at X% of max profit
  stopLossPct: number;       // close at X% of debit as loss
  deltaTarget: number;       // ATM (delta ~0.50) for both legs
  ivMultiplier: number;
  maxDebitPct: number;       // require debit <= X% of spot
  costPerTrade: number;
  lotSize: number;
}

export const DEFAULT_CALENDAR_PARAMS: CalendarParams = {
  shortDte: 7,
  longDte: 14,
  targetProfitPct: 0.50,
  stopLossPct: 0.50,
  deltaTarget: 0.50,
  ivMultiplier: 1.2,
  maxDebitPct: 0.005,
  costPerTrade: 20,
  lotSize: 30,
};

export interface CalendarTrade {
  entryTime: number;
  exitTime: number;
  debit: number;
  exitValue: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'DTE_MIN' | 'EXPIRY';
  spotAtEntry: number;
  spotAtExit: number;
  strike: number;
  isCall: boolean;
}

export interface CalendarResult {
  bot: string;
  params: any;
  trades: CalendarTrade[];
  metrics: {
    totalPnL: number;
    winRate: number;
    numTrades: number;
    profitFactor: number;
    maxDrawdown: number;
    sharpe: number;
    finalEquity: number;
    avgWin: number;
    avgLoss: number;
  };
}

function getIstDay(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const ist = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
}

function findStrikeForDelta(spot: number, targetDelta: number, dte: number, iv: number, isCall: boolean, interval: number): number {
  let lo = spot * 0.5, hi = spot * 1.5;
  for (let iter = 0; iter < 30; iter++) {
    const mid = (lo + hi) / 2;
    const g = bsGreeks({ spot, strike: mid, dteDays: dte, iv, isCall });
    const d = isCall ? g.delta : Math.abs(g.delta);
    const target = Math.abs(targetDelta);
    if (d > target) {
      if (isCall) lo = mid;
      else hi = mid;
    } else {
      if (isCall) hi = mid;
      else lo = mid;
    }
  }
  return Math.round(((lo + hi) / 2) / interval) * interval;
}

export function runCalendarBacktest(
  candles: Candle[],
  params: CalendarParams = DEFAULT_CALENDAR_PARAMS,
  strikeInterval: number = 100
): CalendarResult {
  const trades: CalendarTrade[] = [];
  const closes = candles.map(c => c.close);

  const days = new Map<string, number[]>();
  for (let i = 0; i < candles.length; i++) {
    const day = getIstDay(candles[i].time);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(i);
  }

  let lastTradeDayIndex = -1;
  let totalPnL = 0;
  const equityCurve: number[] = [];
  let peak = 0, maxDD = 0;

  for (const [day, indices] of days) {
    if (indices.length < 4) continue;
    const dayDate = new Date(day);
    const dayOfWeek = dayDate.getDay();
    // Only Mondays (entry weekly calendar, expire weekly)
    if (dayOfWeek !== 1) continue;
    if (lastTradeDayIndex >= 0 && indices[0] - lastTradeDayIndex < 6 * 75) continue;

    const entryBarIdx = indices[2];
    if (!entryBarIdx) continue;
    const entrySpot = candles[entryBarIdx].close;

    const recentCloses = closes.slice(Math.max(0, entryBarIdx - 20 * 75), entryBarIdx + 1);
    const rv = realizedVolFromCloses(recentCloses, 20);
    const iv = estimateIV(rv, params.ivMultiplier);

    // ATM call calendar (bullish bias - sells near, buys far)
    const isCall = true;
    const strike = findStrikeForDelta(entrySpot, params.deltaTarget, params.longDte, iv, isCall, strikeInterval);

    const shortG = bsGreeks({ spot: entrySpot, strike, dteDays: params.shortDte, iv, isCall });
    const longG = bsGreeks({ spot: entrySpot, strike, dteDays: params.longDte, iv, isCall });
    const debit = longG.price - shortG.price;
    const maxDebit = entrySpot * params.maxDebitPct;
    if (debit < 1 || debit > maxDebit) continue;

    let dteRemaining = params.shortDte;
    let exitBar = -1;
    let exitReason: CalendarTrade['exitReason'] = 'EXPIRY';
    let exitValue = 0;

    for (let d = 1; d <= params.shortDte; d++) {
      const targetBarIdx = entryBarIdx + d * 75;
      if (targetBarIdx >= candles.length) break;
      dteRemaining = params.shortDte - d;

      if (dteRemaining <= 1) {
        // Near month expired, close far month
        const exitSpot = candles[targetBarIdx].close;
        const farG = bsGreeks({ spot: exitSpot, strike, dteDays: params.longDte - d, iv, isCall });
        exitValue = farG.price;
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      const currentSpot = candles[targetBarIdx].close;
      const sG = bsGreeks({ spot: currentSpot, strike, dteDays: params.shortDte - d, iv, isCall });
      const lG = bsGreeks({ spot: currentSpot, strike, dteDays: params.longDte - d, iv, isCall });
      const currentSpreadValue = lG.price - sG.price;

      // TP: spread value <= 50% of debit (we paid debit, value dropped = profit)
      if (currentSpreadValue <= debit * (1 - params.targetProfitPct)) {
        exitValue = currentSpreadValue;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }

      // SL: spread value >= 2x debit (loss)
      if (currentSpreadValue >= debit * (1 + params.stopLossPct)) {
        exitValue = currentSpreadValue;
        exitBar = targetBarIdx;
        exitReason = 'STOP';
        break;
      }
    }

    if (exitBar < 0) {
      const exitBarIdx = Math.min(entryBarIdx + params.shortDte * 75, candles.length - 1);
      const exitSpot = candles[exitBarIdx].close;
      // Short month expired worthless, long month has time value
      const farG = bsGreeks({ spot: exitSpot, strike, dteDays: Math.max(0, params.longDte - params.shortDte), iv, isCall });
      exitValue = farG.price;
      exitBar = exitBarIdx;
      exitReason = 'EXPIRY';
    }

    const grossPnl = (exitValue - debit) * params.lotSize;
    const costs = params.costPerTrade * 2;
    const pnl = grossPnl - costs;

    trades.push({
      entryTime: candles[entryBarIdx].time,
      exitTime: candles[exitBar].time,
      debit,
      exitValue,
      pnl,
      exitReason,
      spotAtEntry: entrySpot,
      spotAtExit: candles[exitBar].close,
      strike,
      isCall,
    });

    totalPnL += pnl;
    lastTradeDayIndex = exitBar;
    const running = 15000 + totalPnL;
    equityCurve.push(running);
    if (running > peak) peak = running;
    const dd = peak - running;
    if (dd > maxDD) maxDD = dd;
  }

  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const winRate = trades.length ? wins.length / trades.length : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;
  const rets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) rets.push((equityCurve[i] - equityCurve[i - 1]) / Math.max(equityCurve[i - 1], 1));
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR = rets.length ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length) : 0;
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(52) : 0;

  return {
    bot: 'calendar-spread',
    params: params as any,
    trades,
    metrics: {
      totalPnL,
      winRate,
      numTrades: trades.length,
      profitFactor,
      maxDrawdown: maxDD,
      sharpe,
      finalEquity: 15000 + totalPnL,
      avgWin,
      avgLoss,
    },
  };
}