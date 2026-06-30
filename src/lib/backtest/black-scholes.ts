// Black-Scholes Option Pricing for Indian Index Options
// Used by credit spread, straddle, and iron condor backtests.
//
// Models:
//   - European options on NIFTY/BANKNIFTY
//   - Risk-free rate: 6.5% (Indian 10Y G-Sec proxy)
//   - IV: derived from historical realized vol scaled by 1.2 (typical IV/RV premium)
//   - Greeks: delta, gamma, theta, vega

const SQRT_2PI = Math.sqrt(2 * Math.PI);

function normCdf(x: number): number {
  // Abramowitz & Stegun approximation (max error ~1.5e-7)
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + p * ax);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / SQRT_2PI;
}

export interface OptionParams {
  spot: number;
  strike: number;
  dteDays: number;
  iv: number;          // annualized, e.g. 0.15 = 15%
  isCall: boolean;
  r?: number;          // risk-free rate, default 0.065 (India)
}

export interface OptionGreeks {
  price: number;
  delta: number;
  gamma: number;
  vega: number;
  theta: number;
  rho: number;
}

export function bsPrice(p: OptionParams): number {
  const T = Math.max(p.dteDays / 365, 1e-6);
  const S = p.spot, K = p.strike, sigma = p.iv;
  const r = p.r ?? 0.065;
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  if (p.isCall) {
    return S * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2);
  } else {
    return K * Math.exp(-r * T) * normCdf(-d2) - S * normCdf(-d1);
  }
}

export function bsGreeks(p: OptionParams): OptionGreeks {
  const T = Math.max(p.dteDays / 365, 1e-6);
  const S = p.spot, K = p.strike, sigma = p.iv;
  const r = p.r ?? 0.065;
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const gamma = normPdf(d1) / (S * sigma * Math.sqrt(T));
  const vega = S * normPdf(d1) * Math.sqrt(T) / 100; // per 1% IV change
  const price = bsPrice(p);
  if (p.isCall) {
    const delta = normCdf(d1);
    const theta = (-S * normPdf(d1) * sigma / (2 * Math.sqrt(T)) - r * K * Math.exp(-r * T) * normCdf(d2)) / 365;
    const rho = K * T * Math.exp(-r * T) * normCdf(d2) / 100;
    return { price, delta, gamma, vega, theta, rho };
  } else {
    const delta = normCdf(d1) - 1;
    const theta = (-S * normPdf(d1) * sigma / (2 * Math.sqrt(T)) + r * K * Math.exp(-r * T) * normCdf(-d2)) / 365;
    const rho = -K * T * Math.exp(-r * T) * normCdf(-d2) / 100;
    return { price, delta, gamma, vega, theta, rho };
  }
}

/**
 * Estimate annualized realized volatility from NIFTY daily closes.
 * Used to derive IV estimate when real option chain is unavailable.
 */
export function realizedVolFromCloses(closes: number[], windowDays: number = 20): number {
  if (closes.length < 2) return 0.15;
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  // Use last N returns
  const recent = rets.slice(-Math.min(windowDays, rets.length));
  if (recent.length < 2) return 0.15;
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const variance = recent.reduce((a, b) => a + (b - mean) ** 2, 0) / (recent.length - 1);
  // Annualize (assuming 252 trading days)
  return Math.sqrt(variance) * Math.sqrt(252);
}

/**
 * Estimate IV from realized vol. Indian index options typically have IV = 1.1-1.3x RV
 * due to volatility risk premium.
 */
export function estimateIV(rv: number, multiplier: number = 1.2): number {
  return Math.max(0.08, Math.min(0.50, rv * multiplier));
}

/**
 * Round strike to nearest standard interval for NIFTY (50) or BANKNIFTY (100).
 */
export function roundStrike(spot: number, interval: number, side: 'CE' | 'PE' = 'CE'): number {
  const atm = Math.round(spot / interval) * interval;
  return atm;
}

export function findStrikeByDelta(spot: number, targetDelta: number, dteDays: number, iv: number, isCall: boolean, r: number = 0.065): number {
  // Binary search for strike that gives target delta
  let lo = spot * 0.5, hi = spot * 1.5;
  for (let iter = 0; iter < 50; iter++) {
    const mid = (lo + hi) / 2;
    const g = bsGreeks({ spot, strike: mid, dteDays, iv, isCall, r });
    const d = g.delta;
    if (isCall) {
      if (d > targetDelta) lo = mid;
      else hi = mid;
    } else {
      if (Math.abs(d) > targetDelta) hi = mid;
      else lo = mid;
    }
  }
  return Math.round((lo + hi) / 2 / 50) * 50;
}