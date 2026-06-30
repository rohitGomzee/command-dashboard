/**
 * /api/advisory/tauric/strikes/compute  (POST)
 *
 * Deterministic replacement for Hansal originating option-strike recs.
 *
 * Input: a TradingAgents index brief (per-index direction + levels), as
 * produced by `index-brief.py` / `runIndexBrief()` in scripts/index-strikes.mjs:
 *   {
 *     brief: {
 *       NIFTY:     { direction, entry, stop_loss, target, confidence, factors, ... },
 *       BANKNIFTY: { ... }
 *     },
 *     slot?: string   // informational only ("09:00" etc.)
 *   }
 *
 * For each index it:
 *   1. fetches spot (IndMoney) + India VIX + Yahoo 1y daily closes,
 *   2. computes real ADX/RSI/priceVs200ma (computeRegimeIndicators),
 *   3. calls generateCreditSignal with `directionOverride` = TradingAgents'
 *      direction so the spread type follows TradingAgents' thesis (not a
 *      trend heuristic) — TradingAgents is the investment authority,
 *   4. gates the resulting CREDIT_SPREAD signal through /api/trading/signal-gate
 *      in `advisory` mode (VIX + regime + playbook-C-in-RANGE + risk; no
 *      session-timing block),
 *   5. returns { thesis, strikes, gate } per index.
 *
 * Hansal then COMPOSES the analytical report from this output — he does not
 * pick strikes or spread type. See scripts/index-strikes.mjs buildHansalPrompt.
 */

import { NextRequest, NextResponse } from 'next/server';
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '@/lib/backtest/data-source';
import { computeRegimeIndicators } from '@/lib/regime-indicators';
import { generateCreditSignal } from '@/lib/credit-spread-live';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const BASE = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';

interface IndexBrief {
  direction?: string;   // BULLISH | BEARISH | NEUTRAL
  entry?: number;
  stop_loss?: number;
  target?: number;
  confidence?: number;
  factors?: string[];
  [k: string]: any;
}

function todayIstDate(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 3600 * 1000;
  const istDate = new Date(istMs);
  return (
    `${istDate.getUTCFullYear()}-` +
    `${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(istDate.getUTCDate()).padStart(2, '0')}`
  );
}

/** Fetch NIFTY/BANKNIFTY spot + India VIX from the IndMoney market route. */
async function fetchIndianSpotVix(): Promise<{ spots: Record<string, number>; vix: number }> {
  const spots: Record<string, number> = {};
  let vix = 14; // neutral fallback
  try {
    const res = await fetch(`${BASE}/api/market/indmoney?type=indices`, { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      const indices = j.indices || [];
      const n = indices.find((i: any) => i.symbol === 'NIFTY');
      const b = indices.find((i: any) => i.symbol === 'BANKNIFTY');
      if (n && typeof n.lastPrice === 'number') spots.NIFTY = n.lastPrice;
      if (b && typeof b.lastPrice === 'number') spots.BANKNIFTY = b.lastPrice;
      const v = j?.vix || indices.find((i: any) => i.symbol === 'INDIAVIX' || i.symbol === 'VIX');
      if (v && typeof v.lastPrice === 'number') vix = v.lastPrice;
    }
  } catch (err) {
    console.error('[strikes/compute] indmoney fetch failed:', err);
  }
  return { spots, vix };
}

/** Shape a generateCreditSignal result into the CREDIT_SPREAD signal the gate expects. */
function shapeCreditSignal(symbol: 'NIFTY' | 'BANKNIFTY', spot: number, vix: number, s: any): any {
  return {
    action: 'ENTRY',
    type: s.spreadType === 'BULL_PUT' ? 'PUT' : 'CALL',
    underlying: symbol,
    strike: s.shortStrike,
    shortStrike: s.shortStrike,
    longStrike: s.longStrike,
    spreadType: s.spreadType,
    netCredit: s.netCredit,
    maxLoss: s.maxLoss,
    lotCount: s.lotCount,
    expiryDate: s.expiryDate,
    dte: s.dte,
    signal_type: 'CREDIT_SPREAD',
    reason: s.reason,
    confidence: s.confidence,
    stopLossPct: 0.30,
    targetPct: 0.50,
  };
}

/** Gate a CREDIT_SPREAD signal through /api/trading/signal-gate in advisory mode. */
async function gateAdvisory(symbol: 'NIFTY' | 'BANKNIFTY', signal: any, spot: number, indicators: Record<string, any>): Promise<any> {
  try {
    const res = await fetch(`${BASE}/api/trading/signal-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent: 'hansal', market: 'indian', signal, spotPrice: spot, indicators, mode: 'advisory' }),
      cache: 'no-store',
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.error('[strikes/compute] gate failed:', err);
  }
  return { decision: 'VETO', reason: 'Gate unreachable', regime: 'N/A', playbook: null };
}

async function computeOne(symbol: 'NIFTY' | 'BANKNIFTY', brief: IndexBrief, spot: number, vix: number): Promise<any> {
  const lotSize = symbol === 'NIFTY' ? 75 : 30;
  const strikeInterval = symbol === 'NIFTY' ? 50 : 100;

  // Real daily OHLC -> regime indicators + close series for RV.
  const yhSymbol = symbol === 'NIFTY' ? YAHOO_SYMBOLS.NIFTY : YAHOO_SYMBOLS.BANKNIFTY;
  let indicators: Record<string, any> = { vix };
  let candleCloses: number[] = [];
  try {
    const candles = await fetchYahooOHLC(yhSymbol, '1d', '1y');
    if (candles && candles.length >= 30) {
      const ind = computeRegimeIndicators(candles);
      candleCloses = ind.closes;
      indicators = { adx: ind.adx, rsi: ind.rsi, priceVs200ma: ind.priceVs200ma, vix };
    }
  } catch (err) {
    console.error(`[strikes/compute] ${symbol} OHLC fetch failed:`, err);
  }

  // TradingAgents direction -> spread type. NEUTRAL => no edge.
  const dir = (brief.direction || '').toUpperCase();
  const directionOverride = dir === 'BULLISH' ? 'BULLISH' : dir === 'BEARISH' ? 'BEARISH' : dir === 'NEUTRAL' ? 'NEUTRAL' : undefined;

  const gen = generateCreditSignal({
    underlying: symbol,
    spot,
    vix,
    candleCloses: candleCloses.length ? candleCloses : [spot, spot, spot, spot, spot, spot, spot, spot, spot, spot],
    dteTarget: 5,
    deltaTarget: 0.45,
    lotSize,
    strikeInterval,
    maxCapital: 12000,
    vixMin: 12,
    vixMax: 18,
    directionOverride,
  });

  if (!gen.ready || !gen.signal) {
    // No mechanical setup (VIX out of range, NEUTRAL, poor credit, etc.).
    // Still return the thesis + a veto-shaped gate so Hansal can report why.
    return {
      thesis: brief,
      strikes: null,
      gate: { decision: 'VETO', reason: gen.reason || 'no setup', regime: 'N/A', playbook: null },
      indicators,
    };
  }

  const signal = shapeCreditSignal(symbol, spot, vix, gen.signal);
  const gate = await gateAdvisory(symbol, signal, spot, indicators);
  return { thesis: brief, strikes: gen.signal, signal, gate, indicators };
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const brief = body?.brief || {};
  const slot = body?.slot || null;
  const { spots, vix } = await fetchIndianSpotVix();

  const out: any = { ok: true, generated_at: new Date().toISOString(), trade_date: todayIstDate(), slot, vix, indices: {} };

  for (const symbol of ['NIFTY', 'BANKNIFTY'] as const) {
    const idxBrief = brief[symbol];
    const spot = spots[symbol];
    if (!idxBrief || !spot) {
      out.indices[symbol] = { thesis: idxBrief || null, strikes: null, gate: { decision: 'VETO', reason: !spot ? 'no live spot' : 'no brief', regime: 'N/A', playbook: null } };
      continue;
    }
    try {
      out.indices[symbol] = await computeOne(symbol, idxBrief, spot, vix);
    } catch (err: any) {
      out.indices[symbol] = { thesis: idxBrief, strikes: null, gate: { decision: 'VETO', reason: `compute error: ${err?.message}`, regime: 'N/A', playbook: null } };
    }
  }

  return NextResponse.json(out);
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/advisory/tauric/strikes/compute',
    method: 'POST',
    description: 'Deterministic strike computation from a TradingAgents index brief (replaces Hansal originating strikes).',
    schema: {
      body: { brief: { NIFTY: 'IndexBrief', BANKNIFTY: 'IndexBrief' }, slot: 'string?' },
      response: { indices: { NIFTY: { thesis: 'IndexBrief', strikes: 'CreditSignal|null', signal: 'object?', gate: 'object', indicators: 'object' } } },
    },
  });
}