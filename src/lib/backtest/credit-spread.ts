// Credit Spread Backtest - the high win rate strategy
// SELL an OTM option, BUY a further OTM option to define risk. Net credit received.
// WIN if at expiry, the spread is worth < 50% of credit (close at 50% profit).
// LOSE if the spread goes against us (max loss = spread width - credit).
//
// Examples:
//   Bull put spread (bet NIFTY stays above 24000):
//     Sell 24000 PE @ Rs 50 (collect 50)
//     Buy 23900 PE @ Rs 30 (pay 30)
//     Net credit: Rs 20
//     Max loss: Rs 100 - 20 = Rs 80
//     Win rate: 75-85% if 24000 is ~3% OTM
//     Reward/Risk: 1:4 (very favorable)

import { Candle } from './data-source';
import { bsPrice, realizedVolFromCloses, estimateIV, bsGreeks } from './black-scholes';

export interface CreditSpreadParams {
  dteEntry: number;           // days to expiry at entry (e.g. 7)
  dteMin: number;             // exit when DTE drops below this (e.g. 1)
  targetProfitPct: number;    // close at 50% of credit captured
  stopLossMultiplier: number; // close at 2x credit as loss (e.g. 2.0)
  deltaTarget: number;        // sell at this delta, e.g. 0.20 (80% prob of expiring worthless)
  ivMultiplier: number;       // IV = RV * this (1.2 typical)
  spreadWidth: number;        // in points, e.g. 100
  minDaysBetweenTrades: number; // avoid weekly concentration
  minCreditPct: number;       // require credit >= X% of width (e.g. 0.20 = 20% of width)
  costPerTrade: number;       // brokerage per leg
  lotSize: number;            // NIFTY 75, BANKNIFTY 30
}

export const DEFAULT_CREDIT_PARAMS: CreditSpreadParams = {
  dteEntry: 7,
  dteMin: 1,
  targetProfitPct: 0.50,
  stopLossMultiplier: 2.0,
  deltaTarget: 0.20,
  ivMultiplier: 1.2,
  spreadWidth: 100,
  minDaysBetweenTrades: 2,
  minCreditPct: 0.15,
  costPerTrade: 20,
  lotSize: 75,
};

export interface CreditTrade {
  entryTime: number;
  exitTime: number;
  entryCredit: number;
  exitCost: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'EXPIRY' | 'DTE_MIN';
  spotAtEntry: number;
  spotAtExit: number;
  spreadType: 'BULL_PUT' | 'BEAR_CALL';
  shortStrike: number;
  longStrike: number;
  dteEntry: number;
  dteExit: number;
}

export interface CreditResult {
  bot: string;
  params: any;
  trades: CreditTrade[];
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

/**
 * Run credit spread backtest.
 * Strategy: each trading day at 9:30 AM, if conditions met, sell a credit spread.
 * For backtest simplicity, we simulate weekly entries (every Monday or first day of week).
 * Exit at 50% profit, 2x loss, or at expiry.
 */
export function runCreditSpreadBacktest(
  candles: Candle[],
  params: CreditSpreadParams = DEFAULT_CREDIT_PARAMS,
  strikeInterval: number = 50,
  spreadType: 'BULL_PUT' | 'BEAR_CALL' | 'AUTO' = 'AUTO'
): CreditResult {
  const trades: CreditTrade[] = [];
  const closes = candles.map(c => c.close);
  const highs = candles.map(c => c.high);
  const lows = candles.map(c => c.low);

  // Group by day
  const days = new Map<string, number[]>();
  for (let i = 0; i < candles.length; i++) {
    const day = getIstDay(candles[i].time);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(i);
  }

  // Track recent trades for dedup
  let lastTradeDay: string | null = null;
  let lastTradeDayIndex = -1;
  let totalPnL = 0;
  const equityCurve: number[] = [];
  let peak = 0, maxDD = 0;

  for (const [day, indices] of days) {
    if (indices.length < 4) continue;

    // Only enter on day 1, 3, 5 of week (skip congestion) or every other day
    const dayDate = new Date(day);
    const dayOfWeek = dayDate.getDay();
    // Enter on Tue (2), Wed (3), Thu (4) to avoid Monday gap risk
    if (![2, 3, 4].includes(dayOfWeek)) continue;

    // Skip if too soon after last trade
    if (lastTradeDayIndex >= 0) {
      const daysSince = indices[0] - lastTradeDayIndex;
      // Convert bar diff to days (75 bars per day at 5-min)
      if (daysSince < params.minDaysBetweenTrades * 75) continue;
    }

    // Use morning spot at 9:30 AM (3rd 5-min bar, index 2)
    const entryBarIdx = indices[2];
    if (!entryBarIdx) continue;
    const entrySpot = candles[entryBarIdx].close;

    // Compute RV from last 20 days
    const recentCloses = closes.slice(Math.max(0, entryBarIdx - 20 * 75), entryBarIdx + 1);
    const rv = realizedVolFromCloses(recentCloses, 20);
    const iv = estimateIV(rv, params.ivMultiplier);

    // Determine spread direction
    let actualSpreadType: 'BULL_PUT' | 'BEAR_CALL';
    if (spreadType === 'AUTO') {
      // Use momentum: 20-bar ROC
      const roc = (entrySpot - candles[Math.max(0, entryBarIdx - 20)].close) / candles[Math.max(0, entryBarIdx - 20)].close;
      actualSpreadType = roc > 0 ? 'BULL_PUT' : 'BEAR_CALL';
    } else {
      actualSpreadType = spreadType;
    }

    // Find short strike at target delta
    const isCall = actualSpreadType === 'BEAR_CALL';
    // For bull put: sell ATM-PUToffset, target delta 0.20
    // For bear call: sell ATM+CallOffset, target delta 0.20
    let shortStrike: number;
    if (isCall) {
      // Sell call above spot
      shortStrike = findStrikeForDelta(entrySpot, params.deltaTarget, params.dteEntry, iv, true, strikeInterval);
    } else {
      // Sell put below spot
      shortStrike = findStrikeForDelta(entrySpot, -params.deltaTarget, params.dteEntry, iv, false, strikeInterval);
    }

    // Long strike is spreadWidth away
    const longStrike = isCall ? shortStrike + params.spreadWidth : shortStrike - params.spreadWidth;

    // Compute entry credit
    const shortGreeks = bsGreeks({ spot: entrySpot, strike: shortStrike, dteDays: params.dteEntry, iv, isCall });
    const longGreeks = bsGreeks({ spot: entrySpot, strike: longStrike, dteDays: params.dteEntry, iv, isCall });
    const entryCredit = shortGreeks.price - longGreeks.price;

    // Filter: require minimum credit
    const minCredit = params.spreadWidth * params.minCreditPct;
    if (entryCredit < minCredit) continue;

    // Walk forward day by day until exit condition
    let dteRemaining = params.dteEntry;
    let exitBar = -1;
    let exitReason: CreditTrade['exitReason'] = 'EXPIRY';
    let exitCost = 0;

    for (let d = 1; d <= params.dteEntry; d++) {
      // Find the bar at same time of day, d days later
      const targetBarIdx = entryBarIdx + d * 75; // 75 5-min bars per trading day
      if (targetBarIdx >= candles.length) break;

      // Decrement DTE (1 day passes)
      dteRemaining = params.dteEntry - d;
      if (dteRemaining < params.dteMin) {
        // Force close at dteMin
        const exitSpot = candles[targetBarIdx].close;
        const exitShort = bsGreeks({ spot: exitSpot, strike: shortStrike, dteDays: Math.max(0, dteRemaining), iv, isCall });
        const exitLong = bsGreeks({ spot: exitSpot, strike: longStrike, dteDays: Math.max(0, dteRemaining), iv, isCall });
        exitCost = exitShort.price - exitLong.price;
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      // Check current spread value vs targets
      const currentSpot = candles[targetBarIdx].close;
      const shortNow = bsGreeks({ spot: currentSpot, strike: shortStrike, dteDays: dteRemaining, iv, isCall });
      const longNow = bsGreeks({ spot: currentSpot, strike: longStrike, dteDays: dteRemaining, iv, isCall });
      const currentCost = shortNow.price - longNow.price;

      // TP: spread cost <= 50% of credit (i.e., we captured 50% profit)
      if (currentCost <= entryCredit * (1 - params.targetProfitPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }

      // SL: spread cost >= 2x credit (loss = credit * 2 - credit = credit)
      if (currentCost >= entryCredit * (1 + params.stopLossMultiplier)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'STOP';
        break;
      }
    }

    if (exitBar < 0) {
      // Held to expiry - calculate intrinsic value
      const exitSpot = candles[Math.min(entryBarIdx + params.dteEntry * 75, candles.length - 1)].close;
      let intrinsicShort = 0, intrinsicLong = 0;
      if (isCall) {
        intrinsicShort = Math.max(0, exitSpot - shortStrike);
        intrinsicLong = Math.max(0, exitSpot - longStrike);
      } else {
        intrinsicShort = Math.max(0, shortStrike - exitSpot);
        intrinsicLong = Math.max(0, longStrike - exitSpot);
      }
      exitCost = intrinsicShort - intrinsicLong;
      exitBar = Math.min(entryBarIdx + params.dteEntry * 75, candles.length - 1);
      exitReason = 'EXPIRY';
    }

    const grossPnl = (entryCredit - exitCost) * params.lotSize;
    const costs = params.costPerTrade * 2; // entry + exit (we pay per leg but simplified)
    const pnl = grossPnl - costs;

    trades.push({
      entryTime: candles[entryBarIdx].time,
      exitTime: candles[exitBar].time,
      entryCredit,
      exitCost,
      pnl,
      exitReason,
      spotAtEntry: entrySpot,
      spotAtExit: candles[exitBar].close,
      spreadType: actualSpreadType,
      shortStrike,
      longStrike,
      dteEntry: params.dteEntry,
      dteExit: dteRemaining,
    });

    totalPnL += pnl;
    lastTradeDay = day;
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
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(52) : 0; // 52 weeks per year

  return {
    bot: 'credit-spread',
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

function findStrikeForDelta(spot: number, targetDelta: number, dte: number, iv: number, isCall: boolean, interval: number): number {
  // Binary search for strike with target delta
  let lo = spot * 0.5, hi = spot * 1.5;
  for (let iter = 0; iter < 30; iter++) {
    const mid = (lo + hi) / 2;
    const g = bsGreeks({ spot, strike: mid, dteDays: dte, iv, isCall });
    const d = Math.abs(g.delta);
    const target = Math.abs(targetDelta);
    if (d > target) {
      // Need to move strike further OTM
      if (isCall) lo = mid;
      else hi = mid;
    } else {
      if (isCall) hi = mid;
      else lo = mid;
    }
  }
  return Math.round(((lo + hi) / 2) / interval) * interval;
}