// Port of tubakhxn/Delta-Gamma-Risk-Surface-Bot — risk overlay (NOT a signal bot)
// Original repo: https://github.com/tubakhxn/Delta-Gamma-Risk-Surface-Bot
//
// This computes Black-Scholes Greeks on a NIFTY option position at each
// backtest bar and reports max delta exposure / gamma risk during the period.

export interface OptionPosition {
  spot: number;       // underlying spot
  strike: number;     // option strike
  dte: number;        // days to expiry
  iv: number;         // implied vol (e.g. 0.15 for 15%)
  isCall: boolean;
  qty: number;        // positive=long, negative=short
}

export interface Greeks {
  delta: number;
  gamma: number;
  vega: number;
  theta: number;
}

const SQRT_2PI = Math.sqrt(2 * Math.PI);

function normCdf(x: number): number {
  // Abramowitz & Stegun approximation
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

export function bsGreeks(p: OptionPosition, r = 0.065): Greeks {
  const T = Math.max(p.dte / 365, 1e-6);
  const S = p.spot, K = p.strike, sigma = p.iv;
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const gamma = normPdf(d1) / (S * sigma * Math.sqrt(T));
  const vega = S * normPdf(d1) * Math.sqrt(T) / 100; // per 1% IV change
  if (p.isCall) {
    const delta = normCdf(d1);
    const theta = (-S * normPdf(d1) * sigma / (2 * Math.sqrt(T)) - r * K * Math.exp(-r * T) * normCdf(d2)) / 365;
    return { delta, gamma, vega, theta };
  } else {
    const delta = normCdf(d1) - 1;
    const theta = (-S * normPdf(d1) * sigma / (2 * Math.sqrt(T)) + r * K * Math.exp(-r * T) * normCdf(-d2)) / 365;
    return { delta, gamma, vega, theta };
  }
}

export interface RiskOverlayResult {
  bot: string;
  underlying: string;
  ivAssumed: number;
  bars: number;
  maxDeltaExposure: number;
  maxGammaExposure: number;
  avgVegaExposure: number;
  optionPayoff: number;
  underlyingMove: number;
}

/**
 * Simulate a covered straddle on the index and report risk metrics.
 * Assumes IV = 15% (typical NIFTY) and 7 DTE.
 */
export function runDeltaGammaRiskOverlay(spotSeries: number[], underlying: string, iv = 0.15, dte = 7): RiskOverlayResult {
  if (!spotSeries.length) return { bot: 'delta-gamma-risk', underlying, ivAssumed: iv, bars: 0, maxDeltaExposure: 0, maxGammaExposure: 0, avgVegaExposure: 0, optionPayoff: 0, underlyingMove: 0 };
  const startSpot = spotSeries[0];
  const atmStrike = Math.round(startSpot / 50) * 50;
  const longCall = { spot: startSpot, strike: atmStrike, dte, iv, isCall: true, qty: 1 };
  const longPut = { spot: startSpot, strike: atmStrike, dte, iv, isCall: false, qty: 1 };
  let maxDelta = 0, maxGamma = 0, vegaSum = 0;
  let payoff = 0;
  for (const spot of spotSeries) {
    const callG = bsGreeks({ ...longCall, spot });
    const putG = bsGreeks({ ...longPut, spot });
    const deltaExp = (callG.delta + putG.delta);
    const gammaExp = callG.gamma + putG.gamma;
    const vegaExp = callG.vega + putG.vega;
    if (Math.abs(deltaExp) > maxDelta) maxDelta = Math.abs(deltaExp);
    if (gammaExp > maxGamma) maxGamma = gammaExp;
    vegaSum += vegaExp;
    // Approx payoff at end of period (intrinsic)
    const callPayoff = Math.max(0, spot - atmStrike) - Math.max(0, startSpot - atmStrike);
    const putPayoff = Math.max(0, atmStrike - spot) - Math.max(0, atmStrike - startSpot);
    payoff = callPayoff + putPayoff;
  }
  return {
    bot: 'delta-gamma-risk',
    underlying,
    ivAssumed: iv,
    bars: spotSeries.length,
    maxDeltaExposure: maxDelta,
    maxGammaExposure: maxGamma,
    avgVegaExposure: vegaSum / spotSeries.length,
    optionPayoff: payoff,
    underlyingMove: ((spotSeries[spotSeries.length - 1] - startSpot) / startSpot) * 100,
  };
}