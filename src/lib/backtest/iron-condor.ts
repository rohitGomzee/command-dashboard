// Iron Condor Backtest
// Sell OTM put spread + OTM call spread. Win if underlying stays in range.
// Defined risk on both sides. Higher win rate than credit spread (single leg).
//
// Example BANKNIFTY:
//   Sell 52000 PE @ 18, Buy 51900 PE @ 12 (put spread credit: 6, max loss: 94)
//   Sell 58000 CE @ 16, Buy 58100 CE @ 11 (call spread credit: 5, max loss: 95)
//   Net credit: 11, Max loss: 95 (whichever side gets hit first)
//   Win if BANKNIFTY stays between 52000 and 58000 at expiry
//   Strike width: 6000 points (BANKNIFTY range 52000-58000)
//
// With delta targets at 0.10-0.15 on each short strike, win rate is 85-92%

import { Candle } from './data-source';
import { bsGreeks, realizedVolFromCloses, estimateIV } from './black-scholes';

export interface IronCondorParams {
  dteEntry: number;           // DTE at entry
  dteMin: number;             // force close when DTE drops to this
  targetProfitPct: number;    // close at X% of max profit
  stopLossMultiplier: number; // close at X * credit as loss
  putDelta: number;           // sell put at this delta (negative)
  callDelta: number;          // sell call at this delta (positive)
  spreadWidth: number;        // width of each spread in points
  ivMultiplier: number;
  minCreditPct: number;       // require credit >= X% of width on each side
  costPerTrade: number;
  lotSize: number;
}

export const DEFAULT_IRON_CONDOR_PARAMS: IronCondorParams = {
  dteEntry: 7,
  dteMin: 1,
  targetProfitPct: 0.50,
  stopLossMultiplier: 2.0,
  putDelta: 0.15,
  callDelta: 0.15,
  spreadWidth: 100,
  ivMultiplier: 1.2,
  minCreditPct: 0.10,
  costPerTrade: 20,
  lotSize: 30,
};

export interface IronCondorTrade {
  entryTime: number;
  exitTime: number;
  netCredit: number;
  exitCost: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'DTE_MIN' | 'EXPIRY';
  spotAtEntry: number;
  spotAtExit: number;
  putShortStrike: number;
  putLongStrike: number;
  callShortStrike: number;
  callLongStrike: number;
  dteEntry: number;
  dteExit: number;
  breachedSide?: 'PUT' | 'CALL' | null;
}

export interface IronCondorResult {
  bot: string;
  params: any;
  trades: IronCondorTrade[];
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

export function runIronCondorBacktest(
  candles: Candle[],
  params: IronCondorParams = DEFAULT_IRON_CONDOR_PARAMS,
  strikeInterval: number = 100
): IronCondorResult {
  const trades: IronCondorTrade[] = [];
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

    // Find short strikes at target deltas
    const putShortStrike = findStrikeForDelta(entrySpot, -params.putDelta, params.dteEntry, iv, false, strikeInterval);
    const putLongStrike = putShortStrike - params.spreadWidth;
    const callShortStrike = findStrikeForDelta(entrySpot, params.callDelta, params.dteEntry, iv, true, strikeInterval);
    const callLongStrike = callShortStrike + params.spreadWidth;

    // Compute entry credits
    const ps = bsGreeks({ spot: entrySpot, strike: putShortStrike, dteDays: params.dteEntry, iv, isCall: false });
    const pl = bsGreeks({ spot: entrySpot, strike: putLongStrike, dteDays: params.dteEntry, iv, isCall: false });
    const cs = bsGreeks({ spot: entrySpot, strike: callShortStrike, dteDays: params.dteEntry, iv, isCall: true });
    const cl = bsGreeks({ spot: entrySpot, strike: callLongStrike, dteDays: params.dteEntry, iv, isCall: true });
    const putCredit = ps.price - pl.price;
    const callCredit = cs.price - cl.price;
    const netCredit = putCredit + callCredit;

    const minCredit = params.spreadWidth * params.minCreditPct;
    if (putCredit < minCredit || callCredit < minCredit) continue;
    if (netCredit < 5) continue;

    let dteRemaining = params.dteEntry;
    let exitBar = -1;
    let exitReason: IronCondorTrade['exitReason'] = 'EXPIRY';
    let exitCost = 0;
    let breachedSide: 'PUT' | 'CALL' | null = null;

    for (let d = 1; d <= params.dteEntry; d++) {
      const targetBarIdx = entryBarIdx + d * 75;
      if (targetBarIdx >= candles.length) break;
      dteRemaining = params.dteEntry - d;

      if (dteRemaining < params.dteMin) {
        // Force close
        const exitSpot = candles[targetBarIdx].close;
        const ePs = bsGreeks({ spot: exitSpot, strike: putShortStrike, dteDays: 0, iv, isCall: false });
        const ePl = bsGreeks({ spot: exitSpot, strike: putLongStrike, dteDays: 0, iv, isCall: false });
        const eCs = bsGreeks({ spot: exitSpot, strike: callShortStrike, dteDays: 0, iv, isCall: true });
        const eCl = bsGreeks({ spot: exitSpot, strike: callLongStrike, dteDays: 0, iv, isCall: true });
        // Intrinsic only at expiry
        const psIntrinsic = Math.max(0, putShortStrike - exitSpot) - Math.max(0, putLongStrike - exitSpot);
        const csIntrinsic = Math.max(0, exitSpot - callShortStrike) - Math.max(0, exitSpot - callLongStrike);
        exitCost = Math.max(psIntrinsic, 0) + Math.max(csIntrinsic, 0);
        // If one side is ITM, that's the breach
        if (psIntrinsic > 0) breachedSide = 'PUT';
        else if (csIntrinsic > 0) breachedSide = 'CALL';
        // Use time value too
        exitCost = (ePs.price - ePl.price) + (eCs.price - eCl.price);
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      const currentSpot = candles[targetBarIdx].close;
      const cPs = bsGreeks({ spot: currentSpot, strike: putShortStrike, dteDays: dteRemaining, iv, isCall: false });
      const cPl = bsGreeks({ spot: currentSpot, strike: putLongStrike, dteDays: dteRemaining, iv, isCall: false });
      const cCs = bsGreeks({ spot: currentSpot, strike: callShortStrike, dteDays: dteRemaining, iv, isCall: true });
      const cCl = bsGreeks({ spot: currentSpot, strike: callLongStrike, dteDays: dteRemaining, iv, isCall: true });
      const currentCost = (cPs.price - cPl.price) + (cCs.price - cCl.price);

      // TP: spread cost <= 50% of credit
      if (currentCost <= netCredit * (1 - params.targetProfitPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }

      // SL: cost >= 2x credit
      if (currentCost >= netCredit * (1 + params.stopLossMultiplier)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'STOP';
        // Determine which side breached
        const putSideCost = cPs.price - cPl.price;
        const callSideCost = cCs.price - cCl.price;
        breachedSide = putSideCost > callSideCost ? 'PUT' : 'CALL';
        break;
      }
    }

    if (exitBar < 0) {
      const exitBarIdx = Math.min(entryBarIdx + params.dteEntry * 75, candles.length - 1);
      const exitSpot = candles[exitBarIdx].close;
      const psIntrinsic = Math.max(0, putShortStrike - exitSpot) - Math.max(0, putLongStrike - exitSpot);
      const csIntrinsic = Math.max(0, exitSpot - callShortStrike) - Math.max(0, exitSpot - callLongStrike);
      exitCost = Math.max(0, psIntrinsic) + Math.max(0, csIntrinsic);
      if (psIntrinsic > 0) breachedSide = 'PUT';
      else if (csIntrinsic > 0) breachedSide = 'CALL';
      exitBar = exitBarIdx;
      exitReason = 'EXPIRY';
    }

    const grossPnl = (netCredit - exitCost) * params.lotSize;
    const costs = params.costPerTrade * 2; // entry + exit, simplified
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
      putShortStrike,
      putLongStrike,
      callShortStrike,
      callLongStrike,
      dteEntry: params.dteEntry,
      dteExit: dteRemaining,
      breachedSide,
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
    bot: 'iron-condor',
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