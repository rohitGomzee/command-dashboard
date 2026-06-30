// SMC Primitives - shared utilities for all 7 SMC/ICT strategies
// Reusable functions: swing detection, order blocks, FVG, liquidity levels, volume profile
import { Candle } from './data-source';

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'HIGH' | 'LOW';
}

export interface FVG {
  index: number;
  time: number;
  type: 'BULLISH' | 'BEARISH';
  top: number;
  bottom: number;
  mid: number;
  filled: boolean;
}

export interface OrderBlock {
  index: number;
  time: number;
  type: 'BULLISH' | 'BEARISH';
  top: number;
  bottom: number;
  mitigated: boolean;
}

export interface LiquidityLevel {
  price: number;
  type: 'HIGH' | 'LOW';
  indices: number[];
  strength: number; // number of touches
}

export interface VolumeProfile {
  poc: number; // Point of Control
  vah: number; // Value Area High
  val: number; // Value Area Low
  hvn: number[]; // High Volume Nodes
  lvn: number[]; // Low Volume Nodes
}

/**
 * Detect swing highs and lows using fractal method
 * Swing high: high[i] > high[i-strength] and high[i] > high[i+strength] for all strength bars
 * Swing low: low[i] < low[i-strength] and low[i] < low[i+strength] for all strength bars
 */
export function detectSwings(candles: Candle[], strength: number = 5): SwingPoint[] {
  const swings: SwingPoint[] = [];
  for (let i = strength; i < candles.length - strength; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= strength; j++) {
      if (candles[i].high <= candles[i - j].high || candles[i].high <= candles[i + j].high) {
        isHigh = false;
      }
      if (candles[i].low >= candles[i - j].low || candles[i].low >= candles[i + j].low) {
        isLow = false;
      }
    }
    if (isHigh) {
      swings.push({ index: i, time: candles[i].time, price: candles[i].high, type: 'HIGH' });
    }
    if (isLow) {
      swings.push({ index: i, time: candles[i].time, price: candles[i].low, type: 'LOW' });
    }
  }
  return swings;
}

/**
 * Determine market structure from swing points
 * Returns: 'UP' (HH + HL), 'DOWN' (LH + LL), or 'RANGE'
 */
export function getMarketStructure(swings: SwingPoint[]): 'UP' | 'DOWN' | 'RANGE' {
  if (swings.length < 4) return 'RANGE';
  const recent = swings.slice(-6); // last 6 swings
  const highs = recent.filter(s => s.type === 'HIGH');
  const lows = recent.filter(s => s.type === 'LOW');
  if (highs.length < 2 || lows.length < 2) return 'RANGE';
  
  const higherHighs = highs[highs.length - 1].price > highs[highs.length - 2].price;
  const higherLows = lows[lows.length - 1].price > lows[lows.length - 2].price;
  const lowerHighs = highs[highs.length - 1].price < highs[highs.length - 2].price;
  const lowerLows = lows[lows.length - 1].price < lows[lows.length - 2].price;
  
  if (higherHighs && higherLows) return 'UP';
  if (lowerHighs && lowerLows) return 'DOWN';
  return 'RANGE';
}

/**
 * Detect Fair Value Gaps (3-candle pattern)
 * Bullish FVG: candles[i-1].high < candles[i+1].low (gap between them)
 * Bearish FVG: candles[i-1].low > candles[i+1].high
 */
export function detectFVG(candles: Candle[], minGapPct: number = 0.001): FVG[] {
  const fvgs: FVG[] = [];
  for (let i = 1; i < candles.length - 1; i++) {
    const prev = candles[i - 1];
    const curr = candles[i];
    const next = candles[i + 1];
    
    // Bullish FVG: gap up
    if (prev.high < next.low) {
      const gap = next.low - prev.high;
      const gapPct = gap / curr.close;
      if (gapPct >= minGapPct) {
        fvgs.push({
          index: i,
          time: curr.time,
          type: 'BULLISH',
          top: next.low,
          bottom: prev.high,
          mid: (next.low + prev.high) / 2,
          filled: false,
        });
      }
    }
    
    // Bearish FVG: gap down
    if (prev.low > next.high) {
      const gap = prev.low - next.high;
      const gapPct = gap / curr.close;
      if (gapPct >= minGapPct) {
        fvgs.push({
          index: i,
          time: curr.time,
          type: 'BEARISH',
          top: prev.low,
          bottom: next.high,
          mid: (prev.low + next.high) / 2,
          filled: false,
        });
      }
    }
  }
  return fvgs;
}

/**
 * Detect liquidity levels (equal highs/lows)
 * Equal highs: 2+ swing highs within tolerance% of each other
 */
export function detectLiquidityLevels(swings: SwingPoint[], tolerance: number = 0.003): LiquidityLevel[] {
  const levels: LiquidityLevel[] = [];
  const highs = swings.filter(s => s.type === 'HIGH');
  const lows = swings.filter(s => s.type === 'LOW');
  
  // Find equal highs
  for (let i = 0; i < highs.length; i++) {
    const cluster: number[] = [highs[i].index];
    for (let j = i + 1; j < highs.length; j++) {
      const diff = Math.abs(highs[j].price - highs[i].price) / highs[i].price;
      if (diff <= tolerance) {
        cluster.push(highs[j].index);
      }
    }
    if (cluster.length >= 2) {
      const avgPrice = cluster.reduce((sum, idx) => sum + candles_high_at(swings, idx), 0) / cluster.length;
      levels.push({
        price: avgPrice,
        type: 'HIGH',
        indices: cluster,
        strength: cluster.length,
      });
    }
  }
  
  // Find equal lows
  for (let i = 0; i < lows.length; i++) {
    const cluster: number[] = [lows[i].index];
    for (let j = i + 1; j < lows.length; j++) {
      const diff = Math.abs(lows[j].price - lows[i].price) / lows[i].price;
      if (diff <= tolerance) {
        cluster.push(lows[j].index);
      }
    }
    if (cluster.length >= 2) {
      const avgPrice = cluster.reduce((sum, idx) => sum + candles_low_at(swings, idx), 0) / cluster.length;
      levels.push({
        price: avgPrice,
        type: 'LOW',
        indices: cluster,
        strength: cluster.length,
      });
    }
  }
  
  return levels;
}

function candles_high_at(swings: SwingPoint[], idx: number): number {
  const swing = swings.find(s => s.index === idx);
  return swing ? swing.price : 0;
}

function candles_low_at(swings: SwingPoint[], idx: number): number {
  const swing = swings.find(s => s.index === idx);
  return swing ? swing.price : 0;
}

/**
 * Build volume profile for a range of candles
 * Returns POC, VAH, VAL, HVN, LVN
 */
export function buildVolumeProfile(candles: Candle[], numBins: number = 50): VolumeProfile {
  if (candles.length === 0) {
    return { poc: 0, vah: 0, val: 0, hvn: [], lvn: [] };
  }
  
  const prices = candles.flatMap(c => [c.high, c.low]);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const binSize = (maxPrice - minPrice) / numBins;
  
  const bins: number[] = new Array(numBins).fill(0);
  
  for (const candle of candles) {
    // Distribute volume across the candle's range
    const startBin = Math.floor((candle.low - minPrice) / binSize);
    const endBin = Math.floor((candle.high - minPrice) / binSize);
    const binsTouched = endBin - startBin + 1;
    const volPerBin = candle.volume / binsTouched;
    
    for (let b = Math.max(0, startBin); b <= Math.min(numBins - 1, endBin); b++) {
      bins[b] += volPerBin;
    }
  }
  
  // Find POC (bin with max volume)
  const maxVol = Math.max(...bins);
  const pocBin = bins.indexOf(maxVol);
  const poc = minPrice + (pocBin + 0.5) * binSize;
  
  // Find Value Area (70% of volume)
  const totalVol = bins.reduce((a, b) => a + b, 0);
  const targetVol = totalVol * 0.7;
  let cumVol = maxVol;
  let vaLowBin = pocBin;
  let vaHighBin = pocBin;
  
  while (cumVol < targetVol && (vaLowBin > 0 || vaHighBin < numBins - 1)) {
    const lowVol = vaLowBin > 0 ? bins[vaLowBin - 1] : 0;
    const highVol = vaHighBin < numBins - 1 ? bins[vaHighBin + 1] : 0;
    
    if (lowVol >= highVol && vaLowBin > 0) {
      vaLowBin--;
      cumVol += lowVol;
    } else if (vaHighBin < numBins - 1) {
      vaHighBin++;
      cumVol += highVol;
    } else {
      break;
    }
  }
  
  const vah = minPrice + (vaHighBin + 1) * binSize;
  const val = minPrice + vaLowBin * binSize;
  
  // Find HVN and LVN (top/bottom 20% of volume)
  const sortedVols = [...bins].sort((a, b) => a - b);
  const hvnThreshold = sortedVols[Math.floor(numBins * 0.8)];
  const lvnThreshold = sortedVols[Math.floor(numBins * 0.2)];
  
  const hvn: number[] = [];
  const lvn: number[] = [];
  
  for (let b = 0; b < numBins; b++) {
    if (bins[b] >= hvnThreshold) hvn.push(minPrice + (b + 0.5) * binSize);
    if (bins[b] <= lvnThreshold && bins[b] > 0) lvn.push(minPrice + (b + 0.5) * binSize);
  }
  
  return { poc, vah, val, hvn, lvn };
}

/**
 * Detect order blocks (last bullish/bearish candle before strong move)
 * Bullish OB: last bearish candle before strong bullish move (3+ ATR)
 * Bearish OB: last bullish candle before strong bearish move
 */
export function detectOrderBlocks(candles: Candle[], atrPeriod: number = 14, minAtrMultiplier: number = 2): OrderBlock[] {
  const obs: OrderBlock[] = [];
  if (candles.length < atrPeriod + 3) return obs;
  
  // Calculate ATR
  const atrValues: number[] = [];
  for (let i = atrPeriod; i < candles.length; i++) {
    let sumTR = 0;
    for (let j = i - atrPeriod + 1; j <= i; j++) {
      const tr = Math.max(
        candles[j].high - candles[j].low,
        Math.abs(candles[j].high - candles[j - 1].close),
        Math.abs(candles[j].low - candles[j - 1].close)
      );
      sumTR += tr;
    }
    atrValues.push(sumTR / atrPeriod);
  }
  
  // Find order blocks
  for (let i = atrPeriod + 1; i < candles.length - 1; i++) {
    const atrIdx = i - atrPeriod;
    const atr = atrValues[atrIdx];
    const move = candles[i + 1].close - candles[i].close;
    
    // Bullish OB: bearish candle followed by strong bullish move
    if (candles[i].close < candles[i].open && move > atr * minAtrMultiplier) {
      obs.push({
        index: i,
        time: candles[i].time,
        type: 'BULLISH',
        top: candles[i].high,
        bottom: candles[i].low,
        mitigated: false,
      });
    }
    
    // Bearish OB: bullish candle followed by strong bearish move
    if (candles[i].close > candles[i].open && -move > atr * minAtrMultiplier) {
      obs.push({
        index: i,
        time: candles[i].time,
        type: 'BEARISH',
        top: candles[i].high,
        bottom: candles[i].low,
        mitigated: false,
      });
    }
  }
  
  return obs;
}

/**
 * Check if a candle is an engulfing pattern
 */
export function isEngulfing(candle: Candle, prev: Candle): 'BULLISH' | 'BEARISH' | null {
  const currBullish = candle.close > candle.open;
  const prevBullish = prev.close > prev.open;
  
  if (!prevBullish && currBullish && candle.close > prev.open && candle.open < prev.close) {
    return 'BULLISH';
  }
  if (prevBullish && !currBullish && candle.open > prev.close && candle.close < prev.open) {
    return 'BEARISH';
  }
  return null;
}

/**
 * Check if a candle is a pin bar (long wick rejection)
 */
export function isPinBar(candle: Candle, wickRatio: number = 2): 'BULLISH' | 'BEARISH' | null {
  const body = Math.abs(candle.close - candle.open);
  const upperWick = candle.high - Math.max(candle.close, candle.open);
  const lowerWick = Math.min(candle.close, candle.open) - candle.low;
  const range = candle.high - candle.low;
  
  if (range === 0) return null;
  
  // Bullish pin bar: long lower wick, small body, small upper wick
  if (lowerWick >= body * wickRatio && lowerWick >= upperWick * 2 && lowerWick / range > 0.6) {
    return 'BULLISH';
  }
  
  // Bearish pin bar: long upper wick, small body, small lower wick
  if (upperWick >= body * wickRatio && upperWick >= lowerWick * 2 && upperWick / range > 0.6) {
    return 'BEARISH';
  }
  
  return null;
}

/**
 * Check if candle is inside bar (contained within prior candle)
 */
export function isInsideBar(candle: Candle, prev: Candle): boolean {
  return candle.high <= prev.high && candle.low >= prev.low;
}
