// Multi-confluence signal: combine BOS + FVG + Fib + Volume Profile
// Entry requires 2+ signals to agree at the same time + same direction
// Goal: higher WR than any single signal, even if fewer trades

import { Candle } from './data-source';
import {
  detectSwings,
  getMarketStructure,
  detectFVG,
  buildVolumeProfile,
} from './smc-primitives';
import { SMCTrade, buildResult } from './smc-strategies';

export interface ConfluenceParams {
  swingStrength: number;
  fibSwingStrength: number;
  fibMinSwingPct: number;
  fibLevel: number;
  minSignals: number;        // min number of signals that must agree (2 = BOS+FVG, 3 = BOS+FVG+Fib, etc.)
  requireVolumeConfirm: boolean; // require price at HVN
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_CONFLUENCE_PARAMS: ConfluenceParams = {
  swingStrength: 5,
  fibSwingStrength: 10,
  fibMinSwingPct: 0.03,
  fibLevel: 0.618,
  minSignals: 2,
  requireVolumeConfirm: false,
  riskRewardRatio: 2.0,
  maxHoldBars: 24,
  costPerTrade: 20,
};

interface FibLevel {
  price: number;
  direction: 'UP' | 'DOWN';
  index: number;
}

function computeFibLevels(candles: Candle[], i: number, swings: any[], params: ConfluenceParams): FibLevel[] {
  const levels: FibLevel[] = [];
  const recentSwings = swings.filter(s => s.index < i && s.index > i - 100);
  if (recentSwings.length < 2) return levels;
  
  // Find last swing high and low
  const highs = recentSwings.filter(s => s.type === 'HIGH');
  const lows = recentSwings.filter(s => s.type === 'LOW');
  if (highs.length === 0 || lows.length === 0) return levels;
  
  const lastHigh = highs[highs.length - 1];
  const lastLow = lows[lows.length - 1];
  const swingSize = Math.abs(lastHigh.price - lastLow.price) / lastLow.price;
  if (swingSize < params.fibMinSwingPct) return levels;
  
  // Compute Fib levels for uptrend (low -> high) and downtrend (high -> low)
  const isUptrend = lastHigh.index > lastLow.index;
  if (isUptrend) {
    const fib618 = lastHigh.price - (lastHigh.price - lastLow.price) * params.fibLevel;
    levels.push({ price: fib618, direction: 'UP', index: lastHigh.index });
  } else {
    const fib618 = lastLow.price + (lastHigh.price - lastLow.price) * params.fibLevel;
    levels.push({ price: fib618, direction: 'DOWN', index: lastLow.index });
  }
  return levels;
}

function isNearPrice(price1: number, price2: number, tolerancePct: number = 0.005): boolean {
  return Math.abs(price1 - price2) / price2 <= tolerancePct;
}

export function runConfluenceBacktest(candles: Candle[], params: ConfluenceParams = DEFAULT_CONFLUENCE_PARAMS): any {
  const trades: SMCTrade[] = [];
  const swings = detectSwings(candles, params.swingStrength);
  const fvgs = detectFVG(candles, 0.002);
  
  for (let i = params.swingStrength * 4; i < candles.length - params.maxHoldBars; i++) {
    const currentCandle = candles[i];
    const prevCandle = candles[i - 1];
    const structure = getMarketStructure(swings.filter(s => s.index <= i));
    
    // === SIGNAL 1: BOS ===
    let bosSignal: 'LONG' | 'SHORT' | null = null;
    if (structure === 'UP') {
      const recentHigh = swings.filter(s => s.type === 'HIGH' && s.index < i && s.index > i - 30).pop();
      if (recentHigh && currentCandle.close > recentHigh.price && prevCandle.close <= recentHigh.price) {
        bosSignal = 'LONG';
      }
    } else if (structure === 'DOWN') {
      const recentLow = swings.filter(s => s.type === 'LOW' && s.index < i && s.index > i - 30).pop();
      if (recentLow && currentCandle.close < recentLow.price && prevCandle.close >= recentLow.price) {
        bosSignal = 'SHORT';
      }
    }
    
    // === SIGNAL 2: FVG FILL ===
    let fvgSignal: 'LONG' | 'SHORT' | null = null;
    for (const fvg of fvgs) {
      if (fvg.filled || fvg.index >= i) continue;
      const targetPrice = fvg.bottom + (fvg.top - fvg.bottom) * 0.5;
      // Check if price has just touched the FVG
      if (currentCandle.low <= targetPrice && currentCandle.high >= targetPrice) {
        if (fvg.type === 'BULLISH' && currentCandle.close > targetPrice) fvgSignal = 'LONG';
        if (fvg.type === 'BEARISH' && currentCandle.close < targetPrice) fvgSignal = 'SHORT';
        fvg.filled = true;
        break;
      }
    }
    
    // === SIGNAL 3: FIB LEVEL TOUCH ===
    let fibSignal: 'LONG' | 'SHORT' | null = null;
    const fibLevels = computeFibLevels(candles, i, swings, params);
    for (const fib of fibLevels) {
      if (isNearPrice(currentCandle.low, fib.price, 0.01) || isNearPrice(currentCandle.high, fib.price, 0.01) ||
          (currentCandle.low <= fib.price && currentCandle.high >= fib.price)) {
        // Touched Fib level - check rejection
        if (fib.direction === 'UP' && currentCandle.close > currentCandle.open) fibSignal = 'LONG';
        if (fib.direction === 'DOWN' && currentCandle.close < currentCandle.open) fibSignal = 'SHORT';
        break;
      }
    }
    
    // === CONFLUENCE: count agreeing signals ===
    const signals = [bosSignal, fvgSignal, fibSignal].filter(s => s !== null);
    const longCount = signals.filter(s => s === 'LONG').length;
    const shortCount = signals.filter(s => s === 'SHORT').length;
    
    if (longCount === 0 && shortCount === 0) continue;
    
    let side: 'LONG' | 'SHORT' | null = null;
    if (longCount >= params.minSignals && longCount > shortCount) side = 'LONG';
    else if (shortCount >= params.minSignals && shortCount > longCount) side = 'SHORT';
    if (!side) continue;
    
    // === VOLUME FILTER (optional) ===
    if (params.requireVolumeConfirm) {
      const lookback = candles.slice(Math.max(0, i - 100), i);
      const profile = buildVolumeProfile(lookback, 50);
      const distFromPOC = Math.abs(currentCandle.close - profile.poc) / profile.poc;
      if (distFromPOC > 0.02) continue; // too far from POC, skip
    }
    
    // === ENTRY ===
    const entryPrice = currentCandle.close;
    const recentSwings = swings.filter(s => s.index < i && s.index > i - 30);
    let stopLoss: number;
    if (side === 'LONG') {
      const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
      stopLoss = lastLow ? lastLow.price : entryPrice * 0.98;
    } else {
      const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
      stopLoss = lastHigh ? lastHigh.price : entryPrice * 1.02;
    }
    const stopDistance = Math.abs(entryPrice - stopLoss);
    const takeProfit = side === 'LONG'
      ? entryPrice + stopDistance * params.riskRewardRatio
      : entryPrice - stopDistance * params.riskRewardRatio;
    
    let exitPrice = entryPrice;
    let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
    for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
      if (side === 'LONG') {
        if (candles[j].high >= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
        if (candles[j].low <= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
      } else {
        if (candles[j].low <= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
        if (candles[j].high >= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
      }
    }
    if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
    
    const pnlPct = side === 'LONG' ? (exitPrice - entryPrice) / entryPrice : (entryPrice - exitPrice) / entryPrice;
    const signalTypes = [bosSignal ? 'BOS' : null, fvgSignal ? 'FVG' : null, fibSignal ? 'Fib' : null].filter(Boolean).join('+');
    trades.push({
      entryTime: currentCandle.time,
      exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
      entryPrice, exitPrice, side,
      pnl: pnlPct * 10000 - params.costPerTrade,
      exitReason, signalType: `Confluence(${signalTypes}) ${side}`, entrySpot: entryPrice, exitSpot: exitPrice,
    });
    i += params.maxHoldBars;
  }
  
  return buildResult('multi-confluence', params, trades);
}
