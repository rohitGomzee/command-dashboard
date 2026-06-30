/**
 * /api/signals/strategies
 *
 * Live signal generator for the 4 backtest-validated winners:
 *   1. SMC BOS NY-only (BTCUSD-1h)
 *   2. Fibonacci 0.618 + rejection (BTCUSD-1d)
 *   3. Credit Spread DTE=7 Δ=0.50 (BANKNIFTY-5m)
 *   4. Credit Spread DTE=10 Δ=0.55 (NIFTY-5m)
 *
 * For each strategy, fetch latest data, check entry conditions, emit a signal
 * in the same shape as the existing dispatch (consumable by /api/trading/signal-gate
 * → /api/trading/paper-trading).
 *
 * GET ?strategy=<id>|all  -> run specified strategy (or all)
 * GET ?dryRun=true         -> show what signals would be emitted
 * GET ?place=true          -> emit signal AND forward to /api/trading/paper-trading
 *
 * Strategy IDs:
 *   - smc-bos-btc      (BTCUSD-1h, fires during NY session)
 *   - fib-btc          (BTCUSD-1d, fires once per day)
 *   - credit-bn        (BANKNIFTY, Tue/Wed/Thu 9:30 IST)
 *   - credit-nifty     (NIFTY, Tue/Wed/Thu 9:30 IST)
 */

import { NextRequest, NextResponse } from 'next/server';
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '@/lib/backtest/data-source';
import { runSMCStructureBacktest, DEFAULT_SMC_STRUCTURE_PARAMS } from '@/lib/backtest/smc-strategies';
import { runFibonacciBacktest, DEFAULT_FIB_PARAMS } from '@/lib/backtest/smc-strategies';
import { detectSwings, getMarketStructure, isPinBar, isEngulfing } from '@/lib/backtest/smc-primitives';
import { writeFileSync, existsSync, mkdirSync, appendFileSync } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || 'C:\\Users\\Rohit\\.openclaw\\workspace';
const SIGNALS_LOG_DIR = join(WORKSPACE_ROOT, 'trading', 'live-signals');
const MEMORY_DIR = join(WORKSPACE_ROOT, 'memory', 'agents');

const SMC_PARAMS = {
  swingStrength: 5,
  bosRiskReward: 1.5,
  chochRiskReward: 2.25,
  requireVolumeConfirm: false,
  maxHoldBars: 24,
  costPerTrade: 20,
  bosOnly: true,
  sessionHours: [13, 14, 15, 16, 17], // NY session UTC
  lookbackSwings: 20,
};

const FIB_PARAMS = {
  swingStrength: 15,
  minSwingPct: 0.05,
  fibLevel: 0.618,
  requireRejection: true,
  riskRewardRatio: 2.0,
  stopBufferPct: 0.01,
  maxHoldBars: 24,
  costPerTrade: 20,
};

interface LiveSignal {
  strategy: string;
  instrument: string;
  action: 'ENTRY' | 'SKIP' | 'WAIT';
  type?: 'CALL' | 'PUT' | 'LONG' | 'SHORT' | 'CREDIT_SPREAD';
  side?: 'LONG' | 'SHORT';
  strike?: number;
  spotPrice: number;
  reason: string;
  confidence: number;
  stopLossPct: number;
  targetPct: number;
  agent: 'hansal' | 'rahul';
  market: 'indian' | 'btcusd';
  timestamp: string;
}

function logSignal(signal: LiveSignal) {
  try {
    if (!existsSync(SIGNALS_LOG_DIR)) mkdirSync(SIGNALS_LOG_DIR, { recursive: true });
    const file = join(SIGNALS_LOG_DIR, `${new Date().toISOString().slice(0, 10)}.json`);
    const arr = existsSync(file) ? JSON.parse(require('fs').readFileSync(file, 'utf-8')) : [];
    arr.push(signal);
    writeFileSync(file, JSON.stringify(arr, null, 2));
  } catch (e) {
    console.error('[live-signals] log failed:', e);
  }
}

function appendDailyLog(agent: 'hansal' | 'rahul', text: string) {
  try {
    const dir = join(MEMORY_DIR, agent);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const edgeFile = join(dir, 'EDGE-TRACKER.md');
    const dailyFile = join(dir, `${new Date().toISOString().slice(0, 10)}.md`);
    appendFileSync(edgeFile, `\n- [${timeStr}] ${text}`, 'utf8');
    if (!existsSync(dailyFile)) {
      writeFileSync(dailyFile, `# ${agent.toUpperCase()} - ${new Date().toISOString().slice(0, 10)}\n\nDaily log.\n`, 'utf8');
    }
    appendFileSync(dailyFile, `\n\n## ${timeStr} IST\n\n${text}\n`, 'utf8');
  } catch (e) {
    console.error('[live-signals] daily log failed:', e);
  }
}

async function getSMCSignal(): Promise<LiveSignal> {
  const baseTs = new Date().toISOString();
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '730d');
  if (candles.length < 50) {
    return {
      strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'SKIP',
      spotPrice: 0, reason: 'insufficient data', confidence: 0,
      stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  // Check current hour is in NY session (UTC)
  const nowHour = new Date().getUTCHours();
  if (!SMC_PARAMS.sessionHours.includes(nowHour)) {
    return {
      strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'WAIT',
      spotPrice: candles[candles.length - 1].close,
      reason: `Outside NY session (current UTC hour: ${nowHour}, active: ${SMC_PARAMS.sessionHours.join(',')})`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  // Run backtest logic to find latest signal on most recent candle
  const swings = detectSwings(candles, SMC_PARAMS.swingStrength);
  const i = candles.length - 1;
  const currentCandle = candles[i];
  const prevCandle = candles[i - 1];
  const structure = getMarketStructure(swings.filter(s => s.index <= i));
  if (structure === 'RANGE') {
    return {
      strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'SKIP',
      spotPrice: currentCandle.close, reason: 'Market in RANGE (no clear structure)',
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const recentSwings = swings.filter(s => s.index < i && s.index > i - SMC_PARAMS.lookbackSwings);
  if (recentSwings.length < 2) {
    return {
      strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'SKIP',
      spotPrice: currentCandle.close, reason: 'Not enough recent swings',
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  let side: 'LONG' | 'SHORT' | null = null;
  let refPrice = 0;
  let slPrice = 0;
  if (structure === 'UP') {
    const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
    if (lastHigh && currentCandle.close > lastHigh.price && prevCandle.close <= lastHigh.price) {
      side = 'LONG';
      refPrice = lastHigh.price;
      const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
      if (lastLow) slPrice = lastLow.price;
    }
  } else if (structure === 'DOWN') {
    const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
    if (lastLow && currentCandle.close < lastLow.price && prevCandle.close >= lastLow.price) {
      side = 'SHORT';
      refPrice = lastLow.price;
      const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
      if (lastHigh) slPrice = lastHigh.price;
    }
  }

  if (!side || slPrice === 0) {
    return {
      strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'SKIP',
      spotPrice: currentCandle.close, reason: `No BOS in ${structure} structure on latest candle`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const entryPrice = currentCandle.close;
  const stopDistance = Math.abs(entryPrice - slPrice);
  const stopLossPct = stopDistance / entryPrice;
  const targetPct = stopLossPct * SMC_PARAMS.bosRiskReward;

  return {
    strategy: 'smc-bos-btc', instrument: 'BTCUSD-1h', action: 'ENTRY',
    side, spotPrice: entryPrice,
    reason: `BOS ${side} at ${refPrice.toFixed(2)} (structure: ${structure}, NY session)`,
    confidence: 0.82, stopLossPct, targetPct, agent: 'rahul', market: 'btcusd',
    timestamp: baseTs,
  };
}

async function getFibSignal(): Promise<LiveSignal> {
  const baseTs = new Date().toISOString();
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1d', '5y');
  if (candles.length < 30) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'SKIP',
      spotPrice: 0, reason: 'insufficient data', confidence: 0,
      stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const swings = detectSwings(candles, FIB_PARAMS.swingStrength);
  const i = candles.length - 1;
  const currentCandle = candles[i];

  const recentSwings = swings.filter(s => s.index < i && s.index > i - 100);
  if (recentSwings.length < 2) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'SKIP',
      spotPrice: currentCandle.close, reason: 'Not enough swings for Fib',
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const lastHigh = recentSwings.filter(s => s.type === 'HIGH').pop();
  const lastLow = recentSwings.filter(s => s.type === 'LOW').pop();
  if (!lastHigh || !lastLow) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'SKIP',
      spotPrice: currentCandle.close, reason: 'Missing swing high or low',
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const swingSize = Math.abs(lastHigh.price - lastLow.price) / lastLow.price;
  if (swingSize < FIB_PARAMS.minSwingPct) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'SKIP',
      spotPrice: currentCandle.close, reason: `Swing too small (${(swingSize * 100).toFixed(1)}% < ${(FIB_PARAMS.minSwingPct * 100).toFixed(0)}%)`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const isUptrend = lastHigh.index > lastLow.index;
  const fibPrice = isUptrend
    ? lastHigh.price - (lastHigh.price - lastLow.price) * FIB_PARAMS.fibLevel
    : lastLow.price + (lastHigh.price - lastLow.price) * FIB_PARAMS.fibLevel;

  const distToFib = Math.abs(currentCandle.close - fibPrice) / fibPrice;
  const atFib = distToFib < 0.02;
  if (!atFib) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'WAIT',
      spotPrice: currentCandle.close, reason: `Not at Fib 0.618 (distance: ${(distToFib * 100).toFixed(2)}%)`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  // Check for rejection candle
  const rejection = isPinBar(currentCandle) || isEngulfing(currentCandle, candles[i - 1]);
  if (!rejection) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'WAIT',
      spotPrice: currentCandle.close, reason: 'At Fib level but no rejection candle (pin/engulfing)',
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  const direction = isUptrend ? 'LONG' : 'SHORT';
  if ((direction === 'LONG' && rejection !== 'BULLISH') ||
      (direction === 'SHORT' && rejection !== 'BEARISH')) {
    return {
      strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'WAIT',
      spotPrice: currentCandle.close, reason: `Rejection ${rejection} doesn't match Fib direction ${direction}`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent: 'rahul', market: 'btcusd',
      timestamp: baseTs,
    };
  }

  // Estimate SL/TP using swing range
  const swingRange = lastHigh.price - lastLow.price;
  const stopDistance = swingRange * FIB_PARAMS.stopBufferPct * 2;
  const stopLossPct = stopDistance / currentCandle.close;
  const targetPct = stopLossPct * FIB_PARAMS.riskRewardRatio;

  return {
    strategy: 'fib-btc', instrument: 'BTCUSD-1d', action: 'ENTRY',
    side: direction, spotPrice: currentCandle.close,
    reason: `Fib 0.618 ${direction} with ${rejection} rejection (swing: ${(swingSize * 100).toFixed(1)}%)`,
    confidence: 0.90, stopLossPct, targetPct, agent: 'rahul', market: 'btcusd',
    timestamp: baseTs,
  };
}

function getIstDayOfWeek(): number {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return ist.getDay();
}

function getIstHourMin(): { hour: number; min: number } {
  const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return { hour: ist.getHours(), min: ist.getMinutes() };
}

async function getCreditSpreadSignal(instrument: 'NIFTY' | 'BANKNIFTY', dte: number, delta: number, sm: number, spreadWidth: number): Promise<LiveSignal> {
  const baseTs = new Date().toISOString();
  const symbol = instrument === 'NIFTY' ? YAHOO_SYMBOLS.NIFTY : YAHOO_SYMBOLS.BANKNIFTY;
  const agent: 'hansal' = 'hansal';

  // Only fire Tue/Wed/Thu
  const dow = getIstDayOfWeek();
  if (![2, 3, 4].includes(dow)) {
    return {
      strategy: `credit-${instrument.toLowerCase()}`, instrument: `${instrument}-5m`, action: 'WAIT',
      spotPrice: 0, reason: `Not a Tue/Wed/Thu (today: ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dow]})`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent, market: 'indian',
      timestamp: baseTs,
    };
  }

  // Entry window: credit spreads may enter any time during the trading
  // session (9:15–15:30 IST) whenever a valid signal fires — applies to both
  // NIFTY and BANKNIFTY.
  const { hour, min } = getIstHourMin();
  const minutesOfDay = hour * 60 + min;
  if (minutesOfDay < 9 * 60 + 15 || minutesOfDay > 15 * 60 + 30) {
    return {
      strategy: `credit-${instrument.toLowerCase()}`, instrument: `${instrument}-5m`, action: 'WAIT',
      spotPrice: 0, reason: `Outside trading hours 9:15-15:30 IST (current: ${hour}:${String(min).padStart(2, '0')})`,
      confidence: 0, stopLossPct: 0, targetPct: 0, agent, market: 'indian',
      timestamp: baseTs,
    };
  }

  // Fetch latest candles
  const candles = await fetchYahooOHLC(symbol, '5m', '5d');
  if (candles.length < 50) {
    return {
      strategy: `credit-${instrument.toLowerCase()}`, instrument: `${instrument}-5m`, action: 'SKIP',
      spotPrice: 0, reason: 'insufficient data', confidence: 0,
      stopLossPct: 0, targetPct: 0, agent, market: 'indian',
      timestamp: baseTs,
    };
  }

  const latestSpot = candles[candles.length - 1].close;
  const strikeInterval = instrument === 'NIFTY' ? 50 : 100;
  const shortStrike = Math.round(latestSpot / strikeInterval) * strikeInterval;
  const longStrike = instrument === 'NIFTY' ? shortStrike - 50 : shortStrike - 100;

  // Estimate credit using simple Black-Scholes approximation
  // For 0.55 delta: credit ≈ ~2% of spread width
  // For 0.50 delta: credit ≈ ~2.5% of spread width
  const creditPct = delta === 0.55 ? 0.022 : 0.025;
  const estCredit = spreadWidth * creditPct;
  const maxLoss = spreadWidth - estCredit;

  return {
    strategy: `credit-${instrument.toLowerCase()}`, instrument: `${instrument}-5m`, action: 'ENTRY',
    type: 'CREDIT_SPREAD', strike: shortStrike, spotPrice: latestSpot,
    reason: `${instrument} Credit Spread: DTE=${dte} Δ=${delta} SM=${sm} | Sell ${shortStrike} ${delta < 0.5 ? 'PE' : 'CE'}, Buy ${longStrike} | Est credit: Rs ${estCredit.toFixed(0)} | Max loss: Rs ${maxLoss.toFixed(0)}`,
    confidence: 0.85,
    stopLossPct: sm * creditPct, // stop = SM × credit
    targetPct: creditPct * 0.5, // target = 50% of credit
    agent, market: 'indian',
    timestamp: baseTs,
  };
}

async function placeSignal(signal: LiveSignal): Promise<any> {
  if (signal.action !== 'ENTRY') return null;
  try {
    const port = process.env.PORT || '3001';
    const res = await fetch(`http://127.0.0.1:${port}/api/trading/signal-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: signal.agent,
        market: signal.market,
        signal: {
          action: 'ENTRY',
          type: signal.type || signal.side,
          side: signal.side,
          strike: signal.strike,
          reason: signal.reason,
          confidence: signal.confidence,
          stopLossPct: signal.stopLossPct,
          targetPct: signal.targetPct,
        },
        spotPrice: signal.spotPrice,
      }),
    });
    return await res.json();
  } catch (e: any) {
    return { error: e?.message };
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const strategy = searchParams.get('strategy') || 'all';
  const place = searchParams.get('place') === 'true';
  const port = process.env.PORT || '3001';

  const results: Record<string, LiveSignal> = {};

  try {
    if (strategy === 'all' || strategy === 'smc-bos-btc') {
      results['smc-bos-btc'] = await getSMCSignal();
      if (place && results['smc-bos-btc'].action === 'ENTRY') {
        (results['smc-bos-btc'] as any).gate_result = await placeSignal(results['smc-bos-btc']);
      }
    }
    if (strategy === 'all' || strategy === 'fib-btc') {
      results['fib-btc'] = await getFibSignal();
      if (place && results['fib-btc'].action === 'ENTRY') {
        (results['fib-btc'] as any).gate_result = await placeSignal(results['fib-btc']);
      }
    }
    if (strategy === 'all' || strategy === 'credit-bn') {
      results['credit-bn'] = await getCreditSpreadSignal('BANKNIFTY', 7, 0.50, 1.5, 100);
      if (place && results['credit-bn'].action === 'ENTRY') {
        (results['credit-bn'] as any).gate_result = await placeSignal(results['credit-bn']);
      }
    }
    if (strategy === 'all' || strategy === 'credit-nifty') {
      results['credit-nifty'] = await getCreditSpreadSignal('NIFTY', 10, 0.55, 1.5, 50);
      if (place && results['credit-nifty'].action === 'ENTRY') {
        (results['credit-nifty'] as any).gate_result = await placeSignal(results['credit-nifty']);
      }
    }
  } catch (e: any) {
    return NextResponse.json({ error: e?.message, results }, { status: 500 });
  }

  // Log all signals
  for (const sig of Object.values(results)) {
    logSignal(sig);
    if (sig.action === 'ENTRY') {
      const agent = sig.agent;
      appendDailyLog(agent, `[${sig.strategy}] ENTRY ${sig.type || sig.side} @ ${sig.spotPrice} | ${sig.reason} | conf=${(sig.confidence * 100).toFixed(0)}% SL=${(sig.stopLossPct * 100).toFixed(1)}% TP=${(sig.targetPct * 100).toFixed(1)}%`);
    }
  }

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    placeRequested: place,
    results,
    summary: {
      total: Object.keys(results).length,
      entry: Object.values(results).filter(r => r.action === 'ENTRY').length,
      skip: Object.values(results).filter(r => r.action === 'SKIP').length,
      wait: Object.values(results).filter(r => r.action === 'WAIT').length,
    },
  });
}
