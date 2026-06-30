// Orchestrator: fetch real data, run all 4 signal bots + risk overlay, save results.
import { fetchYahooOHLC, YAHOO_SYMBOLS, Candle } from './data-source';
import { runBreakoutMomentum, DEFAULT_BREAKOUT_PARAMS } from './breakout-momentum';
import { runMeanReversion, DEFAULT_MEAN_REVERSION_PARAMS } from './mean-reversion';
import { runStatArb, DEFAULT_STAT_ARB_PARAMS } from './stat-arb';
import { runRLTrader, DEFAULT_RL_PARAMS } from './rl-trader';
import { runDeltaGammaRiskOverlay } from './delta-gamma';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';

export interface BacktestRunResult {
  runId: string;
  runAt: string;
  dataRange: { interval: string; range: string };
  instruments: Record<string, { source: string; bars: number }>;
  bots: Array<{
    bot: string;
    instrument: string;
    status: 'ok' | 'error';
    error?: string;
    result?: any;
  }>;
  summary: {
    bestBySharpe: string;
    bestByPnl: string;
    bestByWinRate: string;
  };
}

async function safeFetch(symbol: string, interval: string, range: string): Promise<{ candles: Candle[]; source: string }> {
  try {
    const candles = await fetchYahooOHLC(symbol, interval, range);
    return { candles, source: `yahoo:${symbol}/${interval}/${range}` };
  } catch (e: any) {
    return { candles: [], source: `failed: ${e?.message || 'unknown'}` };
  }
}

export async function runFullBacktest(opts?: { breakoutOverride?: any }): Promise<BacktestRunResult> {
  const runId = `bt-${Date.now()}`;
  const runAt = new Date().toISOString();
  console.log(`[backtest ${runId}] starting`);

  // Fetch data
  const [nifty5m, banknifty5m, btcDaily] = await Promise.all([
    safeFetch(YAHOO_SYMBOLS.NIFTY, '5m', '60d'),
    safeFetch(YAHOO_SYMBOLS.BANKNIFTY, '5m', '60d'),
    safeFetch(YAHOO_SYMBOLS.BTCUSD, '1d', '2y'),
  ]);

  const instruments: BacktestRunResult['instruments'] = {
    'NIFTY-5m': { source: nifty5m.source, bars: nifty5m.candles.length },
    'BANKNIFTY-5m': { source: banknifty5m.source, bars: banknifty5m.candles.length },
    'BTCUSD-1d': { source: btcDaily.source, bars: btcDaily.candles.length },
  };

  const bots: BacktestRunResult['bots'] = [];

  // 1. Breakout + Momentum on NIFTY 5-min
  if (nifty5m.candles.length > 50) {
    try {
      const breakoutParams = { ...DEFAULT_BREAKOUT_PARAMS, ...(opts?.breakoutOverride || {}) };
      const result = runBreakoutMomentum(nifty5m.candles, breakoutParams);
      bots.push({ bot: 'breakout-momentum', instrument: 'NIFTY-5m', status: 'ok', result: { ...result, equity: result.equity.filter((_, i) => i % 12 === 0) } });
    } catch (e: any) { bots.push({ bot: 'breakout-momentum', instrument: 'NIFTY-5m', status: 'error', error: e?.message }); }
  }

  // 2. Mean Reversion on BANKNIFTY 5-min
  if (banknifty5m.candles.length > 50) {
    try {
      const result = runMeanReversion(banknifty5m.candles, DEFAULT_MEAN_REVERSION_PARAMS);
      bots.push({ bot: 'mean-reversion', instrument: 'BANKNIFTY-5m', status: 'ok', result: { ...result, equity: result.equity.filter((_, i) => i % 12 === 0) } });
    } catch (e: any) { bots.push({ bot: 'mean-reversion', instrument: 'BANKNIFTY-5m', status: 'error', error: e?.message }); }
  }

  // 3. Stat Arb on NIFTY-BANKNIFTY pair
  if (nifty5m.candles.length > 50 && banknifty5m.candles.length > 50) {
    try {
      const result = runStatArb(nifty5m.candles, banknifty5m.candles, DEFAULT_STAT_ARB_PARAMS);
      bots.push({ bot: 'stat-arb', instrument: 'NIFTY-BANKNIFTY', status: 'ok', result: { ...result, equity: result.equity.filter((_, i) => i % 12 === 0) } });
    } catch (e: any) { bots.push({ bot: 'stat-arb', instrument: 'NIFTY-BANKNIFTY', status: 'error', error: e?.message }); }
  }

  // 4. RL Trader on BTCUSD daily
  if (btcDaily.candles.length > 30) {
    try {
      const result = runRLTrader(btcDaily.candles, DEFAULT_RL_PARAMS);
      bots.push({ bot: 'rl-trader', instrument: 'BTCUSD-1d', status: 'ok', result });
    } catch (e: any) { bots.push({ bot: 'rl-trader', instrument: 'BTCUSD-1d', status: 'error', error: e?.message }); }
  }

  // 5. Delta-Gamma risk overlay on NIFTY (uses the spot series, notional long straddle ATM)
  if (nifty5m.candles.length > 50) {
    try {
      const spotSeries = nifty5m.candles.map(c => c.close);
      const result = runDeltaGammaRiskOverlay(spotSeries, 'NIFTY', 0.15, 7);
      bots.push({ bot: 'delta-gamma-risk', instrument: 'NIFTY-5m', status: 'ok', result });
    } catch (e: any) { bots.push({ bot: 'delta-gamma-risk', instrument: 'NIFTY-5m', status: 'error', error: e?.message }); }
  }

  // Pick winners
  const okBots = bots.filter(b => b.status === 'ok' && b.result?.metrics);
  const bySharpe = [...okBots].sort((a, b) => (b.result.metrics.sharpe || 0) - (a.result.metrics.sharpe || 0))[0];
  const byPnl = [...okBots].sort((a, b) => (b.result.metrics.totalPnL || 0) - (a.result.metrics.totalPnL || 0))[0];
  const byWinRate = [...okBots].filter(b => b.result.metrics.numTrades >= 3).sort((a, b) => (b.result.metrics.winRate || 0) - (a.result.metrics.winRate || 0))[0];
  const summary = {
    bestBySharpe: bySharpe?.bot || 'none',
    bestByPnl: byPnl?.bot || 'none',
    bestByWinRate: byWinRate?.bot || 'none',
  };

  const output: BacktestRunResult = { runId, runAt, dataRange: { interval: '5m', range: '60d' }, instruments, bots, summary };

  // Persist
  const outDir = path.join(process.cwd(), 'data', 'backtest');
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `${runId}.json`), JSON.stringify(output, null, 2));
  writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(output, null, 2));
  console.log(`[backtest ${runId}] saved ${okBots.length}/${bots.length} bot results`);

  return output;
}