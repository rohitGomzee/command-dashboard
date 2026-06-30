/**
 * /api/trading/run-cycle
 *
 * Full trading cycle: fetch live data -> generate signal -> gate -> execute -> tick positions.
 * Called by cron every 5 minutes during market hours.
 *
 * This is the orchestrator that wires:
 *   /api/market/indmoney  -> NIFTY/BANKNIFTY spot
 *   /api/market/delta     -> BTCUSD spot
 *   /api/trading/signals  -> signal + gate (gates internally)
 *   /api/trading/execute  -> place paper trade + tick existing positions
 */

import { NextResponse } from 'next/server';
import { placePaperTrade, tickPositions } from '@/lib/paper-executor';
import { generateCreditSignal } from '@/lib/credit-spread-live';
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '@/lib/backtest/data-source';
import { computeRegimeIndicators, RegimeIndicators } from '@/lib/regime-indicators';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BROKERAGE_PER_ORDER = 20;

interface MarketData { spot: number; change: number; }

function isIndianMarketOpen(): boolean {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const dow = ist.getDay(); // 0=Sun..6=Sat
  if (dow === 0 || dow === 6) return false;
  const minutesOfDay = ist.getHours() * 60 + ist.getMinutes();
  // NSE: 09:15–15:30 IST. (Does not account for trading holidays — add a
  // holiday list when one is maintained.)
  return minutesOfDay >= 9 * 60 + 15 && minutesOfDay <= 15 * 60 + 30;
}

async function fetchMarketData(fetchIndian: boolean): Promise<{
  nifty?: MarketData;
  banknifty?: MarketData;
  btcusd?: MarketData;
}> {
  const out: any = {};
  const base = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';

  // Indian indices — only hit indmoney while the session is open (avoids
  // pulling stale weekend/holiday spot into the cycle).
  if (fetchIndian) {
    try {
      const res = await fetch(`${base}/api/market/indmoney?type=indices`, { cache: 'no-store' });
      if (res.ok) {
        const j = await res.json();
        const indices = j.indices || [];
        const n = indices.find((i: any) => i.symbol === 'NIFTY');
        const b = indices.find((i: any) => i.symbol === 'BANKNIFTY');
        if (n) out.nifty = { spot: n.lastPrice, change: n.pChange };
        if (b) out.banknifty = { spot: b.lastPrice, change: b.pChange };
      }
    } catch (err) { console.error('[run-cycle] indmoney fetch failed:', err); }
  }

  // BTC (crypto trades 24/7 — always fetch)
  try {
    const res = await fetch(`${base}/api/market/delta`, { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      out.btcusd = { spot: j.price, change: j.changePercent };
    }
  } catch (err) { console.error('[run-cycle] delta fetch failed:', err); }

  return out;
}

function buildRawSignal(symbol: string, spot: number, change: number) {
  if (symbol === 'NIFTY') {
    return {
      action: 'ENTRY',
      type: change > 0 ? 'CALL' : 'PUT',
      strike: Math.round(spot / 50) * 50,
      reason: change > 0
        ? 'NIFTY pullback in uptrend — buy on dip to EMA21'
        : 'NIFTY failed breakout / bear trap — mean reversion',
      confidence: 0.7,
      stopLossPct: 0.30,
      targetPct: 0.60,
    };
  }
  if (symbol === 'BANKNIFTY') {
    return {
      action: 'ENTRY',
      type: change > 0 ? 'CALL' : 'PUT',
      strike: Math.round(spot / 100) * 100,
      reason: change > 0
        ? 'BANKNIFTY trending up — pullback entry'
        : 'BANKNIFTY downtrend continuation',
      confidence: 0.7,
      stopLossPct: 0.30,
      targetPct: 0.60,
    };
  }
  if (symbol === 'BTCUSD') {
    return {
      action: 'ENTRY',
      type: change > 0 ? 'LONG' : 'SHORT',
      reason: change > 0
        ? 'BTC ETF flow continuation — accumulate on dip'
        : 'BTC funding rate squeeze short — overleveraged longs',
      confidence: 0.75,
      stopLossPct: 0.025,
      targetPct: 0.075,
    };
  }
  return null;
}

async function gateSignal(agent: 'hansal' | 'rahul', market: 'indian' | 'btcusd', signal: any, spotPrice: number, indicators?: Record<string, any>): Promise<any> {
  const base = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';
  try {
    const res = await fetch(`${base}/api/trading/signal-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // indicators: real ADX/RSI/priceVs200ma (+ vix) so the gate's classifyRegime
      // uses actual regime data instead of defaultIndicators' type-based hack.
      body: JSON.stringify({ agent, market, signal, spotPrice, indicators }),
      cache: 'no-store',
    });
    if (res.ok) return await res.json();
  } catch (err) { console.error('[run-cycle] gate failed:', err); }
  return { decision: 'VETO', reason: 'Gate unreachable', regime: 'N/A', playbook: null };
}

async function fetchIndiaVix(): Promise<number> {
  // Try multiple sources, fall back to neutral default
  try {
    const base = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';
    const res = await fetch(`${base}/api/market/indmoney?type=indices`, { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      const vix = j?.vix || j?.indices?.find((i: any) => i.symbol === 'INDIAVIX' || i.symbol === 'VIX');
      if (vix && typeof vix.lastPrice === 'number') return vix.lastPrice;
    }
  } catch {}
  return 14; // neutral VIX fallback
}

/**
 * Fetch real daily OHLC (1y) for an Indian index from Yahoo and compute the
 * regime indicators the gate expects (ADX/RSI/priceVs200ma) plus the raw close
 * series the credit-spread RV estimate needs.
 *
 * Before this, run-cycle fed Math.random()-synthesized closes to the RV calc
 * (so realized vol was noise) and passed NO indicators to the gate, so the
 * regime call defaulted to a type-based hack. Now both are real.
 *
 * Returns null if the fetch fails (caller falls back to spot-only RV proxy).
 */
async function loadIndIndexIndicators(symbol: 'NIFTY' | 'BANKNIFTY'): Promise<RegimeIndicators | null> {
  try {
    const yhSymbol = symbol === 'NIFTY' ? YAHOO_SYMBOLS.NIFTY : YAHOO_SYMBOLS.BANKNIFTY;
    const candles = await fetchYahooOHLC(yhSymbol, '1d', '1y');
    if (!candles || candles.length < 30) return null;
    return computeRegimeIndicators(candles);
  } catch (err) {
    console.error(`[run-cycle] ${symbol} OHLC fetch failed:`, err);
    return null;
  }
}

// (synthClosesFromSpot removed 2026-06-30: feeding synthetic sine-wave closes
// into the RV/IV calc produced garbage credit signals. When real OHLC is
// unavailable we now SKIP the credit signal instead — see POST below.)

function buildCreditSpreadSignal(symbol: 'NIFTY' | 'BANKNIFTY', spot: number, vix: number, candleCloses: number[]): any {
  const lotSize = symbol === 'NIFTY' ? 75 : 30;
  const strikeInterval = symbol === 'NIFTY' ? 50 : 100;
  const result = generateCreditSignal({
    underlying: symbol,
    spot,
    vix,
    candleCloses,
    dteTarget: 5,
    deltaTarget: 0.45,
    lotSize,
    strikeInterval,
    maxCapital: 12000,
    vixMin: 12,
    vixMax: 18,
  });
  if (!result.ready || !result.signal) {
    return null;
  }
  const s = result.signal;
  return {
    action: 'ENTRY',
    type: s.spreadType === 'BULL_PUT' ? 'PUT' : 'CALL',
    underlying: symbol,
    strike: s.shortStrike, // legacy field, executor uses signal.shortStrike/longStrike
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
    stopLossPct: 0.30, // SL is 30% of premium paid = 2x credit
    targetPct: 0.50,   // TP is 50% of credit captured
  };
}

export async function POST() {
  const cycleStart = new Date().toISOString();
  const log: any[] = [];

  try {
    const indianOpen = isIndianMarketOpen();
    const market = await fetchMarketData(indianOpen);
    const vix = await fetchIndiaVix();

    // Loud failure during Indian trading hours = a real data outage worth
    // alerting on (cron logs the 500). Off-hours with no data -> skip quietly
    // so a weekend BTC outage doesn't storm the cron log every 5 min.
    if (indianOpen && !market.nifty && !market.banknifty && !market.btcusd) {
      throw new Error('all market sources down during trading hours (indmoney + delta)');
    }
    if (!indianOpen && !market.btcusd) {
      return NextResponse.json({
        cycle: 'skipped', reason: 'indian market closed and BTC data unavailable',
        cycleStart, market, log,
      });
    }

    // Real daily OHLC -> regime indicators + close series for RV. Fetched once
    // per index only while the Indian session is open; null on fetch failure.
    const niftyInd = (indianOpen && market.nifty) ? await loadIndIndexIndicators('NIFTY') : null;
    const bankniftyInd = (indianOpen && market.banknifty) ? await loadIndIndexIndicators('BANKNIFTY') : null;

    // ============ HANSAL: NIFTY (credit spread 5d 0.45 delta) ============
    if (indianOpen && market.nifty) {
      if (!niftyInd?.closes) {
        // No real OHLC -> SKIP the credit signal rather than feed synthetic
        // (sine-wave) closes into the RV/IV calc, which produced garbage signals.
        log.push({ agent: 'hansal', symbol: 'NIFTY', skipped: 'no OHLC (yahoo fetch failed) — credit signal skipped' });
      } else {
        const raw = buildCreditSpreadSignal('NIFTY', market.nifty.spot, vix, niftyInd.closes);
        const indicators = { adx: niftyInd.adx, rsi: niftyInd.rsi, priceVs200ma: niftyInd.priceVs200ma, vix };
        log.push({ agent: 'hansal', symbol: 'NIFTY', vix, indicators });
        if (raw) {
          const gated = await gateSignal('hansal', 'indian', raw, market.nifty.spot, indicators);
          log[log.length - 1].gated = gated;
          if (gated.decision === 'ENTRY') {
            const result = placePaperTrade({ agent: 'nifty', signal: raw, gated, spotPrice: market.nifty.spot });
            log[log.length - 1].execution = result;
          }
        }
      }
      // Tick existing positions against current spot regardless (open-position
      // management doesn't need OHLC).
      const tick = tickPositions('nifty', market.nifty.spot, market.nifty.spot * 0.005);
      if (log.length) log[log.length - 1].tick = { closed: tick.closed, pnl: tick.pnl, details: tick.details };
    }

    // ============ HANSAL: BANKNIFTY (credit spread 5d 0.45 delta, primary) ============
    if (indianOpen && market.banknifty) {
      if (!bankniftyInd?.closes) {
        log.push({ agent: 'hansal', symbol: 'BANKNIFTY', skipped: 'no OHLC (yahoo fetch failed) — credit signal skipped' });
      } else {
        const raw = buildCreditSpreadSignal('BANKNIFTY', market.banknifty.spot, vix, bankniftyInd.closes);
        const indicators = { adx: bankniftyInd.adx, rsi: bankniftyInd.rsi, priceVs200ma: bankniftyInd.priceVs200ma, vix };
        log.push({ agent: 'hansal', symbol: 'BANKNIFTY', vix, indicators });
        if (raw) {
          const gated = await gateSignal('hansal', 'indian', raw, market.banknifty.spot, indicators);
          log[log.length - 1].gated = gated;
          if (gated.decision === 'ENTRY') {
            const result = placePaperTrade({ agent: 'banknifty', signal: raw, gated, spotPrice: market.banknifty.spot });
            log[log.length - 1].execution = result;
          }
        }
      }
      const tick = tickPositions('banknifty', market.banknifty.spot, market.banknifty.spot * 0.005);
      if (log.length) log[log.length - 1].tick = { closed: tick.closed, pnl: tick.pnl, details: tick.details };
    }

    // ============ RAHUL: BTCUSD ============
    if (market.btcusd) {
      const raw = buildRawSignal('BTCUSD', market.btcusd.spot, market.btcusd.change);
      const gated = await gateSignal('rahul', 'btcusd', raw, market.btcusd.spot);
      log.push({ agent: 'rahul', symbol: 'BTCUSD', gated });
      if (gated.decision === 'ENTRY') {
        const result = placePaperTrade({ agent: 'btcusd', signal: raw, gated, spotPrice: market.btcusd.spot });
        log[log.length - 1].execution = result;
      }
      const tick = tickPositions('btcusd', market.btcusd.spot);
      log[log.length - 1].tick = { closed: tick.closed, pnl: tick.pnl, details: tick.details };
    }

    return NextResponse.json({
      cycle: 'ok',
      cycleStart,
      cycleEnd: new Date().toISOString(),
      market,
      log,
    });
  } catch (err: any) {
    console.error('[run-cycle] error:', err);
    return NextResponse.json({ error: 'Cycle failed', message: err?.message, log }, { status: 500 });
  }
}

export async function GET() {
  return POST();
}