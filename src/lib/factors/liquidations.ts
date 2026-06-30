/**
 * Liquidation cascade factor (BTC only).
 *
 * Binance public endpoint (no API key): /fapi/v1/allForceOrders returns recent
 * forced liquidation orders. We sum notional by side over the last `limit`
 * liquidations and detect a one-sided cascade.
 *
 * A cascade AGAINST our entry direction is a falling-knife risk:
 *  - big LONG liquidations (price falling, longs squeezed) + we want LONG
 *      => VETO "LIQ_CASCADE_LONGS"  (catching the knife)
 *  - big SHORT liquidations (price rising, shorts squeezed) + we want SHORT
 *      => VETO "LIQ_CASCADE_SHORTS"
 *
 * Threshold: a side's notional must dominate (>80% of summed notional) AND
 * total notional must be material (> $20M over the window). Falls through to
 * neutral on fetch miss — never blocks on a missing feed.
 */

import { FactorInput, FactorResult, NEUTRAL, jgetExt, isBullish, isBearish } from './types';

const SYMBOL = 'BTCUSDT';
const LIMIT = 50;
const MIN_NOTIONAL_USD = 20_000_000;
const DOMINANCE = 0.8; // one side must be >=80% of total notional to count as cascade

export async function liquidationsFactor(input: FactorInput): Promise<FactorResult> {
  if (input.market !== 'btcusd') return NEUTRAL('liquidations', 'btc only (not applicable)', 'n/a');

  const data = await jgetExt(`https://fapi.binance.com/fapi/v1/allForceOrders?symbol=${SYMBOL}&limit=${LIMIT}`, 6000);
  const orders = Array.isArray(data) ? data : null;
  if (!orders || orders.length === 0) return NEUTRAL('liquidations', 'liq feed unavailable/empty', 'binance');

  let longNotional = 0, shortNotional = 0;
  for (const o of orders) {
    const side = String(o?.side || '').toUpperCase();
    const qty = Number(o?.origQty || 0);
    const price = Number(o?.price || o?.avgPrice || 0);
    const notional = qty * price;
    if (!Number.isFinite(notional) || notional <= 0) continue;
    // A forced BUY liquidates shorts (shorts squeezed buy back); forced SELL liquidates longs.
    if (side === 'BUY') shortNotional += notional;
    else if (side === 'SELL') longNotional += notional;
  }
  const total = longNotional + shortNotional;
  if (total < MIN_NOTIONAL_USD) {
    return { name: 'liquidations', ok: true, veto: null, score: 0,
      detail: `thin liq window: $${Math.round(total).toLocaleString()} (below $20M threshold)`, source: 'binance' };
  }
  const longShare = longNotional / total;
  const shortShare = shortNotional / total;
  const score = Math.round(Math.max(longShare, shortShare) * 100);

  const bull = isBullish(input.signal);
  const bear = isBearish(input.signal);

  if (bull && longShare >= DOMINANCE) {
    return { name: 'liquidations', ok: true, score, veto: `LIQ_CASCADE_LONGS: longs squeezed ($${Math.round(longNotional).toLocaleString()} of $${Math.round(total).toLocaleString()}) — long entry into falling knife`,
      detail: `longs $${Math.round(longNotional).toLocaleString()} (${(longShare*100).toFixed(0)}%) / shorts $${Math.round(shortNotional).toLocaleString()}`, source: 'binance' };
  }
  if (bear && shortShare >= DOMINANCE) {
    return { name: 'liquidations', ok: true, score, veto: `LIQ_CASCADE_SHORTS: shorts squeezed ($${Math.round(shortNotional).toLocaleString()} of $${Math.round(total).toLocaleString()}) — short entry into rising knife`,
      detail: `shorts $${Math.round(shortNotional).toLocaleString()} (${(shortShare*100).toFixed(0)}%) / longs $${Math.round(longNotional).toLocaleString()}`, source: 'binance' };
  }

  return { name: 'liquidations', ok: true, score, veto: null,
    detail: `balanced: longs $${Math.round(longNotional).toLocaleString()} / shorts $${Math.round(shortNotional).toLocaleString()}`, source: 'binance' };
}