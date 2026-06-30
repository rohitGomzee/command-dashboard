/**
 * Open-interest flow factor.
 *
 * BTC (Binance, public, no key):
 *  /futures/data/openInterestHist?symbol=BTCUSDT&period=15m&limit=12 (last 3h)
 *  Sum of OI trend over the window. Rising OI confirms a trend move; a sharp
 *  OI drop with a trending price = weak-handed move (unwind risk).
 *
 *  - if OI fell >8% over the window AND signal is trend-following (LONG in
 *    falling price is rare; we treat a >8% OI drop as a risk-off unwind) =>
 *    VETO "OI_UNWIND" (informational — only fires for aggressive BTC trend
 *    entries; conservative threshold).
 *
 * Indian PCR: no free feed wired yet. Returns neutral stub so the gate has a
 * uniform result shape. (TODO: wire a PCR feed — NSE option chain via Dhan
 * once P1d goes live.)
 */

import { FactorInput, FactorResult, NEUTRAL, jgetExt } from './types';

const SYMBOL = 'BTCUSDT';
const PERIOD = '15m';
const LIMIT = 12; // 12 x 15m = 3h
const OI_DROP_VETO = 0.08; // >8% OI drop over window

export async function oiFlowFactor(input: FactorInput): Promise<FactorResult> {
  if (input.market !== 'btcusd') {
    // Indian PCR stub — no free feed yet; neutral so we never block.
    return NEUTRAL('oi-flow', 'indian PCR feed not wired (neutral stub)', 'nse/dhan TBD');
  }

  const data = await jgetExt(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${SYMBOL}&period=${PERIOD}&limit=${LIMIT}`, 6000);
  const rows = Array.isArray(data) ? data : null;
  if (!rows || rows.length < 2) return NEUTRAL('oi-flow', 'oi feed unavailable/empty', 'binance');

  // Rows are oldest→newest; sum_o interest is the per-bucket OI (in contracts).
  const first = Number(rows[0]?.sumOpenInterest ?? NaN);
  const last = Number(rows[rows.length - 1]?.sumOpenInterest ?? NaN);
  if (!Number.isFinite(first) || !Number.isFinite(last) || first <= 0) {
    return NEUTRAL('oi-flow', 'oi parse failed', 'binance');
  }
  const delta = (last - first) / first; // fractional change over window
  const score = Math.min(100, Math.round(Math.abs(delta) * 100 / OI_DROP_VETO));

  if (delta <= -OI_DROP_VETO) {
    return { name: 'oi-flow', ok: true, score, veto: `OI_UNWIND: OI fell ${(delta*100).toFixed(1)}% over last 3h — risk-off unwind, weak-handed move`,
      detail: `OI ${first.toLocaleString()} → ${last.toLocaleString()} (${(delta*100).toFixed(1)}%)`, source: 'binance' };
  }

  return { name: 'oi-flow', ok: true, score, veto: null,
    detail: `OI ${first.toLocaleString()} → ${last.toLocaleString()} (${(delta>=0?'+':'')}${(delta*100).toFixed(1)}%) — trend confirms`, source: 'binance' };
}