// Ratio Spread Backtest
// Sell 1 option at target delta, buy 2 (or more) further OTM options for "protection".
// Net credit. Win if underlying doesn't move much. Tail risk if it moves a lot in one direction.
// Aggressive - higher reward but undefined risk on the unprotected side.

import { Candle } from './data-source';
import { bsGreeks, realizedVolFromCloses, estimateIV } from './black-scholes';

export interface RatioSpreadParams {
  dteEntry: number;
  dteMin: number;
  targetProfitPct: number;
  stopLossMultiplier: number;
  deltaTarget: number;
  protectionWidth: number;
  protectionRatio: number;        // 2 = 1:2 ratio (sell 1, buy 2)
  ivMultiplier: number;
  minCreditPct: number;
  costPerTrade: number;
  lotSize: number;
  side: 'CALL' | 'PUT';
}

export const DEFAULT_RATIO_PARAMS: RatioSpreadParams = {
  dteEntry: 7,
  dteMin: 1,
  targetProfitPct: 0.50,
  stopLossMultiplier: 2.0,
  deltaTarget: 0.30,
  protectionWidth: 100,
  protectionRatio: 2,
  ivMultiplier: 1.2,
  minCreditPct: 0.005,
  costPerTrade: 20,
  lotSize: 30,
  side: 'CALL',
};

export interface RatioTrade {
  entryTime: number;
  exitTime: number;
  netCredit: number;
  exitCost: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'DTE_MIN' | 'EXPIRY';
  spotAtEntry: number;
  spotAtExit: number;
  shortStrike: number;
  longStrike: number;
  side: 'CALL' | 'PUT';
}

export interface RatioResult {
  bot: string;
  params: any;
  trades: RatioTrade[];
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

export function runRatioSpreadBacktest(
  candles: Candle[],
  params: RatioSpreadParams = DEFAULT_RATIO_PARAMS,
  strikeInterval: number = 100
): RatioResult {
  const trades: RatioTrade[] = [];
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

    const isCall = params.side === 'CALL';
    const deltaSign = isCall ? params.deltaTarget : -params.deltaTarget;
    const shortStrike = findStrikeForDelta(entrySpot, deltaSign, params.dteEntry, iv, isCall, strikeInterval);
    const longStrike = isCall ? shortStrike + params.protectionWidth : shortStrike - params.protectionWidth;

    const shortG = bsGreeks({ spot: entrySpot, strike: shortStrike, dteDays: params.dteEntry, iv, isCall });
    const longG = bsGreeks({ spot: entrySpot, strike: longStrike, dteDays: params.dteEntry, iv, isCall });
    const netCredit = shortG.price - (longG.price * params.protectionRatio);
    if (netCredit < entrySpot * params.minCreditPct) continue;

    let dteRemaining = params.dteEntry;
    let exitBar = -1;
    let exitReason: RatioTrade['exitReason'] = 'EXPIRY';
    let exitCost = 0;

    for (let d = 1; d <= params.dteEntry; d++) {
      const targetBarIdx = entryBarIdx + d * 75;
      if (targetBarIdx >= candles.length) break;
      dteRemaining = params.dteEntry - d;

      if (dteRemaining < params.dteMin) {
        const exitSpot = candles[targetBarIdx].close;
        const eShort = bsGreeks({ spot: exitSpot, strike: shortStrike, dteDays: 0, iv, isCall });
        const eLong = bsGreeks({ spot: exitSpot, strike: longStrike, dteDays: 0, iv, isCall });
        exitCost = eShort.price - (eLong.price * params.protectionRatio);
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      const currentSpot = candles[targetBarIdx].close;
      const cShort = bsGreeks({ spot: currentSpot, strike: shortStrike, dteDays: dteRemaining, iv, isCall });
      const cLong = bsGreeks({ spot: currentSpot, strike: longStrike, dteDays: dteRemaining, iv, isCall });
      const currentCost = cShort.price - (cLong.price * params.protectionRatio);

      if (currentCost <= netCredit * (1 - params.targetProfitPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }
      if (currentCost >= netCredit * (1 + params.stopLossMultiplier)) {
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
      let shortIntrinsic = 0;
      if (isCall) shortIntrinsic = Math.max(0, exitSpot - shortStrike);
      else shortIntrinsic = Math.max(0, shortStrike - exitSpot);
      let longIntrinsic = 0;
      if (isCall) longIntrinsic = Math.max(0, exitSpot - longStrike);
      else longIntrinsic = Math.max(0, longStrike - exitSpot);
      exitCost = shortIntrinsic - (longIntrinsic * params.protectionRatio);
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
      shortStrike,
      longStrike,
      side: params.side,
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
    bot: 'ratio-spread',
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