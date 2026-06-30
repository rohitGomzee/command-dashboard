// Short Strangle Backtest
// Sell OTM put + OTM call, NO protection. Win if underlying stays in range.
// Higher risk than iron condor (unlimited loss), but higher win rate because no early exit on protection cost.

import { Candle } from './data-source';
import { bsGreeks, realizedVolFromCloses, estimateIV } from './black-scholes';

export interface ShortStrangleParams {
  dteEntry: number;
  dteMin: number;
  targetProfitPct: number;
  stopLossPct: number;        // stop as % of credit (e.g. 2.0 = 2x credit loss)
  putDelta: number;
  callDelta: number;
  ivMultiplier: number;
  minCreditPct: number;       // require credit >= X% of spot
  costPerTrade: number;
  lotSize: number;
}

export const DEFAULT_SHORT_STRANGLE_PARAMS: ShortStrangleParams = {
  dteEntry: 7,
  dteMin: 1,
  targetProfitPct: 0.50,
  stopLossPct: 2.0,
  putDelta: 0.15,
  callDelta: 0.15,
  ivMultiplier: 1.2,
  minCreditPct: 0.005,
  costPerTrade: 20,
  lotSize: 30,
};

export interface ShortStrangleTrade {
  entryTime: number;
  exitTime: number;
  netCredit: number;
  exitCost: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'DTE_MIN' | 'EXPIRY';
  spotAtEntry: number;
  spotAtExit: number;
  putStrike: number;
  callStrike: number;
  dteEntry: number;
  dteExit: number;
}

export interface ShortStrangleResult {
  bot: string;
  params: any;
  trades: ShortStrangleTrade[];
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

export function runShortStrangleBacktest(
  candles: Candle[],
  params: ShortStrangleParams = DEFAULT_SHORT_STRANGLE_PARAMS,
  strikeInterval: number = 100
): ShortStrangleResult {
  const trades: ShortStrangleTrade[] = [];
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
    if (![2, 3, 4].includes(dayOfWeek)) continue;
    if (lastTradeDayIndex >= 0 && indices[0] - lastTradeDayIndex < 3 * 75) continue;

    const entryBarIdx = indices[2];
    if (!entryBarIdx) continue;
    const entrySpot = candles[entryBarIdx].close;

    const recentCloses = closes.slice(Math.max(0, entryBarIdx - 20 * 75), entryBarIdx + 1);
    const rv = realizedVolFromCloses(recentCloses, 20);
    const iv = estimateIV(rv, params.ivMultiplier);

    const putStrike = findStrikeForDelta(entrySpot, -params.putDelta, params.dteEntry, iv, false, strikeInterval);
    const callStrike = findStrikeForDelta(entrySpot, params.callDelta, params.dteEntry, iv, true, strikeInterval);

    const putG = bsGreeks({ spot: entrySpot, strike: putStrike, dteDays: params.dteEntry, iv, isCall: false });
    const callG = bsGreeks({ spot: entrySpot, strike: callStrike, dteDays: params.dteEntry, iv, isCall: true });
    const netCredit = putG.price + callG.price;

    const minCredit = entrySpot * params.minCreditPct;
    if (netCredit < minCredit) continue;

    let dteRemaining = params.dteEntry;
    let exitBar = -1;
    let exitReason: ShortStrangleTrade['exitReason'] = 'EXPIRY';
    let exitCost = 0;

    for (let d = 1; d <= params.dteEntry; d++) {
      const targetBarIdx = entryBarIdx + d * 75;
      if (targetBarIdx >= candles.length) break;
      dteRemaining = params.dteEntry - d;

      if (dteRemaining < params.dteMin) {
        const exitSpot = candles[targetBarIdx].close;
        const ePut = bsGreeks({ spot: exitSpot, strike: putStrike, dteDays: 0, iv, isCall: false });
        const eCall = bsGreeks({ spot: exitSpot, strike: callStrike, dteDays: 0, iv, isCall: true });
        exitCost = ePut.price + eCall.price;
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      const currentSpot = candles[targetBarIdx].close;
      const cPut = bsGreeks({ spot: currentSpot, strike: putStrike, dteDays: dteRemaining, iv, isCall: false });
      const cCall = bsGreeks({ spot: currentSpot, strike: callStrike, dteDays: dteRemaining, iv, isCall: true });
      const currentCost = cPut.price + cCall.price;

      // TP: cost <= 50% of credit
      if (currentCost <= netCredit * (1 - params.targetProfitPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }

      // SL: cost >= 2x credit (naked strangle has high max loss so use multiplier)
      if (currentCost >= netCredit * (1 + params.stopLossPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'STOP';
        break;
      }
    }

    if (exitBar < 0) {
      const exitBarIdx = Math.min(entryBarIdx + params.dteEntry * 75, candles.length - 1);
      const exitSpot = candles[exitBarIdx].close;
      // Intrinsic at expiry
      const putIntrinsic = Math.max(0, putStrike - exitSpot);
      const callIntrinsic = Math.max(0, exitSpot - callStrike);
      exitCost = putIntrinsic + callIntrinsic;
      exitBar = exitBarIdx;
      exitReason = 'EXPIRY';
    }

    const grossPnl = (netCredit - exitCost) * params.lotSize;
    const costs = params.costPerTrade * 2;
    const pnl = grossPnl - costs;

    trades.push({
      entryTime: candles[entryBarIdx].time,
      exitTime: candles[exitBar].time,
      netCredit,
      exitCost,
      pnl,
      exitReason,
      spotAtEntry: entrySpot,
      spotAtExit: candles[exitBar].close,
      putStrike,
      callStrike,
      dteEntry: params.dteEntry,
      dteExit: dteRemaining,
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
    bot: 'short-strangle',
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