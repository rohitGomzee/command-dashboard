// 7 SMC/ICT Strategy Backtests
// All strategies use 1:2 R:R minimum, 50% TP, 30% SL, time stop
// Designed for BTCUSD 1h primary, NIFTY/BANKNIFTY 5m secondary

import { Candle } from './data-source';
import {
  detectSwings,
  getMarketStructure,
  detectFVG,
  detectLiquidityLevels,
  buildVolumeProfile,
  detectOrderBlocks,
  isEngulfing,
  isPinBar,
  isInsideBar,
  SwingPoint,
  FVG,
  LiquidityLevel,
} from './smc-primitives';

export interface SMCTrade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  side: 'LONG' | 'SHORT';
  pnl: number;
  exitReason: 'TP' | 'SL' | 'TIME_STOP' | 'EOD' | 'REVERSAL' | 'STRUCTURE_BREAK';
  signalType: string;
  entrySpot: number;
  exitSpot: number;
}

export interface SMCResult {
  strategy: string;
  params: any;
  trades: SMCTrade[];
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

// ============================================================================
// 1. FIBONACCI RETRACEMENT
// ============================================================================

export interface FibParams {
  swingStrength: number;        // bars for swing detection
  minSwingPct: number;          // minimum swing size (0.03 = 3%)
  fibLevel: number;             // 0.5, 0.618, 0.786
  requireRejection: boolean;    // require pin bar / engulfing at Fib level
  riskRewardRatio: number;      // 2.0 = 1:2 R:R
  stopBufferPct: number;        // 0.01 = 1% beyond Fib level
  maxHoldBars: number;          // time stop
  costPerTrade: number;
}

export const DEFAULT_FIB_PARAMS: FibParams = {
  swingStrength: 10,
  minSwingPct: 0.03,
  fibLevel: 0.618,
  requireRejection: true,
  riskRewardRatio: 2.0,
  stopBufferPct: 0.01,
  maxHoldBars: 48,
  costPerTrade: 20,
};

export function runFibonacciBacktest(candles: Candle[], params: FibParams = DEFAULT_FIB_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  const swings = detectSwings(candles, params.swingStrength);
  
  for (let i = params.swingStrength * 2; i < candles.length - params.maxHoldBars; i++) {
    // Find recent swing high and low
    const recentSwings = swings.filter(s => s.index < i && s.index > i - 50);
    if (recentSwings.length < 2) continue;
    
    const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
    const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
    if (!lastHigh || !lastLow) continue;
    
    // Determine swing direction
    const swingSize = Math.abs(lastHigh.price - lastLow.price) / lastLow.price;
    if (swingSize < params.minSwingPct) continue;
    
    const isUptrend = lastHigh.index > lastLow.index;
    const fibPrice = isUptrend
      ? lastHigh.price - (lastHigh.price - lastLow.price) * params.fibLevel
      : lastLow.price + (lastHigh.price - lastLow.price) * params.fibLevel;
    
    const currentCandle = candles[i];
    
    // Check if price is at Fib level
    const atFib = Math.abs(currentCandle.low - fibPrice) / fibPrice < 0.005 ||
                  Math.abs(currentCandle.high - fibPrice) / fibPrice < 0.005 ||
                  (currentCandle.low <= fibPrice && currentCandle.high >= fibPrice);
    
    if (!atFib) continue;
    
    // Check for rejection pattern if required
    if (params.requireRejection) {
      const rejection = isPinBar(currentCandle) || isEngulfing(currentCandle, candles[i - 1]);
      if (!rejection) continue;
      // Direction must match rejection
      if (isUptrend && rejection !== 'BULLISH') continue;
      if (!isUptrend && rejection !== 'BEARISH') continue;
    }
    
    // ENTRY
    const side: 'LONG' | 'SHORT' = isUptrend ? 'LONG' : 'SHORT';
    const entryPrice = currentCandle.close;
    const stopDistance = swingSize * params.stopBufferPct * 2; // 2x swing size %
    const stopLoss = side === 'LONG' ? entryPrice - stopDistance * entryPrice : entryPrice + stopDistance * entryPrice;
    const takeProfit = side === 'LONG'
      ? entryPrice + (entryPrice - stopLoss) * params.riskRewardRatio
      : entryPrice - (stopLoss - entryPrice) * params.riskRewardRatio;
    
    // EXIT: walk forward
    let exitPrice = entryPrice;
    let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
    
    for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
      const c = candles[j];
      if (side === 'LONG') {
        if (c.high >= takeProfit) {
          exitPrice = takeProfit;
          exitReason = 'TP';
          break;
        }
        if (c.low <= stopLoss) {
          exitPrice = stopLoss;
          exitReason = 'SL';
          break;
        }
      } else {
        if (c.low <= takeProfit) {
          exitPrice = takeProfit;
          exitReason = 'TP';
          break;
        }
        if (c.high >= stopLoss) {
          exitPrice = stopLoss;
          exitReason = 'SL';
          break;
        }
      }
    }
    
    if (exitReason === 'TIME_STOP') {
      exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
    }
    
    const pnlPct = side === 'LONG' ? (exitPrice - entryPrice) / entryPrice : (entryPrice - exitPrice) / entryPrice;
    const pnl = pnlPct * 10000 - params.costPerTrade; // assume 1 BTC notional for BTC, scale later
    trades.push({
      entryTime: currentCandle.time,
      exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
      entryPrice,
      exitPrice,
      side,
      pnl,
      exitReason,
      signalType: `Fib ${params.fibLevel} ${side}`,
      entrySpot: entryPrice,
      exitSpot: exitPrice,
    });
    
    i += params.maxHoldBars; // skip ahead to avoid overlapping trades
  }
  
  return buildResult('fibonacci-retracement', params, trades);
}

// ============================================================================
// 2. SMC STRUCTURE (BOS & CHoCH)
// ============================================================================

export interface SMCStructureParams {
  swingStrength: number;
  bosRiskReward: number;
  chochRiskReward: number;
  requireVolumeConfirm: boolean;
  maxHoldBars: number;
  costPerTrade: number;
  bosOnly: boolean;          // skip CHoCH (more selective, higher WR)
  sessionHours: number[];    // UTC hours to trade (empty = all hours); e.g. [13,14,15,16,17] = NY session
  lookbackSwings: number;    // how far back to look for swing reference
}

export const DEFAULT_SMC_STRUCTURE_PARAMS: SMCStructureParams = {
  swingStrength: 5,
  bosRiskReward: 2.0,
  chochRiskReward: 3.0,
  requireVolumeConfirm: false, // Yahoo has no volume for indices
  maxHoldBars: 24,
  costPerTrade: 20,
  bosOnly: true,             // BOS only by default (higher WR)
  sessionHours: [],          // empty = trade all hours
  lookbackSwings: 30,        // look at last 30 bars for swing reference
};

export function runSMCStructureBacktest(candles: Candle[], params: SMCStructureParams = DEFAULT_SMC_STRUCTURE_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  const swings = detectSwings(candles, params.swingStrength);

  for (let i = params.swingStrength * 2; i < candles.length - params.maxHoldBars; i++) {
    const currentCandle = candles[i];

    // Session filter (UTC hours)
    if (params.sessionHours.length > 0) {
      const hour = new Date(currentCandle.time * 1000).getUTCHours();
      if (!params.sessionHours.includes(hour)) continue;
    }

    const structure = getMarketStructure(swings.filter(s => s.index <= i));
    if (structure === 'RANGE') continue;

    const recentSwings = swings.filter(s => s.index < i && s.index > i - params.lookbackSwings);
    if (recentSwings.length < 2) continue;

    const prevCandle = candles[i - 1];
    const isBOS = true; // current function only implements BOS path
    if (params.bosOnly && !isBOS) continue;
    
    // BOS Long: in UP structure, break above recent swing high
    if (structure === 'UP') {
      const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
      if (lastHigh && currentCandle.close > lastHigh.price && prevCandle.close <= lastHigh.price) {
        // BOS long signal
        const entryPrice = currentCandle.close;
        const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
        if (!lastLow) continue;
        const stopLoss = lastLow.price;
        const takeProfit = entryPrice + (entryPrice - stopLoss) * params.bosRiskReward;
        
        let exitPrice = entryPrice;
        let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
        for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
          if (candles[j].high >= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
          if (candles[j].low <= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
        }
        if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
        
        const pnlPct = (exitPrice - entryPrice) / entryPrice;
        trades.push({
          entryTime: currentCandle.time,
          exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
          entryPrice, exitPrice, side: 'LONG',
          pnl: pnlPct * 10000 - params.costPerTrade,
          exitReason, signalType: 'BOS LONG', entrySpot: entryPrice, exitSpot: exitPrice,
        });
        i += params.maxHoldBars;
        continue;
      }
    }
    
    // BOS Short: in DOWN structure, break below recent swing low
    if (structure === 'DOWN') {
      const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
      if (lastLow && currentCandle.close < lastLow.price && prevCandle.close >= lastLow.price) {
        const entryPrice = currentCandle.close;
        const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
        if (!lastHigh) continue;
        const stopLoss = lastHigh.price;
        const takeProfit = entryPrice - (stopLoss - entryPrice) * params.bosRiskReward;
        
        let exitPrice = entryPrice;
        let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
        for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
          if (candles[j].low <= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
          if (candles[j].high >= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
        }
        if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
        
        const pnlPct = (entryPrice - exitPrice) / entryPrice;
        trades.push({
          entryTime: currentCandle.time,
          exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
          entryPrice, exitPrice, side: 'SHORT',
          pnl: pnlPct * 10000 - params.costPerTrade,
          exitReason, signalType: 'BOS SHORT', entrySpot: entryPrice, exitSpot: exitPrice,
        });
        i += params.maxHoldBars;
        continue;
      }
    }
  }
  
  return buildResult('smc-structure', params, trades);
}

// ============================================================================
// 3. LIQUIDITY SWEEP
// ============================================================================

export interface LiquiditySweepParams {
  swingStrength: number;
  equalTolerance: number;     // 0.003 = 0.3%
  sweepWickPct: number;       // 0.005 = wick must extend 0.5% beyond level
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_LIQUIDITY_PARAMS: LiquiditySweepParams = {
  swingStrength: 5,
  equalTolerance: 0.003,
  sweepWickPct: 0.002,
  riskRewardRatio: 2.5,
  maxHoldBars: 24,
  costPerTrade: 20,
};

export function runLiquiditySweepBacktest(candles: Candle[], params: LiquiditySweepParams = DEFAULT_LIQUIDITY_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  const swings = detectSwings(candles, params.swingStrength);
  const levels = detectLiquidityLevels(swings, params.equalTolerance);
  
  for (let i = params.swingStrength * 2; i < candles.length - params.maxHoldBars; i++) {
    const c = candles[i];
    const activeLevels = levels.filter(l => l.indices.every(idx => idx < i));
    
    for (const level of activeLevels) {
      if (level.type === 'HIGH') {
        // Sweep above equal highs, then close back below
        if (c.high > level.price * (1 + params.sweepWickPct) && c.close < level.price) {
          const entryPrice = c.close;
          const stopLoss = c.high * 1.001; // beyond sweep wick
          const stopDistance = stopLoss - entryPrice;
          const takeProfit = entryPrice - stopDistance * params.riskRewardRatio;
          
          let exitPrice = entryPrice;
          let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
          for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
            if (candles[j].low <= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
            if (candles[j].high >= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
          }
          if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
          
          const pnlPct = (entryPrice - exitPrice) / entryPrice;
          trades.push({
            entryTime: c.time,
            exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
            entryPrice, exitPrice, side: 'SHORT',
            pnl: pnlPct * 10000 - params.costPerTrade,
            exitReason, signalType: 'Liquidity Sweep HIGH', entrySpot: entryPrice, exitSpot: exitPrice,
          });
          i += params.maxHoldBars;
          break;
        }
      } else {
        // Sweep below equal lows, then close back above
        if (c.low < level.price * (1 - params.sweepWickPct) && c.close > level.price) {
          const entryPrice = c.close;
          const stopLoss = c.low * 0.999;
          const stopDistance = entryPrice - stopLoss;
          const takeProfit = entryPrice + stopDistance * params.riskRewardRatio;
          
          let exitPrice = entryPrice;
          let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
          for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
            if (candles[j].high >= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
            if (candles[j].low <= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
          }
          if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
          
          const pnlPct = (exitPrice - entryPrice) / entryPrice;
          trades.push({
            entryTime: c.time,
            exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
            entryPrice, exitPrice, side: 'LONG',
            pnl: pnlPct * 10000 - params.costPerTrade,
            exitReason, signalType: 'Liquidity Sweep LOW', entrySpot: entryPrice, exitSpot: exitPrice,
          });
          i += params.maxHoldBars;
          break;
        }
      }
    }
  }
  
  return buildResult('liquidity-sweep', params, trades);
}

// ============================================================================
// 4. VOLUME PROFILE
// ============================================================================

export interface VolumeProfileParams {
  lookbackBars: number;       // bars to build profile
  minDistanceFromPOC: number; // 0.015 = 1.5% away from POC to trigger
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_VOLUME_PROFILE_PARAMS: VolumeProfileParams = {
  lookbackBars: 100,
  minDistanceFromPOC: 0.015,
  riskRewardRatio: 2.0,
  maxHoldBars: 24,
  costPerTrade: 20,
};

export function runVolumeProfileBacktest(candles: Candle[], params: VolumeProfileParams = DEFAULT_VOLUME_PROFILE_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  
  for (let i = params.lookbackBars; i < candles.length - params.maxHoldBars; i += 12) { // rebuild profile every 12 bars
    const lookbackCandles = candles.slice(i - params.lookbackBars, i);
    const profile = buildVolumeProfile(lookbackCandles, 50);
    if (profile.poc === 0) continue;
    
    const currentCandle = candles[i];
    const distanceFromPOC = Math.abs(currentCandle.close - profile.poc) / profile.poc;
    
    if (distanceFromPOC < params.minDistanceFromPOC) continue;
    
    // Fade toward POC
    const side: 'LONG' | 'SHORT' = currentCandle.close > profile.poc ? 'SHORT' : 'LONG';
    const entryPrice = currentCandle.close;
    const stopDistance = distanceFromPOC * entryPrice * 0.5; // stop at 50% of distance
    const stopLoss = side === 'LONG' ? entryPrice - stopDistance : entryPrice + stopDistance;
    const takeProfit = profile.poc; // target POC
    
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
    trades.push({
      entryTime: currentCandle.time,
      exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
      entryPrice, exitPrice, side,
      pnl: pnlPct * 10000 - params.costPerTrade,
      exitReason, signalType: `POC Magnet ${side}`, entrySpot: entryPrice, exitSpot: exitPrice,
    });
    i += params.maxHoldBars;
  }
  
  return buildResult('volume-profile', params, trades);
}

// ============================================================================
// 5. FAIR VALUE GAP (FVG)
// ============================================================================

export interface FVGParams {
  minGapPct: number;
  fillTargetPct: number;      // 0.5 = enter at 50% of gap
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_FVG_PARAMS: FVGParams = {
  minGapPct: 0.002,
  fillTargetPct: 0.5,
  riskRewardRatio: 2.0,
  maxHoldBars: 24,
  costPerTrade: 20,
};

export function runFVGBacktest(candles: Candle[], params: FVGParams = DEFAULT_FVG_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  const fvgs = detectFVG(candles, params.minGapPct);
  
  for (const fvg of fvgs) {
    if (fvg.filled) continue;
    const targetPrice = fvg.bottom + (fvg.top - fvg.bottom) * params.fillTargetPct;
    
    // Wait for price to return to FVG
    for (let i = fvg.index + 2; i < Math.min(fvg.index + params.maxHoldBars, candles.length); i++) {
      const c = candles[i];
      const touchedTarget = (c.low <= targetPrice && c.high >= targetPrice);
      
      if (touchedTarget) {
        const side: 'LONG' | 'SHORT' = fvg.type === 'BULLISH' ? 'LONG' : 'SHORT';
        const entryPrice = c.close;
        const stopLoss = fvg.type === 'BULLISH' ? fvg.bottom - (fvg.top - fvg.bottom) * 0.1 : fvg.top + (fvg.top - fvg.bottom) * 0.1;
        const stopDistance = Math.abs(entryPrice - stopLoss);
        const takeProfit = side === 'LONG' ? entryPrice + stopDistance * params.riskRewardRatio : entryPrice - stopDistance * params.riskRewardRatio;
        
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
        trades.push({
          entryTime: c.time,
          exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
          entryPrice, exitPrice, side,
          pnl: pnlPct * 10000 - params.costPerTrade,
          exitReason, signalType: `FVG ${fvg.type}`, entrySpot: entryPrice, exitSpot: exitPrice,
        });
        fvg.filled = true;
        break;
      }
    }
  }
  
  return buildResult('fair-value-gap', params, trades);
}

// ============================================================================
// 6. ICT KILL ZONE
// ============================================================================

export interface ICTParams {
  // Kill zone hours in UTC
  // London: 8-11, NY: 13-17, London Close: 15-17
  killZoneHours: number[];    // [13, 14, 15, 16] for NY
  rangeMinutes: number;       // 30 = first 30 min of kill zone
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_ICT_PARAMS: ICTParams = {
  killZoneHours: [13, 14, 15, 16], // NY session
  rangeMinutes: 30,
  riskRewardRatio: 2.0,
  maxHoldBars: 12,
  costPerTrade: 20,
};

function getHourUTC(epochSec: number): number {
  return new Date(epochSec * 1000).getUTCHours();
}

function isInKillZone(epochSec: number, killZoneHours: number[]): boolean {
  const hour = getHourUTC(epochSec);
  return killZoneHours.includes(hour);
}

export function runICTBacktest(candles: Candle[], params: ICTParams = DEFAULT_ICT_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  
  // For BTC 1h, each candle IS one hour - so kill zone is simply "is this candle in kill zone hours"
  // For NIFTY 5m, we need to detect the START of a kill zone
  
  let inKillZone = false;
  let rangeHigh = 0;
  let rangeLow = Infinity;
  let rangeStartIdx = -1;
  
  for (let i = 1; i < candles.length - params.maxHoldBars; i++) {
    const c = candles[i];
    const inKZ = isInKillZone(c.time, params.killZoneHours);
    
    if (inKZ && !inKillZone) {
      // Kill zone just started
      inKillZone = true;
      rangeHigh = c.high;
      rangeLow = c.low;
      rangeStartIdx = i;
    } else if (inKZ) {
      // Extend range
      rangeHigh = Math.max(rangeHigh, c.high);
      rangeLow = Math.min(rangeLow, c.low);
    } else if (!inKZ && inKillZone) {
      // Kill zone ended
      inKillZone = false;
      
      if (rangeStartIdx < 0 || i - rangeStartIdx < 1) continue;
      
      // Check for breakout
      const currentCandle = candles[i];
      if (currentCandle.close > rangeHigh) {
        // Long breakout
        const entryPrice = currentCandle.close;
        const stopLoss = rangeLow;
        const takeProfit = entryPrice + (entryPrice - stopLoss) * params.riskRewardRatio;
        
        let exitPrice = entryPrice;
        let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
        for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
          if (candles[j].high >= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
          if (candles[j].low <= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
        }
        if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
        
        const pnlPct = (exitPrice - entryPrice) / entryPrice;
        trades.push({
          entryTime: currentCandle.time,
          exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
          entryPrice, exitPrice, side: 'LONG',
          pnl: pnlPct * 10000 - params.costPerTrade,
          exitReason, signalType: 'ICT KZ Breakout LONG', entrySpot: entryPrice, exitSpot: exitPrice,
        });
        i += params.maxHoldBars;
      } else if (currentCandle.close < rangeLow) {
        // Short breakout
        const entryPrice = currentCandle.close;
        const stopLoss = rangeHigh;
        const takeProfit = entryPrice - (stopLoss - entryPrice) * params.riskRewardRatio;
        
        let exitPrice = entryPrice;
        let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
        for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
          if (candles[j].low <= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
          if (candles[j].high >= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
        }
        if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
        
        const pnlPct = (entryPrice - exitPrice) / entryPrice;
        trades.push({
          entryTime: currentCandle.time,
          exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
          entryPrice, exitPrice, side: 'SHORT',
          pnl: pnlPct * 10000 - params.costPerTrade,
          exitReason, signalType: 'ICT KZ Breakout SHORT', entrySpot: entryPrice, exitSpot: exitPrice,
        });
        i += params.maxHoldBars;
      }
    }
  }
  
  return buildResult('ict-killzone', params, trades);
}

// ============================================================================
// 7. PRICE ACTION
// ============================================================================

export interface PriceActionParams {
  pattern: 'ENGULFING' | 'PIN_BAR' | 'INSIDE_BAR' | 'ALL';
  requireSRLevel: boolean;
  lookbackSR: number;         // bars to find S/R
  riskRewardRatio: number;
  maxHoldBars: number;
  costPerTrade: number;
}

export const DEFAULT_PRICE_ACTION_PARAMS: PriceActionParams = {
  pattern: 'ALL',
  requireSRLevel: true,
  lookbackSR: 50,
  riskRewardRatio: 2.0,
  maxHoldBars: 12,
  costPerTrade: 20,
};

export function runPriceActionBacktest(candles: Candle[], params: PriceActionParams = DEFAULT_PRICE_ACTION_PARAMS): SMCResult {
  const trades: SMCTrade[] = [];
  const swings = detectSwings(candles, 5);
  
  for (let i = params.lookbackSR; i < candles.length - params.maxHoldBars; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    
    // Detect pattern
    let signal: 'LONG' | 'SHORT' | null = null;
    
    if (params.pattern === 'ENGULFING' || params.pattern === 'ALL') {
      const engulfing = isEngulfing(c, prev);
      if (engulfing === 'BULLISH') signal = 'LONG';
      if (engulfing === 'BEARISH') signal = 'SHORT';
    }
    
    if (!signal && (params.pattern === 'PIN_BAR' || params.pattern === 'ALL')) {
      const pin = isPinBar(c);
      if (pin === 'BULLISH') signal = 'LONG';
      if (pin === 'BEARISH') signal = 'SHORT';
    }
    
    if (!signal || (params.pattern !== 'ALL' && params.pattern !== 'INSIDE_BAR')) {
      // Check inside bar breakout
      if (params.pattern === 'INSIDE_BAR' || params.pattern === 'ALL') {
        if (isInsideBar(c, prev)) {
          // Wait for breakout
          if (candles[i + 1] && candles[i + 1].close > c.high) signal = 'LONG';
          else if (candles[i + 1] && candles[i + 1].close < c.low) signal = 'SHORT';
        }
      }
    }
    
    if (!signal) continue;
    
    // Check S/R level if required
    if (params.requireSRLevel) {
      const recentSwings = swings.filter(s => s.index < i && s.index > i - params.lookbackSR);
      const highs = recentSwings.filter(s => s.type === 'HIGH').map(s => s.price);
      const lows = recentSwings.filter(s => s.type === 'LOW').map(s => s.price);
      
      if (signal === 'LONG' && lows.length > 0) {
        const nearestSupport = Math.max(...lows.filter(l => l < c.close));
        const distToSupport = (c.close - nearestSupport) / c.close;
        if (distToSupport > 0.01) continue; // too far from support
      }
      if (signal === 'SHORT' && highs.length > 0) {
        const nearestResistance = Math.min(...highs.filter(h => h > c.close));
        const distToResistance = (nearestResistance - c.close) / c.close;
        if (distToResistance > 0.01) continue;
      }
    }
    
    // ENTRY
    const entryPrice = c.close;
    const stopDistance = c.high - c.low; // use candle range as stop distance
    const stopLoss = signal === 'LONG' ? entryPrice - stopDistance * 1.5 : entryPrice + stopDistance * 1.5;
    const takeProfit = signal === 'LONG'
      ? entryPrice + (entryPrice - stopLoss) * params.riskRewardRatio
      : entryPrice - (stopLoss - entryPrice) * params.riskRewardRatio;
    
    let exitPrice = entryPrice;
    let exitReason: SMCTrade['exitReason'] = 'TIME_STOP';
    for (let j = i + 1; j < Math.min(i + params.maxHoldBars, candles.length); j++) {
      if (signal === 'LONG') {
        if (candles[j].high >= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
        if (candles[j].low <= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
      } else {
        if (candles[j].low <= takeProfit) { exitPrice = takeProfit; exitReason = 'TP'; break; }
        if (candles[j].high >= stopLoss) { exitPrice = stopLoss; exitReason = 'SL'; break; }
      }
    }
    if (exitReason === 'TIME_STOP') exitPrice = candles[Math.min(i + params.maxHoldBars, candles.length - 1)].close;
    
    const pnlPct = signal === 'LONG' ? (exitPrice - entryPrice) / entryPrice : (entryPrice - exitPrice) / entryPrice;
    trades.push({
      entryTime: c.time,
      exitTime: candles[Math.min(i + params.maxHoldBars, candles.length - 1)].time,
      entryPrice, exitPrice, side: signal,
      pnl: pnlPct * 10000 - params.costPerTrade,
      exitReason, signalType: `PA ${params.pattern} ${signal}`, entrySpot: entryPrice, exitSpot: exitPrice,
    });
    i += params.maxHoldBars;
  }
  
  return buildResult('price-action', params, trades);
}

// ============================================================================
// SHARED RESULT BUILDER
// ============================================================================

export function buildResult(strategy: string, params: any, trades: SMCTrade[]): SMCResult {
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl < 0);
  const totalPnL = trades.reduce((s, t) => s + t.pnl, 0);
  const winRate = trades.length ? wins.length / trades.length : 0;
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  
  let peak = 0, maxDD = 0, equity = 0;
  const equityCurve: number[] = [];
  for (const t of trades) {
    equity += t.pnl;
    equityCurve.push(equity);
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDD) maxDD = dd;
  }
  
  const rets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    rets.push((equityCurve[i] - equityCurve[i - 1]) / Math.max(Math.abs(equityCurve[i - 1]), 1));
  }
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR = rets.length ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / rets.length) : 0;
  const sharpe = stdR > 0 ? (meanR / stdR) * Math.sqrt(252) : 0;
  
  return {
    strategy,
    params,
    trades,
    metrics: {
      totalPnL,
      winRate,
      numTrades: trades.length,
      profitFactor,
      maxDrawdown: maxDD,
      sharpe,
      finalEquity: 10000 + totalPnL,
    },
  };
}

