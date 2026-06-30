import { NextResponse } from 'next/server';
import { runFullBacktest } from '@/lib/backtest/orchestrator';
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '@/lib/backtest/data-source';
import { runBreakoutMomentum, DEFAULT_BREAKOUT_PARAMS, BreakoutParams } from '@/lib/backtest/breakout-momentum';
import { runRsiEmaBacktest, rsiEmaTpSweep, DEFAULT_PARAMS as RSI_EMA_DEFAULTS, RSIPairParams } from '@/lib/backtest/rsi-ema';
import { runOrbVwapBacktest, DEFAULT_ORB_PARAMS, OrbVwapParams } from '@/lib/backtest/orb-vwap';
import { runCreditSpreadBacktest, DEFAULT_CREDIT_PARAMS, CreditSpreadParams } from '@/lib/backtest/credit-spread';
import { runIronCondorBacktest, DEFAULT_IRON_CONDOR_PARAMS, IronCondorParams } from '@/lib/backtest/iron-condor';
import { runShortStrangleBacktest, DEFAULT_SHORT_STRANGLE_PARAMS, ShortStrangleParams } from '@/lib/backtest/short-strangle';
import { runIronButterflyBacktest, DEFAULT_IRON_BUTTERFLY_PARAMS, IronButterflyParams } from '@/lib/backtest/iron-butterfly';
import { runCalendarBacktest, DEFAULT_CALENDAR_PARAMS, CalendarParams } from '@/lib/backtest/calendar-spread';
import { runJadeLizardBacktest, DEFAULT_JADE_LIZARD_PARAMS, JadeLizardParams } from '@/lib/backtest/jade-lizard';
import { runRatioSpreadBacktest, DEFAULT_RATIO_PARAMS, RatioSpreadParams } from '@/lib/backtest/ratio-spread';
import { runFibonacciBacktest, runSMCStructureBacktest, runLiquiditySweepBacktest, runVolumeProfileBacktest, runFVGBacktest, runICTBacktest, runPriceActionBacktest } from '@/lib/backtest/smc-strategies';
import { resampleCandles } from '@/lib/backtest/data-source';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('mode') || 'full';
  const variant = url.searchParams.get('variant');

  try {
    if (mode === 'tune-breakout') {
      return await tuningSweep();
    }
    if (mode === 'rsi-ema-sweep') {
      return await rsiEmaTpSweepEndpoint();
    }
    if (mode === 'rsi-ema') {
      const tp = parseFloat(url.searchParams.get('tp') || '0.20');
      return await singleRsiEma(tp);
    }
    if (mode === 'orb-vwap') {
      const tp = parseFloat(url.searchParams.get('tp') || '0.50');
      const symbol = url.searchParams.get('symbol') || 'NIFTY';
      return await singleOrbVwap(tp, symbol);
    }
    if (mode === 'orb-vwap-sweep') {
      return await orbVwapTpSweep();
    }
    if (mode === 'breakout-rr') {
      const tp = parseFloat(url.searchParams.get('tp') || '0.50');
      const symbol = url.searchParams.get('symbol') || 'BANKNIFTY';
      return await breakoutRr(tp, symbol);
    }
    if (mode === 'breakout-rr-sweep') {
      return await breakoutRrSweep();
    }
    if (mode === 'rsi-ema-reversal') {
      const tp = parseFloat(url.searchParams.get('tp') || '0.50');
      return await rsiEmaReversal(tp);
    }
    if (mode === 'grand-comparison') {
      return await grandComparison();
    }
    if (mode === 'credit-spread') {
      const delta = parseFloat(url.searchParams.get('delta') || '0.20');
      const symbol = url.searchParams.get('symbol') || 'NIFTY';
      return await singleCreditSpread(delta, symbol);
    }
    if (mode === 'credit-spread-sweep') {
      return await creditSpreadSweep();
    }
    if (mode === 'iron-condor-sweep') {
      return await ironCondorSweep();
    }
    if (mode === 'short-strangle-sweep') {
      return await shortStrangleSweep();
    }
    if (mode === 'iron-butterfly-sweep') {
      return await ironButterflySweep();
    }
    if (mode === 'option-sellers-grand') {
      return await optionSellersGrand();
    }
    if (mode === 'calendar-sweep') {
      return await calendarSweep();
    }
    if (mode === 'jade-lizard-sweep') {
      return await jadeLizardSweep();
    }
    if (mode === 'ratio-sweep') {
      return await ratioSweep();
    }
    if (mode === 'multi-window') {
      return await multiWindowValidation();
    }
    if (mode === 'variant' && variant) {
      return await singleVariant(variant);
    }
    if (mode === 'smc-grand') {
      return await smcGrandComparison();
    }
    if (mode === 'smc-btc') {
      return await smcBtcComparison();
    }
    if (mode === 'smc-btc-sweep') {
      return await smcBtcSweep();
    }
    if (mode === 'fib-btc-sweep') {
      return await fibBtcSweep();
    }
    if (mode === 'credit-spread-bn-sweep') {
      // NOTE: Route handler version is too slow for big grids (>5min).
      // Use the standalone script: scripts/credit-spread-bn-sweep.ts
      return NextResponse.json({
        error: 'Route handler disabled - too slow. Run scripts/credit-spread-bn-sweep.ts directly via tsx.',
        fallback: 'Use mode=credit-spread-sweep with single-config params for live testing.',
      }, { status: 501 });
    }
    // Default full run
    const result = await runFullBacktest();
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'backtest failed', stack: e?.stack }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    if (body.mode === 'tune-breakout') {
      return NextResponse.json(await tuningSweep());
    }
    if (body.mode === 'variant' && body.variant) {
      const override = VARIANTS[body.variant as keyof typeof VARIANTS];
      if (!override) return NextResponse.json({ error: 'unknown variant' }, { status: 400 });
      const result = await runFullBacktest({ breakoutOverride: override });
      return NextResponse.json(result);
    }
    const result = await runFullBacktest(body.breakoutOverride ? { breakoutOverride: body.breakoutOverride } : undefined);
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'failed', stack: e?.stack }, { status: 500 });
  }
}

// Pre-built variants. Each targets a specific hypothesis.
export const VARIANTS: Record<string, Partial<BreakoutParams>> = {
  // 0. Baseline (current winner)
  'v0-baseline': {},
  // 1. Tighter RSI - only super-strong momentum (Sharpe 3.32 - the new winner)
  'v1-rsi-60': { rsiThreshold: 60 },
  // 2. Wider lookback - bigger range, fewer signals
  'v2-lookback-24': { lookback: 24 },
  // 3. Better R:R (1:3 instead of 1:2)
  'v3-rr-1to3': { stopLossPct: 0.0035, takeProfitPct: 0.0105 },
  // 4. EMA200 trend filter - only trade with the trend
  'v4-ema200': { trendFilter: 'ema200' },
  // 5. MACD confirmation instead of RSI
  'v5-macd': { momentumType: 'macd' },
  // 6. Cooldown 12 bars (1 hour between trades)
  'v6-cooldown-12': { minBarsBetween: 12 },
  // 7. Combo: EMA200 + tighter RSI + cooldown + 1:3 R:R + costs
  'v7-quality-only': { trendFilter: 'ema200', rsiThreshold: 60, minBarsBetween: 12, stopLossPct: 0.0035, takeProfitPct: 0.0105, costPerTrade: 20 },
  // 8. Even tighter: EMA200 + ADX >= 25 + 24-bar cooldown + costs
  'v8-premium': { trendFilter: 'adx', adxMin: 25, rsiThreshold: 60, minBarsBetween: 24, stopLossPct: 0.005, takeProfitPct: 0.015, costPerTrade: 20 },
  // 9. WINNER + costs deducted (honest post-fee view)
  'v9-rsi-60-cost': { rsiThreshold: 60, costPerTrade: 20 },
  // 10. WINNER + cooldown to cut trade count (reduces fee drag)
  'v10-rsi-60-cool6': { rsiThreshold: 60, minBarsBetween: 6, costPerTrade: 20 },
  // 11. WINNER + cool12 - cuts ~30% of trades, less fee drag
  'v11-rsi-60-cool12': { rsiThreshold: 60, minBarsBetween: 12, costPerTrade: 20 },
  // 12. WINNER + cool24 + better R:R
  'v12-rsi-60-cool24-rr': { rsiThreshold: 60, minBarsBetween: 24, stopLossPct: 0.004, takeProfitPct: 0.012, costPerTrade: 20 },
  // 13. Aggressive: RSI 65 + MACD + cool12 + costs
  'v13-rsi65-macd-cool12': { rsiThreshold: 65, momentumType: 'macd', minBarsBetween: 12, costPerTrade: 20 },
  // 14. Conservative: EMA200 + RSI 60 + cool24 + costs (fewer trades, hopefully positive)
  'v14-ema200-rsi60-cool24': { trendFilter: 'ema200', rsiThreshold: 60, minBarsBetween: 24, costPerTrade: 20 },
  // 15. Baseline + costs deducted (the honest number)
  'v15-baseline-cost': { costPerTrade: 20 },
  // 16. Baseline with better R:R + costs
  'v16-rr-cost': { stopLossPct: 0.0035, takeProfitPct: 0.0105, costPerTrade: 20 },
  // 17. RSI 60 + cool 12 + costs (cuts trades by ~30%)
  'v17-rsi60-cool12-cost': { rsiThreshold: 60, minBarsBetween: 12, costPerTrade: 20 },
  // 18. RSI 60 + cool 24 + costs (cuts trades by ~50%)
  'v18-rsi60-cool24-cost': { rsiThreshold: 60, minBarsBetween: 24, costPerTrade: 20 },
};

async function singleVariant(variant: string) {
  const override = VARIANTS[variant as keyof typeof VARIANTS];
  if (!override) return NextResponse.json({ error: 'unknown variant', available: Object.keys(VARIANTS) }, { status: 400 });
  const result = await runFullBacktest({ breakoutOverride: override });
  return NextResponse.json({ ...result, variant, overrideApplied: override });
}

async function tuningSweep() {
  // Fetch NIFTY + BANKNIFTY + BTCUSD, run all variants on all instruments
  const [nifty, banknifty, btc] = await Promise.all([
    fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d'),
    fetchYahooOHLC(YAHOO_SYMBOLS.BANKNIFTY, '5m', '60d'),
    fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1d', '2y'),
  ]);
  const datasets = [
    { name: 'NIFTY-5m', candles: nifty, bars: nifty.length, source: 'yahoo:^NSEI/5m/60d' },
    { name: 'BANKNIFTY-5m', candles: banknifty, bars: banknifty.length, source: 'yahoo:^NSEBANK/5m/60d' },
    { name: 'BTCUSD-1d', candles: btc, bars: btc.length, source: 'yahoo:BTC-USD/1d/2y' },
  ];
  const sweepId = `sweep-${Date.now()}`;
  const sweepAt = new Date().toISOString();
  const results: Array<{ variant: string; instrument: string; metrics: any; params: any }> = [];
  for (const ds of datasets) {
    if (ds.candles.length < 100) continue;
    for (const [name, override] of Object.entries(VARIANTS)) {
      try {
        const params = { ...DEFAULT_BREAKOUT_PARAMS, ...override };
        const result = runBreakoutMomentum(ds.candles, params);
        results.push({ variant: name, instrument: ds.name, params, metrics: result.metrics });
      } catch (e: any) {
        results.push({ variant: name, instrument: ds.name, params: override, metrics: { error: e?.message } as any });
      }
    }
  }
  // Sort by net P&L (most relevant) - cost-aware ranking
  results.sort((a, b) => (b.metrics?.totalPnL ?? -99999) - (a.metrics?.totalPnL ?? -99999));

  const out = { sweepId, sweepAt, instruments: datasets.reduce((acc, ds) => ({ ...acc, [ds.name]: { bars: ds.bars, source: ds.source } }), {}), results };

  const dir = path.join(process.cwd(), 'data', 'backtest');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${sweepId}.json`), JSON.stringify(out, null, 2));
  writeFileSync(path.join(dir, 'latest-sweep.json'), JSON.stringify(out, null, 2));
  return NextResponse.json(out);
}

async function rsiEmaTpSweepEndpoint() {
  // Test the proven Hansal strategy with multiple TP levels to find the sweet spot
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient NIFTY data' }, { status: 500 });
  const sweepResults = rsiEmaTpSweep(candles);
  const sweepId = `rsi-ema-sweep-${Date.now()}`;
  const sweepAt = new Date().toISOString();
  const out = {
    sweepId, sweepAt,
    instruments: { 'NIFTY-5m': { bars: candles.length, source: 'yahoo:^NSEI/5m/60d' } },
    strategy: 'RSI(14) + EMA(9/21) crossover, 35% SL, REVERSAL exit on opposite signal',
    results: sweepResults.map(s => ({
      tp: s.tp,
      trades: s.result.metrics.numTrades,
      wins: Math.round(s.result.metrics.winRate * s.result.metrics.numTrades),
      losses: s.result.metrics.numTrades - Math.round(s.result.metrics.winRate * s.result.metrics.numTrades),
      winRate: (s.result.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + s.result.metrics.totalPnL.toFixed(0),
      pf: s.result.metrics.profitFactor.toFixed(2),
      sharpe: s.result.metrics.sharpe.toFixed(2),
    })),
  };
  const dir = path.join(process.cwd(), 'data', 'backtest');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${sweepId}.json`), JSON.stringify(out, null, 2));
  return NextResponse.json(out);
}

async function singleRsiEma(tp: number) {
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  const params: RSIPairParams = { ...RSI_EMA_DEFAULTS, takeProfitPct: tp };
  const result = runRsiEmaBacktest(candles, params);
  return NextResponse.json({
    tp,
    instrument: 'NIFTY-5m',
    bars: candles.length,
    metrics: result.metrics,
    sampleTrades: result.trades.slice(0, 5),
  });
}

async function singleOrbVwap(tp: number, symbol: string = 'NIFTY') {
  const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
  const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
  const params: OrbVwapParams = { ...DEFAULT_ORB_PARAMS, takeProfitPct: tp };
  const result = runOrbVwapBacktest(candles, params, strikeInterval);
  return NextResponse.json({
    tp,
    symbol,
    instrument: `${symbol}-5m`,
    bars: candles.length,
    metrics: result.metrics,
    sampleTrades: result.trades.slice(0, 5),
  });
}

async function orbVwapTpSweep() {
  const out: any = { strategy: 'ORB + VWAP pullback, 30% SL, 5h time stop, 3 PM EOD', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const tps = [0.20, 0.30, 0.40, 0.50, 0.60, 0.80, 1.00];
    const results = tps.map(tp => {
      const r = runOrbVwapBacktest(candles, { ...DEFAULT_ORB_PARAMS, takeProfitPct: tp }, strikeInterval);
      return {
        tp,
        trades: r.metrics.numTrades,
        wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
        losses: r.metrics.numTrades - Math.round(r.metrics.winRate * r.metrics.numTrades),
        winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
        totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
        pf: r.metrics.profitFactor.toFixed(2),
        sharpe: r.metrics.sharpe.toFixed(2),
      };
    });
    out.results.push({ symbol, bars: candles.length, results });
  }
  return NextResponse.json(out);
}

async function breakoutRr(tp: number, symbol: string = 'BANKNIFTY') {
  const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
  const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  const params: BreakoutParams = {
    ...DEFAULT_BREAKOUT_PARAMS,
    takeProfitPct: tp,
    costPerTrade: 20,
  };
  const result = runBreakoutMomentum(candles, params);
  return NextResponse.json({
    tp,
    symbol,
    instrument: `${symbol}-5m`,
    bars: candles.length,
    metrics: result.metrics,
    sampleTrades: result.trades.slice(0, 5),
  });
}

async function breakoutRrSweep() {
  const out: any = { strategy: 'Breakout v16-rr-cost: 12-bar lookback, RSI 55, R:R varied, Rs 20/side cost', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const tps = [0.20, 0.30, 0.40, 0.50, 0.60, 0.80, 1.00];
    const sls = [0.005, 0.007, 0.01, 0.015];
    const results: any[] = [];
    for (const tp of tps) {
      for (const sl of sls) {
        const r = runBreakoutMomentum(candles, {
          ...DEFAULT_BREAKOUT_PARAMS,
          takeProfitPct: tp,
          stopLossPct: sl,
          costPerTrade: 20,
        });
        results.push({
          tp, sl,
          rr: (tp / sl).toFixed(1),
          trades: r.metrics.numTrades,
          wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
          winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
          totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
          pf: r.metrics.profitFactor.toFixed(2),
          sharpe: r.metrics.sharpe.toFixed(2),
        });
      }
    }
    results.sort((a, b) => b.sharpe - a.sharpe);
    out.results.push({ symbol, bars: candles.length, top10: results.slice(0, 10) });
  }
  return NextResponse.json(out);
}

async function rsiEmaReversal(tp: number) {
  // RSI+EMA with REVERSAL exit only (no TP/SL hard cuts)
  // This matches the old bot's actual behavior
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  // Test with very wide TP/SL so REVERSAL is the primary exit
  const params: RSIPairParams = { ...RSI_EMA_DEFAULTS, takeProfitPct: tp, stopLossPct: 0.99, costPerTrade: 20 };
  const result = runRsiEmaBacktest(candles, params);
  return NextResponse.json({
    tp,
    strategy: 'RSI+EMA with REVERSAL exit (SL never hits because set to 99%)',
    instrument: 'NIFTY-5m',
    bars: candles.length,
    metrics: result.metrics,
    sampleTrades: result.trades.slice(0, 5),
  });
}

async function grandComparison() {
  // Run all 3 strategies on NIFTY + BANKNIFTY at their best TP, return comparison
  const out: any = { strategy: 'Grand comparison - 3 strategies x 2 instruments x best TP', results: [] };
  const tps = { breakout: 0.50, orb: 0.50, rsi: 0.50 };

  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;

    // Breakout
    const bo = runBreakoutMomentum(candles, {
      ...DEFAULT_BREAKOUT_PARAMS,
      takeProfitPct: tps.breakout,
      stopLossPct: 0.007,
      costPerTrade: 20,
    });
    out.results.push({
      symbol,
      strategy: 'Breakout v16-rr',
      ...bo.metrics,
      totalPnl: bo.metrics.totalPnL,
      finalEquity: bo.metrics.finalEquity,
    });

    // ORB+VWAP
    const orb = runOrbVwapBacktest(candles, { ...DEFAULT_ORB_PARAMS, takeProfitPct: tps.orb }, strikeInterval);
    out.results.push({
      symbol,
      strategy: 'ORB+VWAP',
      ...orb.metrics,
      totalPnl: orb.metrics.totalPnL,
      finalEquity: orb.metrics.finalEquity,
    });

    // RSI+EMA
    const rsi = runRsiEmaBacktest(candles, { ...RSI_EMA_DEFAULTS, takeProfitPct: tps.rsi, costPerTrade: 20 });
    out.results.push({
      symbol,
      strategy: 'RSI+EMA',
      ...rsi.metrics,
      totalPnl: rsi.metrics.totalPnL,
      finalEquity: rsi.metrics.finalEquity,
    });

    // Credit spread (delta 0.40 - 60% prob ITM, balanced)
    const cs = runCreditSpreadBacktest(candles, { ...DEFAULT_CREDIT_PARAMS, deltaTarget: 0.40, stopLossMultiplier: 1.5 }, strikeInterval, 'AUTO');
    out.results.push({
      symbol,
      strategy: 'Credit Spread 0.40 delta',
      ...cs.metrics,
      totalPnl: cs.metrics.totalPnL,
      finalEquity: cs.metrics.finalEquity,
    });
  }

  // Sort by PnL
  out.results.sort((a: any, b: any) => b.totalPnL - a.totalPnL);
  out.results = out.results.map((r: any) => ({
    ...r,
    winRate: (r.winRate * 100).toFixed(1) + '%',
    totalPnl: 'Rs ' + r.totalPnL.toFixed(0),
    profitFactor: r.profitFactor.toFixed(2),
    sharpe: r.sharpe.toFixed(2),
  }));

  return NextResponse.json(out);
}

async function singleCreditSpread(delta: number, symbol: string = 'NIFTY') {
  const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
  const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
  const params: CreditSpreadParams = { ...DEFAULT_CREDIT_PARAMS, deltaTarget: delta };
  const result = runCreditSpreadBacktest(candles, params, strikeInterval, 'AUTO');
  return NextResponse.json({
    delta,
    symbol,
    instrument: `${symbol}-5m`,
    bars: candles.length,
    metrics: result.metrics,
    sampleTrades: result.trades.slice(0, 5),
  });
}

async function creditSpreadSweep() {
  const out: any = { strategy: 'Credit Spread - sweep DTE + delta + stop multipliers', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const dtes = [3, 5, 7];
    const deltas = [0.30, 0.35, 0.40, 0.45, 0.50];
    const results: any[] = [];
    for (const dte of dtes) {
      for (const delta of deltas) {
        const r = runCreditSpreadBacktest(candles, { ...DEFAULT_CREDIT_PARAMS, deltaTarget: delta, dteEntry: dte, dteMin: 1, stopLossMultiplier: 1.5 }, strikeInterval, 'AUTO');
        results.push({
          dte, delta,
          trades: r.metrics.numTrades,
          wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
          losses: r.metrics.numTrades - Math.round(r.metrics.winRate * r.metrics.numTrades),
          winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
          totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
          pf: r.metrics.profitFactor.toFixed(2),
          sharpe: r.metrics.sharpe.toFixed(2),
        });
      }
    }
    results.sort((a, b) => b.sharpe - a.sharpe);
    out.results.push({ symbol, bars: candles.length, top15: results.slice(0, 15) });
  }
  return NextResponse.json(out);
}

async function ironCondorSweep() {
  const out: any = { strategy: 'Iron Condor - both sides defined risk, max win at expiry if range holds', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const dtes = [3, 5, 7];
    const deltas = [0.10, 0.15, 0.20, 0.25];
    const results: any[] = [];
    for (const dte of dtes) {
      for (const delta of deltas) {
        const r = runIronCondorBacktest(candles, { ...DEFAULT_IRON_CONDOR_PARAMS, dteEntry: dte, putDelta: delta, callDelta: delta, stopLossMultiplier: 2.0 }, strikeInterval);
        results.push({
          dte, delta,
          trades: r.metrics.numTrades,
          wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
          losses: r.metrics.numTrades - Math.round(r.metrics.winRate * r.metrics.numTrades),
          winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
          totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
          pf: r.metrics.profitFactor.toFixed(2),
          sharpe: r.metrics.sharpe.toFixed(2),
        });
      }
    }
    results.sort((a, b) => b.sharpe - a.sharpe);
    out.results.push({ symbol, bars: candles.length, top12: results.slice(0, 12) });
  }
  return NextResponse.json(out);
}

async function shortStrangleSweep() {
  const out: any = { strategy: 'Short Strangle - naked OTM put+call, high win rate but tail risk', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const dtes = [3, 5, 7];
    const deltas = [0.10, 0.15, 0.20, 0.25, 0.30];
    const results: any[] = [];
    for (const dte of dtes) {
      for (const delta of deltas) {
        const r = runShortStrangleBacktest(candles, { ...DEFAULT_SHORT_STRANGLE_PARAMS, dteEntry: dte, putDelta: delta, callDelta: delta, stopLossPct: 2.0 }, strikeInterval);
        results.push({
          dte, delta,
          trades: r.metrics.numTrades,
          wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
          losses: r.metrics.numTrades - Math.round(r.metrics.winRate * r.metrics.numTrades),
          winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
          totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
          pf: r.metrics.profitFactor.toFixed(2),
          sharpe: r.metrics.sharpe.toFixed(2),
        });
      }
    }
    results.sort((a, b) => b.sharpe - a.sharpe);
    out.results.push({ symbol, bars: candles.length, top12: results.slice(0, 12) });
  }
  return NextResponse.json(out);
}

async function ironButterflySweep() {
  const out: any = { strategy: 'Iron Butterfly - sell ATM straddle + wings, capped profit, very high win rate', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const dtes = [3, 5, 7];
    const wings = [100, 200, 300, 400];
    const results: any[] = [];
    for (const dte of dtes) {
      for (const wing of wings) {
        const r = runIronButterflyBacktest(candles, { ...DEFAULT_IRON_BUTTERFLY_PARAMS, dteEntry: dte, wingWidth: wing, stopLossMultiplier: 2.0 }, strikeInterval);
        results.push({
          dte, wing,
          trades: r.metrics.numTrades,
          wins: Math.round(r.metrics.winRate * r.metrics.numTrades),
          losses: r.metrics.numTrades - Math.round(r.metrics.winRate * r.metrics.numTrades),
          winRate: (r.metrics.winRate * 100).toFixed(1) + '%',
          totalPnl: 'Rs ' + r.metrics.totalPnL.toFixed(0),
          pf: r.metrics.profitFactor.toFixed(2),
          sharpe: r.metrics.sharpe.toFixed(2),
        });
      }
    }
    results.sort((a, b) => b.sharpe - a.sharpe);
    out.results.push({ symbol, bars: candles.length, top12: results.slice(0, 12) });
  }
  return NextResponse.json(out);
}

async function optionSellersGrand() {
  const out: any = { strategy: 'Option Sellers Grand Comparison - 4 strategies x 2 instruments', results: [] };
  for (const symbol of ['NIFTY', 'BANKNIFTY']) {
    const yahooSymbol = symbol === 'BANKNIFTY' ? YAHOO_SYMBOLS.BANKNIFTY : YAHOO_SYMBOLS.NIFTY;
    const candles = await fetchYahooOHLC(yahooSymbol, '5m', '60d');
    if (candles.length < 200) continue;
    const strikeInterval = symbol === 'BANKNIFTY' ? 100 : 50;
    const lotSize = symbol === 'BANKNIFTY' ? 30 : 75;

    // Credit Spread (best 0.45 delta, 5 DTE)
    const cs = runCreditSpreadBacktest(candles, { ...DEFAULT_CREDIT_PARAMS, deltaTarget: 0.45, dteEntry: 5, dteMin: 1, stopLossMultiplier: 1.5 }, strikeInterval, 'AUTO');
    out.results.push({
      symbol, strategy: 'Credit Spread 5d 0.45 delta',
      trades: cs.metrics.numTrades, winRate: (cs.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + cs.metrics.totalPnL.toFixed(0), pf: cs.metrics.profitFactor.toFixed(2),
      sharpe: cs.metrics.sharpe.toFixed(2), maxDD: 'Rs ' + cs.metrics.maxDrawdown.toFixed(0),
    });

    // Iron Condor (best 0.15 delta, 5 DTE)
    const ic = runIronCondorBacktest(candles, { ...DEFAULT_IRON_CONDOR_PARAMS, dteEntry: 5, putDelta: 0.15, callDelta: 0.15, stopLossMultiplier: 2.0 }, strikeInterval);
    out.results.push({
      symbol, strategy: 'Iron Condor 5d 0.15 delta',
      trades: ic.metrics.numTrades, winRate: (ic.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + ic.metrics.totalPnL.toFixed(0), pf: ic.metrics.profitFactor.toFixed(2),
      sharpe: ic.metrics.sharpe.toFixed(2), maxDD: 'Rs ' + ic.metrics.maxDrawdown.toFixed(0),
    });

    // Short Strangle (best 0.15 delta, 5 DTE)
    const ss = runShortStrangleBacktest(candles, { ...DEFAULT_SHORT_STRANGLE_PARAMS, dteEntry: 5, putDelta: 0.15, callDelta: 0.15, stopLossPct: 2.0 }, strikeInterval);
    out.results.push({
      symbol, strategy: 'Short Strangle 5d 0.15 delta',
      trades: ss.metrics.numTrades, winRate: (ss.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + ss.metrics.totalPnL.toFixed(0), pf: ss.metrics.profitFactor.toFixed(2),
      sharpe: ss.metrics.sharpe.toFixed(2), maxDD: 'Rs ' + ss.metrics.maxDrawdown.toFixed(0),
    });

    // Iron Butterfly (best wing=200, 5 DTE)
    const ib = runIronButterflyBacktest(candles, { ...DEFAULT_IRON_BUTTERFLY_PARAMS, dteEntry: 5, wingWidth: 200, stopLossMultiplier: 2.0 }, strikeInterval);
    out.results.push({
      symbol, strategy: 'Iron Butterfly 5d wing=200',
      trades: ib.metrics.numTrades, winRate: (ib.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + ib.metrics.totalPnL.toFixed(0), pf: ib.metrics.profitFactor.toFixed(2),
      sharpe: ib.metrics.sharpe.toFixed(2), maxDD: 'Rs ' + ib.metrics.maxDrawdown.toFixed(0),
    });

    // Also add ORB+VWAP for context
    const orb = runOrbVwapBacktest(candles, { ...DEFAULT_ORB_PARAMS, takeProfitPct: 0.50 }, strikeInterval);
    out.results.push({
      symbol, strategy: 'ORB+VWAP (directional)',
      trades: orb.metrics.numTrades, winRate: (orb.metrics.winRate * 100).toFixed(1) + '%',
      totalPnl: 'Rs ' + orb.metrics.totalPnL.toFixed(0), pf: orb.metrics.profitFactor.toFixed(2),
      sharpe: orb.metrics.sharpe.toFixed(2), maxDD: 'Rs ' + orb.metrics.maxDrawdown.toFixed(0),
    });
  }
  out.results.sort((a: any, b: any) => {
    const ap = parseFloat(a.totalPnl.replace(/[Rs, ]/g, ''));
    const bp = parseFloat(b.totalPnl.replace(/[Rs, ]/g, ''));
    return bp - ap;
  });
  return NextResponse.json(out);
}
async function smcGrandComparison() {
  // Run all 7 SMC/ICT strategies on BTCUSD 1h + NIFTY 5m + BANKNIFTY 5m
  const out: any = { strategy: 'SMC/ICT Grand Comparison - 7 strategies x 3 instruments', results: [] };
  const btc = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '60d');
  if (btc.length < 200) return NextResponse.json({ error: 'insufficient BTC data' }, { status: 500 });
  out.instruments = { 'BTCUSD-1h': { bars: btc.length, source: 'yahoo:BTC-USD/1h/60d' } };
  const nifty = await fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d');
  if (nifty.length > 200) out.instruments['NIFTY-5m'] = { bars: nifty.length, source: 'yahoo:^NSEI/5m/60d' };
  const bn = await fetchYahooOHLC(YAHOO_SYMBOLS.BANKNIFTY, '5m', '60d');
  if (bn.length > 200) out.instruments['BANKNIFTY-5m'] = { bars: bn.length, source: 'yahoo:^NSEBANK/5m/60d' };

  const instruments = [
    { name: 'BTCUSD-1h', candles: btc },
    { name: 'NIFTY-5m', candles: nifty },
    { name: 'BANKNIFTY-5m', candles: bn },
  ];

  for (const inst of instruments) {
    if (inst.candles.length < 200) continue;
    out.results.push(runAndFormat('Fibonacci Retracement', inst.name, runFibonacciBacktest(inst.candles)));
    out.results.push(runAndFormat('SMC Structure (BOS/CHoCH)', inst.name, runSMCStructureBacktest(inst.candles)));
    out.results.push(runAndFormat('Liquidity Sweep', inst.name, runLiquiditySweepBacktest(inst.candles)));
    out.results.push(runAndFormat('Volume Profile (POC Magnet)', inst.name, runVolumeProfileBacktest(inst.candles)));
    out.results.push(runAndFormat('Fair Value Gap', inst.name, runFVGBacktest(inst.candles)));
    out.results.push(runAndFormat('ICT Kill Zone', inst.name, runICTBacktest(inst.candles)));
    out.results.push(runAndFormat('Price Action (Engulfing/Pin/Inside)', inst.name, runPriceActionBacktest(inst.candles)));
  }

  out.results.sort((a: any, b: any) => b.sharpe - a.sharpe);
  return NextResponse.json(out);
}

async function smcBtcComparison() {
  // BTCUSD 1h only - Rohit's primary interest
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient BTC data' }, { status: 500 });
  const out: any = { strategy: 'SMC/ICT on BTCUSD 1h (Rohit focus)', instrument: 'BTCUSD-1h', bars: candles.length, results: [] };
  out.results.push(runAndFormat('Fibonacci Retracement', 'BTCUSD-1h', runFibonacciBacktest(candles)));
  out.results.push(runAndFormat('SMC Structure (BOS/CHoCH)', 'BTCUSD-1h', runSMCStructureBacktest(candles)));
  out.results.push(runAndFormat('Liquidity Sweep', 'BTCUSD-1h', runLiquiditySweepBacktest(candles)));
  out.results.push(runAndFormat('Volume Profile (POC Magnet)', 'BTCUSD-1h', runVolumeProfileBacktest(candles)));
  out.results.push(runAndFormat('Fair Value Gap', 'BTCUSD-1h', runFVGBacktest(candles)));
  out.results.push(runAndFormat('ICT Kill Zone (NY session)', 'BTCUSD-1h', runICTBacktest(candles)));
  out.results.push(runAndFormat('Price Action', 'BTCUSD-1h', runPriceActionBacktest(candles)));
  out.results.sort((a: any, b: any) => b.sharpe - a.sharpe);
  return NextResponse.json(out);
}

async function smcBtcSweep() {
  // Tune SMC Structure on BTCUSD 1h: swingStrength, R:R, lookback, session filter
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient BTC data' }, { status: 500 });
  const out: any = { strategy: 'SMC Structure sweep on BTCUSD 1h (push 77% to 80%+)', instrument: 'BTCUSD-1h', bars: candles.length, results: [] };

  // Config grid
  const swingStrengths = [3, 5, 7, 10];
  const lookbacks = [20, 30, 50, 80];
  const rrs = [1.5, 2.0, 2.5, 3.0];
  const sessions: { name: string; hours: number[] }[] = [
    { name: 'all', hours: [] },
    { name: 'NY_only', hours: [13, 14, 15, 16, 17] },
    { name: 'London_only', hours: [8, 9, 10, 11] },
    { name: 'NY+London', hours: [8, 9, 10, 11, 13, 14, 15, 16, 17] },
  ];

  for (const ss of swingStrengths) {
    for (const lb of lookbacks) {
      for (const rr of rrs) {
        for (const sess of sessions) {
          const params = {
            swingStrength: ss, bosRiskReward: rr, chochRiskReward: rr * 1.5,
            requireVolumeConfirm: false, maxHoldBars: 24, costPerTrade: 20,
            bosOnly: true, sessionHours: sess.hours, lookbackSwings: lb,
          };
          const result = runSMCStructureBacktest(candles, params);
          out.results.push({
            swingStrength: ss, lookback: lb, rr, session: sess.name,
            trades: result.metrics.numTrades,
            winRate: (result.metrics.winRate * 100).toFixed(1) + '%',
            totalPnl: result.metrics.totalPnL.toFixed(0),
            pf: result.metrics.profitFactor === Infinity ? 'Inf' : result.metrics.profitFactor.toFixed(2),
            sharpe: result.metrics.sharpe.toFixed(2),
            maxDD: result.metrics.maxDrawdown.toFixed(0),
          });
        }
      }
    }
  }

  // Filter: must have >= 10 trades, then sort by Sharpe
  const filtered = out.results.filter((r: any) => r.trades >= 10);
  filtered.sort((a: any, b: any) => parseFloat(b.sharpe) - parseFloat(a.sharpe));
  out.results = filtered;
  out.top20 = filtered.slice(0, 20);
  return NextResponse.json(out);
}

async function creditSpreadBnSweep() {
  // BANKNIFTY 5m credit spread deep sweep
  // Goal: improve on 88.9% WR with 0.45 delta / 5 DTE (current best)
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BANKNIFTY, '5m', '60d');
  if (candles.length < 200) return NextResponse.json({ error: 'insufficient data' }, { status: 500 });
  const out: any = { strategy: 'BANKNIFTY 5m Credit Spread deep sweep', instrument: 'BANKNIFTY-5m', bars: candles.length, results: [] };

  const dtes = [3, 5, 7];
  const deltas = [0.40, 0.45, 0.50];
  const stopMultipliers = [1.0, 1.5];
  const minCreditPcts = [0.20];
  const spreadWidths = [100];

  for (const dte of dtes) {
    for (const delta of deltas) {
      for (const sm of stopMultipliers) {
        for (const mcp of minCreditPcts) {
          for (const sw of spreadWidths) {
            const params = {
              dteEntry: dte, dteMin: 1, targetProfitPct: 0.50,
              stopLossMultiplier: sm, deltaTarget: delta, ivMultiplier: 1.2,
              spreadWidth: sw, minDaysBetweenTrades: 2, minCreditPct: mcp,
              costPerTrade: 20, lotSize: 30,
            };
            const t0 = Date.now();
            const result = runCreditSpreadBacktest(candles, params, 100, 'AUTO');
            const dt = Date.now() - t0;
            if (dt > 500) console.log(`[cs-bn-sweep] dte=${dte} d=${delta} sm=${sm} mcp=${mcp} sw=${sw} took ${dt}ms`);
            out.results.push({
              dte, delta, stopMult: sm, minCreditPct: mcp, spreadWidth: sw,
              trades: result.metrics.numTrades,
              winRate: (result.metrics.winRate * 100).toFixed(1) + '%',
              totalPnl: 'Rs ' + result.metrics.totalPnL.toFixed(0),
              pf: result.metrics.profitFactor === Infinity ? 'Inf' : result.metrics.profitFactor.toFixed(2),
              sharpe: result.metrics.sharpe.toFixed(2),
              maxDD: 'Rs ' + result.metrics.maxDrawdown.toFixed(0),
            });
          }
        }
      }
    }
  }

  // Filter: trades >= 3, sort by win rate then PnL
  const filtered = out.results.filter((r: any) => r.trades >= 3);
  filtered.sort((a: any, b: any) => {
    const wrA = parseFloat(a.winRate);
    const wrB = parseFloat(b.winRate);
    if (wrB !== wrA) return wrB - wrA;
    const pnlA = parseFloat(a.totalPnl.replace(/[Rs, ]/g, ''));
    const pnlB = parseFloat(b.totalPnl.replace(/[Rs, ]/g, ''));
    return pnlB - pnlA;
  });
  out.results = filtered;
  out.top25 = filtered.slice(0, 25);
  out.totalConfigs = out.results.length;
  console.log(`[cs-bn-sweep] total ${out.results.length} valid configs`);
  return NextResponse.json(out);
}

async function fibBtcSweep() {
  // Fibonacci on BTCUSD 4h (resampled from 1h) and 1d
  // Goal: get more fib trades (1h was only 3) and 80%+ WR
  const candles1h = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '730d');
  const candles4h = resampleCandles(candles1h, 4);
  const candles1d = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1d', '5y');

  const datasets = [
    { name: 'BTCUSD-4h', candles: candles4h },
    { name: 'BTCUSD-1d', candles: candles1d },
  ];

  const out: any = { strategy: 'Fibonacci Retracement sweep on BTC (push 0 trades -> profitable)', datasets: {}, results: [] };

  for (const ds of datasets) {
    if (ds.candles.length < 200) continue;
    out.datasets[ds.name] = ds.candles.length;

    // Grid
    const swingStrengths = [5, 10, 15, 20];
    const minSwingPcts = [0.03, 0.05, 0.08, 0.12];
    const fibLevels = [0.5, 0.618, 0.786];
    const rrs = [1.5, 2.0, 3.0];
    const rejectionOptions = [true, false];

    for (const ss of swingStrengths) {
      for (const ms of minSwingPcts) {
        for (const fl of fibLevels) {
          for (const rr of rrs) {
            for (const rej of rejectionOptions) {
              const params = {
                swingStrength: ss, minSwingPct: ms, fibLevel: fl,
                requireRejection: rej, riskRewardRatio: rr,
                stopBufferPct: 0.01, maxHoldBars: Math.max(20, Math.floor(24 * 24 / 4)),
                costPerTrade: 20,
              };
              const result = runFibonacciBacktest(ds.candles, params);
              out.results.push({
                instrument: ds.name,
                swingStrength: ss, minSwingPct: (ms * 100).toFixed(0) + '%',
                fibLevel: fl, rr, requireRejection: rej,
                trades: result.metrics.numTrades,
                winRate: (result.metrics.winRate * 100).toFixed(1) + '%',
                totalPnl: result.metrics.totalPnL.toFixed(0),
                pf: result.metrics.profitFactor === Infinity ? 'Inf' : result.metrics.profitFactor.toFixed(2),
                sharpe: result.metrics.sharpe.toFixed(2),
                maxDD: result.metrics.maxDrawdown.toFixed(0),
              });
            }
          }
        }
      }
    }
  }

  // Filter trades >= 5, sort by Sharpe
  const filtered = out.results.filter((r: any) => r.trades >= 5);
  filtered.sort((a: any, b: any) => parseFloat(b.sharpe) - parseFloat(a.sharpe));
  out.results = filtered;
  out.top15 = filtered.slice(0, 15);
  return NextResponse.json(out);
}

function runAndFormat(strategyName: string, instrument: string, result: any) {
  return {
    strategy: strategyName,
    instrument,
    trades: result.metrics.numTrades,
    winRate: (result.metrics.winRate * 100).toFixed(1) + '%',
    totalPnl: result.metrics.totalPnL.toFixed(0),
    pf: result.metrics.profitFactor === Infinity ? 'Inf' : result.metrics.profitFactor.toFixed(2),
    sharpe: result.metrics.sharpe.toFixed(2),
    maxDD: result.metrics.maxDrawdown.toFixed(0),
    finalEquity: result.metrics.finalEquity.toFixed(0),
  };
}
