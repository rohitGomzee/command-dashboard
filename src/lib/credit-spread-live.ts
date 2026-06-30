/**
 * Credit Spread Live Signal Generator
 *
 * Translates the backtested credit-spread strategy into real-time
 * entry signals for the paper executor.
 *
 * 2026-06-24: Wired by No-One for Rohit's Hansal bot.
 *
 * Strategy: Sell OTM option, buy further OTM option to define risk.
 * - BANKNIFTY 5d 0.45 delta (backtested 88.9% WR)
 * - NIFTY 5d 0.45 delta (secondary)
 *
 * Returns: { ready: true, signal: {...} } | { ready: false, reason: '...' }
 */

import { bsPrice, realizedVolFromCloses, estimateIV, bsGreeks } from './backtest/black-scholes';

const INDIA_VIX_DEFAULT = 14; // fallback if VIX fetch fails

export interface CreditSignalParams {
  underlying: 'BANKNIFTY' | 'NIFTY';
  spot: number;            // current spot
  vix: number;            // India VIX
  candleCloses: number[]; // recent daily closes (for RV estimate)
  dteTarget: number;      // 5 days
  deltaTarget: number;    // 0.45
  lotSize: number;         // 75 NIFTY, 30 BANKNIFTY
  strikeInterval: number;  // 100 BANKNIFTY, 50 NIFTY
  maxCapital: number;      // 12000
  vixMin: number;          // 12
  vixMax: number;          // 18
  // Optional: force spread direction from TradingAgents' directional view
  // instead of the last-5-closes trend heuristic. 'BULLISH' -> BULL_PUT,
  // 'BEARISH' -> BEAR_CALL. When set to 'NEUTRAL' or absent and the caller
  // wants TradingAgents-driven selection, the caller should skip (no edge).
  // If omitted entirely, the trend heuristic is used (paper-trader path).
  directionOverride?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

export const DEFAULT_CREDIT_SIGNAL: Partial<CreditSignalParams> = {
  dteTarget: 5,
  deltaTarget: 0.45,
  vixMin: 12,
  vixMax: 18,
};

export interface CreditSignal {
  underlying: 'BANKNIFTY' | 'NIFTY';
  spreadType: 'BULL_PUT' | 'BEAR_CALL';
  shortStrike: number;
  longStrike: number;
  netCredit: number;       // expected premium per unit
  maxLoss: number;          // spread width - net credit, per unit
  lotCount: number;
  expiryDate: string;      // YYYY-MM-DD
  dte: number;
  reason: string;
  confidence: number;      // 0-1
  signal_type: 'CREDIT_SPREAD';
}

export function generateCreditSignal(p: CreditSignalParams): { ready: boolean; reason?: string; signal?: CreditSignal } {
  // Filter 1: VIX range (only trade in sweet spot)
  if (p.vix < p.vixMin) return { ready: false, reason: `VIX ${p.vix.toFixed(1)} < min ${p.vixMin} (premiums too low)` };
  if (p.vix > p.vixMax) return { ready: false, reason: `VIX ${p.vix.toFixed(1)} > max ${p.vixMax} (premiums too rich, risk high)` };

  // Compute RV from recent closes (20-day window)
  if (p.candleCloses.length < 10) return { ready: false, reason: `Insufficient candle history (${p.candleCloses.length} closes)` };
  const rv = realizedVolFromCloses(p.candleCloses.slice(-20 * 75), 20);
  // Estimate IV = RV * 1.2 (typical IV/RV ratio)
  const iv = estimateIV(rv) * 1.2;
  const sigma = iv; // annual vol

  // Pick spread type. Prefer TradingAgents' directional view when provided
  // (the investment thesis is TradingAgents' call, not a trend heuristic);
  // fall back to the last-5-closes trend for the paper-trader path.
  let spreadType: 'BULL_PUT' | 'BEAR_CALL';
  if (p.directionOverride === 'BULLISH') {
    spreadType = 'BULL_PUT';
  } else if (p.directionOverride === 'BEARISH') {
    spreadType = 'BEAR_CALL';
  } else if (p.directionOverride === 'NEUTRAL') {
    return { ready: false, reason: 'TradingAgents direction is NEUTRAL — no directional credit-spread edge' };
  } else {
    const recent5 = p.candleCloses.slice(-5);
    const trend = recent5[recent5.length - 1] - recent5[0];
    spreadType = trend >= 0 ? 'BULL_PUT' : 'BEAR_CALL';
  }

  // Time to expiry in years
  const T = p.dteTarget / 365;
  const r = 0.06; // risk-free ~6%

  // Find short strike at target delta
  let shortStrike = Math.round(p.spot / p.strikeInterval) * p.strikeInterval;
  const isCall = spreadType === 'BEAR_CALL';
  // For BULL_PUT, short strike is below spot; for BEAR_CALL, above spot
  if (spreadType === 'BULL_PUT') {
    // Walk down from spot to find a strike where put delta ≈ -0.45
    let bestStrike = shortStrike;
    let bestDeltaDiff = Infinity;
    for (let s = shortStrike; s > shortStrike - 1000; s -= p.strikeInterval) {
      const greeks = bsGreeks({ spot: p.spot, strike: s, dteDays: p.dteTarget, iv: sigma, isCall: false, r });
      const targetDelta = Math.abs(greeks.delta);
      const diff = Math.abs(targetDelta - p.deltaTarget);
      if (diff < bestDeltaDiff) { bestDeltaDiff = diff; bestStrike = s; }
      if (targetDelta < p.deltaTarget - 0.05) break; // walked too far OTM
    }
    shortStrike = bestStrike;
  } else {
    let bestStrike = shortStrike;
    let bestDeltaDiff = Infinity;
    for (let s = shortStrike; s < shortStrike + 1000; s += p.strikeInterval) {
      const greeks = bsGreeks({ spot: p.spot, strike: s, dteDays: p.dteTarget, iv: sigma, isCall: true, r });
      const targetDelta = Math.abs(greeks.delta);
      const diff = Math.abs(targetDelta - p.deltaTarget);
      if (diff < bestDeltaDiff) { bestDeltaDiff = diff; bestStrike = s; }
      if (targetDelta < p.deltaTarget - 0.05) break;
    }
    shortStrike = bestStrike;
  }

  // Long strike = short strike ± width
  const longStrike = isCall
    ? shortStrike + p.strikeInterval  // buy higher call for protection
    : shortStrike - p.strikeInterval; // buy lower put for protection

  // Price both legs
  const shortPremium = bsPrice({ spot: p.spot, strike: shortStrike, dteDays: p.dteTarget, iv: sigma, isCall, r });
  const longPremium = bsPrice({ spot: p.spot, strike: longStrike, dteDays: p.dteTarget, iv: sigma, isCall, r });
  const netCredit = shortPremium - longPremium;
  const maxLoss = p.strikeInterval - netCredit;

  if (netCredit <= 0) return { ready: false, reason: `Negative net credit (${netCredit.toFixed(2)}), skipping` };
  if (netCredit < 0.10 * p.strikeInterval) return { ready: false, reason: `Net credit too low (${netCredit.toFixed(2)} < 10% of width)` };

  // Compute lot count: max lots such that total capital deployed (max loss * qty) <= maxCapital
  const capitalPerLot = maxLoss * p.lotSize;
  if (capitalPerLot > p.maxCapital) {
    // Even 1 lot exceeds cap -> skip
    return { ready: false, reason: `Capital per lot ₹${capitalPerLot.toFixed(0)} > max ₹${p.maxCapital}` };
  }
  const lotCount = Math.min(3, Math.floor(p.maxCapital / capitalPerLot));

  // Expiry date (next weekly expiry — Thursday)
  const today = new Date();
  const dayOfWeek = today.getDay();
  const daysUntilThursday = (4 - dayOfWeek + 7) % 7 || 7;
  const expiryDate = new Date(today.getTime() + daysUntilThursday * 24 * 60 * 60 * 1000);
  const expiryStr = expiryDate.toISOString().slice(0, 10);

  const signal: CreditSignal = {
    underlying: p.underlying,
    spreadType,
    shortStrike,
    longStrike,
    netCredit: Math.round(netCredit * 100) / 100,
    maxLoss: Math.round(maxLoss * 100) / 100,
    lotCount,
    expiryDate: expiryStr,
    dte: p.dteTarget,
    reason: `Credit spread ${spreadType} ${p.underlying} ${shortStrike}/${longStrike} | VIX ${p.vix.toFixed(1)} | σ ${(sigma * 100).toFixed(1)}% | ${lotCount} lot | credit ₹${netCredit.toFixed(2)} | max loss ₹${(maxLoss * p.lotSize * lotCount).toFixed(0)}`,
    confidence: 0.7 + (p.vix - p.vixMin) / (p.vixMax - p.vixMin) * 0.2, // 0.7-0.9
    signal_type: 'CREDIT_SPREAD',
  };

  return { ready: true, signal };
}

export function getIndiaVixFallback(): number {
  return INDIA_VIX_DEFAULT;
}
