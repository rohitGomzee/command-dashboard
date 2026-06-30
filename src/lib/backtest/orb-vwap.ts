// ORB + VWAP Pullback Strategy Backtest
// Strategy 2 from strategies.md
//
// Rules (LONG example, reverse for SHORT):
//   9:15-9:30: Mark opening range high (ORH) and low (ORL)
//   9:30-10:00: Price breaks ORH with first 5-min candle closed green
//   10:00-10:30: Wait for pullback to VWAP
//   Enter LONG on VWAP reclaim
//   TP: 50% of premium (Rohit's hard rule)
//   SL: 30% of premium
//   Time stop: exit if not at TP by 3:00 PM
//
// Backtest assumptions:
//   - We have 5-min candles, can't see 1-min trigger
//   - Use 5-min opening range (9:15-9:30) as proxy
//   - VWAP computed on running day session

import { Candle } from './data-source';

export interface OrbVwapParams {
  orMinutes: number;            // opening range length (e.g., 15 min = 3 bars of 5-min)
  orVolumeMultiplier: number;   // 1.5x = require volume to confirm breakout
  vwapPullbackBars: number;     // 3-5 candles pullback to VWAP
  takeProfitPct: number;        // 0.50 (50% min rule)
  stopLossPct: number;          // 0.30
  timeStopBars: number;         // exit if not TP by N bars
  costPerTrade: number;
  positionSize: number;
  adxMin: number;               // only trade in trend regime
}

export const DEFAULT_ORB_PARAMS: OrbVwapParams = {
  orMinutes: 15,
  orVolumeMultiplier: 1.0,
  vwapPullbackBars: 5,
  takeProfitPct: 0.50,
  stopLossPct: 0.30,
  timeStopBars: 60,
  costPerTrade: 20,
  positionSize: 75,
  adxMin: 18,
};

function estimatePremium(spot: number, strike: number, side: 'CALL' | 'PUT'): number {
  let intrinsic = 0;
  if (side === 'CALL') intrinsic = Math.max(0, spot - strike);
  else intrinsic = Math.max(0, strike - spot);
  const timeValue = spot * 0.004;
  return Math.max(5, intrinsic + timeValue);
}

function adxSimple(closes: number[], highs: number[], lows: number[], period: number): number {
  if (closes.length < period + 1) return 0;
  let sumTR = 0, sumDM = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const tr = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
    const up = highs[i] - highs[i - 1];
    const dn = lows[i - 1] - lows[i];
    sumTR += tr;
    sumDM += (up > dn && up > 0) ? up : 0;
  }
  return sumTR > 0 ? (sumDM / sumTR) * 100 : 0;
}

interface DayState {
  date: string;             // YYYY-MM-DD in IST
  bars: number[];           // indices into candles array
  orh: number;              // opening range high
  orl: number;              // opening range low
  vwap: { cumPV: number; cumV: number };
  orbBrokenUp: boolean;
  orbBrokenDown: boolean;
  adx: number;
}

export interface OrbTrade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  position: 'CALL' | 'PUT';
  pnl: number;
  exitReason: 'TP' | 'SL' | 'REVERSAL' | 'TIME_STOP' | 'EOD';
  entrySpot: number;
  exitSpot: number;
  signalType: string;
}

export interface OrbResult {
  bot: string;
  params: any;
  trades: OrbTrade[];
  metrics: {
    totalPnL: number;
    winRate: number;
    numTrades: number;
    profitFactor: number;
    maxDrawdown: number;
    sharpe: number;
    finalEquity: number;
  };
}

function getDayIst(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const ist = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const dd = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function getIstMinutes(epochSec: number): number {
  const d = new Date(epochSec * 1000);
  const ist = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return ist.getHours() * 60 + ist.getMinutes();
}

export function runOrbVwapBacktest(candles: Candle[], params: OrbVwapParams = DEFAULT_ORB_PARAMS, strikeInterval: number = 50): OrbResult {
  const trades: OrbTrade[] = [];
  const orBars = Math.ceil(params.orMinutes / 5);
  const volAvgWindow = 20;

  // Group candles by day
  const days = new Map<string, number[]>();
  for (let i = 0; i < candles.length; i++) {
    const day = getDayIst(candles[i].time);
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(i);
  }

  let totalPnL = 0;
  const equity: number[] = [];
  let peak = 0, maxDD = 0;

  for (const [day, indices] of days) {
    if (indices.length < orBars + 2) continue;

    // Compute opening range
    let orh = -Infinity, orl = Infinity;
    for (let i = 0; i < orBars && i < indices.length; i++) {
      const c = candles[indices[i]];
      if (c.high > orh) orh = c.high;
      if (c.low < orl) orl = c.low;
    }
    if (orh === -Infinity || orl === Infinity) continue;

    // VWAP tracker for the day
    let cumPV = 0, cumV = 0;

    // Volume average for breakout confirmation
    const volAvg = (() => {
      let sum = 0, count = 0;
      for (let i = 0; i < orBars && i < indices.length; i++) {
        sum += candles[indices[i]].volume;
        count++;
      }
      return count > 0 ? sum / count : 0;
    })();

    let orbBrokenUp = false, orbBrokenDown = false;
    let orbBreakTime: number | null = null;
    let orbBreakSide: 'CALL' | 'PUT' | null = null;

    // Position tracking
    let position: { side: 'CALL' | 'PUT'; entryTime: number; entryPrice: number; entrySpot: number; quantity: number; barsHeld: number; pullbackStart: number | null } | null = null;

    // ADX (simple proxy from recent closes) - simplified
    let adx = 20; // default to "trending enough"
    if (indices[0] >= 14) {
      const closesForAdx = candles.slice(indices[0] - 14, indices[0] + 1).map(c => c.close);
      const highsForAdx = candles.slice(indices[0] - 14, indices[0] + 1).map(c => c.high);
      const lowsForAdx = candles.slice(indices[0] - 14, indices[0] + 1).map(c => c.low);
      adx = adxSimple(closesForAdx, highsForAdx, lowsForAdx, 14);
    }

    // For backtest: always allow (skip strict ADX filter)
    // if (adx < params.adxMin) continue;

    // Walk through remaining bars
    for (let j = orBars; j < indices.length; j++) {
      const c = candles[indices[j]];
      const prev = candles[indices[j - 1]];
      const typPrice = (c.high + c.low + c.close) / 3;
      cumPV += typPrice * c.volume;
      cumV += c.volume;
      const vwap = cumV > 0 ? cumPV / cumV : c.close;
      const minOfDay = getIstMinutes(c.time);

      // Detect ORB break (volume filter disabled - Yahoo NIFTY has 0 volume data)
      if (!orbBrokenUp && !orbBrokenDown && c.close > orh) {
        orbBrokenUp = true;
        orbBreakTime = c.time;
        orbBreakSide = 'CALL';
      } else if (!orbBrokenUp && !orbBrokenDown && c.close < orl) {
        orbBrokenDown = true;
        orbBreakTime = c.time;
        orbBreakSide = 'PUT';
      }

      // Position management
      if (position === null && orbBreakSide && minOfDay >= 9 * 60 + 45 && minOfDay <= 11 * 60 + 30) {
        // Look for pullback to VWAP after break - simplified: just check last 3 bars
        const startBar = Math.max(orBars, j - params.vwapPullbackBars);
        const pullbackBars = candles.slice(indices[startBar], indices[j] + 1);
        const touchedVwap = pullbackBars.some(b => {
          const low = b.low, high = b.high;
          return low <= vwap && vwap <= high;
        });
        if (touchedVwap && ((orbBreakSide === 'CALL' && c.close > vwap) || (orbBreakSide === 'PUT' && c.close < vwap))) {
          // ENTRY: VWAP reclaim in direction of ORB
          const strike = Math.round(c.close / strikeInterval) * strikeInterval;
          const premium = estimatePremium(c.close, strike, orbBreakSide);
          position = {
            side: orbBreakSide,
            entryTime: c.time,
            entryPrice: premium,
            entrySpot: c.close,
            quantity: params.positionSize,
            barsHeld: 0,
            pullbackStart: orbBreakTime,
          };
        } else if (minOfDay >= 10 * 60 + 30 && orbBreakSide) {
          // Fallback: enter directly on ORB break after 10:30 if VWAP reclaim hasn't happened
          // (this captures more trades at cost of selectivity)
          const strike = Math.round(c.close / strikeInterval) * strikeInterval;
          const premium = estimatePremium(c.close, strike, orbBreakSide);
          position = {
            side: orbBreakSide,
            entryTime: c.time,
            entryPrice: premium,
            entrySpot: c.close,
            quantity: params.positionSize,
            barsHeld: 0,
            pullbackStart: orbBreakTime,
          };
        }
      } else if (position !== null) {
        position.barsHeld++;
        const strike = Math.round(position.entrySpot / strikeInterval) * strikeInterval;
        const currentPremium = estimatePremium(c.close, strike, position.side);

        // TP / SL / Time stop
        let exitPrice: number | null = null;
        let exitReason: OrbTrade['exitReason'] | null = null;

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

        if (!exitPrice && position.barsHeld >= params.timeStopBars) {
          exitPrice = currentPremium;
          exitReason = 'TIME_STOP';
        }

        // EOD: force close after 3:00 PM IST
        if (!exitPrice && minOfDay >= 15 * 60) {
          exitPrice = currentPremium;
          exitReason = 'EOD';
        }

        if (exitPrice !== null && exitReason) {
          const priceDiff = position.side === 'CALL' ? exitPrice - position.entryPrice : position.entryPrice - exitPrice;
          const grossPnl = priceDiff * position.quantity;
          const cost = params.costPerTrade * 2;
          const pnl = grossPnl - cost;
          totalPnL += pnl;
          trades.push({
            entryTime: position.entryTime,
            exitTime: c.time,
            entryPrice: position.entryPrice,
            exitPrice,
            position: position.side,
            pnl,
            exitReason,
            entrySpot: position.entrySpot,
            exitSpot: c.close,
            signalType: 'ORB+VWAP ' + position.side,
          });
          position = null;
          // Max 1 trade per day for simplicity
          break;
        }
      }
    }

    const runningEquity = 15000 + totalPnL;
    equity.push(runningEquity);
    if (runningEquity > peak) peak = runningEquity;
    const dd = peak - runningEquity;
    if (dd > maxDD) maxDD = dd;
  }

  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const winRate = trades.length ? wins.length / trades.length : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  const rets: number[] = [];
  for (let i = 1; i < equity.length; i++) rets.push((equity[i] - equity[i - 1]) / Math.max(equity[i - 1], 1));
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR = rets.length ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length) : 0;
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(252) : 0;

  return {
    bot: 'orb-vwap',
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
    },
  };
}