// Iron Butterfly Backtest
// Sell ATM straddle + buy protective wings (call spread + put spread).
// Higher win rate than straddle, but profit is CAPPED at the spread width minus credit.
// Best for very low-volatility days (VIX < 12, no major events).

import { Candle } from './data-source';
import { bsGreeks, realizedVolFromCloses, estimateIV } from './black-scholes';

export interface IronButterflyParams {
  dteEntry: number;
  dteMin: number;
  targetProfitPct: number;
  stopLossMultiplier: number;
  wingWidth: number;         // distance from ATM for protective wings
  ivMultiplier: number;
  minCreditPct: number;       // require straddle credit >= X% of spot
  costPerTrade: number;
  lotSize: number;
}

export const DEFAULT_IRON_BUTTERFLY_PARAMS: IronButterflyParams = {
  dteEntry: 5,
  dteMin: 1,
  targetProfitPct: 0.50,
  stopLossMultiplier: 2.0,
  wingWidth: 200,             // 200 points from ATM for BANKNIFTY
  ivMultiplier: 1.2,
  minCreditPct: 0.005,
  costPerTrade: 20,
  lotSize: 30,
};

export interface IronButterflyTrade {
  entryTime: number;
  exitTime: number;
  netCredit: number;
  exitCost: number;
  pnl: number;
  exitReason: 'TARGET' | 'STOP' | 'DTE_MIN' | 'EXPIRY';
  spotAtEntry: number;
  spotAtExit: number;
  centerStrike: number;
  dteEntry: number;
  dteExit: number;
}

export interface IronButterflyResult {
  bot: string;
  params: any;
  trades: IronButterflyTrade[];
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

export function runIronButterflyBacktest(
  candles: Candle[],
  params: IronButterflyParams = DEFAULT_IRON_BUTTERFLY_PARAMS,
  strikeInterval: number = 100
): IronButterflyResult {
  const trades: IronButterflyTrade[] = [];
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
    if (![2, 3].includes(dayOfWeek)) continue; // Tue/Wed only for butterflies
    if (lastTradeDayIndex >= 0 && indices[0] - lastTradeDayIndex < 3 * 75) continue;

    const entryBarIdx = indices[2];
    if (!entryBarIdx) continue;
    const entrySpot = candles[entryBarIdx].close;

    const recentCloses = closes.slice(Math.max(0, entryBarIdx - 20 * 75), entryBarIdx + 1);
    const rv = realizedVolFromCloses(recentCloses, 20);
    const iv = estimateIV(rv, params.ivMultiplier);

    // ATM strike (center)
    const centerStrike = Math.round(entrySpot / strikeInterval) * strikeInterval;
    const callShortStrike = centerStrike;
    const putShortStrike = centerStrike;
    const callLongStrike = centerStrike + params.wingWidth;
    const putLongStrike = centerStrike - params.wingWidth;

    // Compute credits
    const callShort = bsGreeks({ spot: entrySpot, strike: callShortStrike, dteDays: params.dteEntry, iv, isCall: true });
    const putShort = bsGreeks({ spot: entrySpot, strike: putShortStrike, dteDays: params.dteEntry, iv, isCall: false });
    const callLong = bsGreeks({ spot: entrySpot, strike: callLongStrike, dteDays: params.dteEntry, iv, isCall: true });
    const putLong = bsGreeks({ spot: entrySpot, strike: putLongStrike, dteDays: params.dteEntry, iv, isCall: false });
    const straddleCredit = callShort.price + putShort.price;
    const wingCost = callLong.price + putLong.price;
    const netCredit = straddleCredit - wingCost;

    const minCredit = entrySpot * params.minCreditPct;
    if (netCredit < minCredit) continue;

    let dteRemaining = params.dteEntry;
    let exitBar = -1;
    let exitReason: IronButterflyTrade['exitReason'] = 'EXPIRY';
    let exitCost = 0;

    for (let d = 1; d <= params.dteEntry; d++) {
      const targetBarIdx = entryBarIdx + d * 75;
      if (targetBarIdx >= candles.length) break;
      dteRemaining = params.dteEntry - d;

      if (dteRemaining < params.dteMin) {
        const exitSpot = candles[targetBarIdx].close;
        // Intrinsic at expiry
        const callIntrinsic = Math.max(0, exitSpot - callShortStrike) - Math.max(0, exitSpot - callLongStrike);
        const putIntrinsic = Math.max(0, putShortStrike - exitSpot) - Math.max(0, putLongStrike - exitSpot);
        // Max loss is wing width minus net credit (capped)
        const intrinsicCost = Math.max(0, callIntrinsic) + Math.max(0, putIntrinsic);
        exitCost = intrinsicCost;
        exitBar = targetBarIdx;
        exitReason = 'DTE_MIN';
        break;
      }

      const currentSpot = candles[targetBarIdx].close;
      const cCallShort = bsGreeks({ spot: currentSpot, strike: callShortStrike, dteDays: dteRemaining, iv, isCall: true });
      const cPutShort = bsGreeks({ spot: currentSpot, strike: putShortStrike, dteDays: dteRemaining, iv, isCall: false });
      const cCallLong = bsGreeks({ spot: currentSpot, strike: callLongStrike, dteDays: dteRemaining, iv, isCall: true });
      const cPutLong = bsGreeks({ spot: currentSpot, strike: putLongStrike, dteDays: dteRemaining, iv, isCall: false });
      const currentCost = (cCallShort.price + cPutShort.price) - (cCallLong.price + cPutLong.price);

      // TP
      if (currentCost <= netCredit * (1 - params.targetProfitPct)) {
        exitCost = currentCost;
        exitBar = targetBarIdx;
        exitReason = 'TARGET';
        break;
      }
      // SL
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
      const callIntrinsic = Math.max(0, exitSpot - callShortStrike) - Math.max(0, exitSpot - callLongStrike);
      const putIntrinsic = Math.max(0, putShortStrike - exitSpot) - Math.max(0, putLongStrike - exitSpot);
      exitCost = Math.max(0, callIntrinsic) + Math.max(0, putIntrinsic);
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
      centerStrike,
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
    bot: 'iron-butterfly',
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