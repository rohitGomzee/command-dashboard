/**
 * Funding rate factor (BTC only).
 *
 * Binance public endpoint (no key): /fapi/v1/premiumIndex?symbol=BTCUSDT
 * returns lastFundingRate (8h). Extreme funding = overcrowded side:
 *  - funding >> 0 (longs paying shorts heavily) => longs crowded => going
 *    LONG is a crowded, risk-reversal-prone trade => VETO "FUNDING_CROWDED_LONG"
 *  - funding << 0 (shorts paying longs heavily) => shorts crowded => going
 *    SHORT => VETO "FUNDING_CROWDED_SHORT"
 *
 * Thresholds (8h funding, decimal fraction):
 *  +0.0005  (0.05% per 8h ≈ 55% APR) => long veto
 *  -0.0003  (0.03% per 8h ≈ 33% APR) => short veto (asymmetric: shorts flush faster)
 *
 * Neutral on miss.
 */

import { FactorInput, FactorResult, NEUTRAL, jgetExt, isBullish, isBearish } from './types';

const SYMBOL = 'BTCUSDT';
const LONG_VETO = 0.0005;   // +0.05% per 8h
const SHORT_VETO = -0.0003; // -0.03% per 8h

export async function fundingFactor(input: FactorInput): Promise<FactorResult> {
  if (input.market !== 'btcusd') return NEUTRAL('funding', 'btc only (not applicable)', 'n/a');

  const data = await jgetExt(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${SYMBOL}`, 6000);
  if (!data || data.code) return NEUTRAL('funding', 'funding feed unavailable', 'binance');

  const rate = Number(data.lastFundingRate ?? data.fundingRate ?? NaN);
  if (!Number.isFinite(rate)) return NEUTRAL('funding', 'funding rate parse failed', 'binance');

  // 0-100 heat score: |rate| scaled against the veto thresholds.
  const score = Math.min(100, Math.round((Math.abs(rate) / LONG_VETO) * 100));
  const pct = (rate * 100).toFixed(4); // percent per 8h
  const bull = isBullish(input.signal);
  const bear = isBearish(input.signal);

  if (bull && rate >= LONG_VETO) {
    return { name: 'funding', ok: true, score, veto: `FUNDING_CROWDED_LONG: 8h funding +${pct}% (longs paying shorts) — long trade is crowded`,
      detail: `lastFundingRate=${rate} (+${pct}%/8h)`, source: 'binance' };
  }
  if (bear && rate <= SHORT_VETO) {
    return { name: 'funding', ok: true, score, veto: `FUNDING_CROWDED_SHORT: 8h funding ${pct}% (shorts paying longs) — short trade is crowded`,
      detail: `lastFundingRate=${rate} (${pct}%/8h)`, source: 'binance' };
  }

  return { name: 'funding', ok: true, score, veto: null,
    detail: `8h funding ${pct}% — within normal band`, source: 'binance' };
}