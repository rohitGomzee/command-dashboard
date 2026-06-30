// Standalone BANKNIFTY credit spread sweep - bypasses Next.js route handler
// Run with: npx tsx scripts/credit-spread-bn-sweep.ts
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '../src/lib/backtest/data-source';
import { runCreditSpreadBacktest } from '../src/lib/backtest/credit-spread';

async function main() {
  console.log('[cs-bn-sweep] fetching BANKNIFTY 5m...');
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BANKNIFTY, '5m', '60d');
  console.log(`[cs-bn-sweep] got ${candles.length} bars`);

  const grid = {
    dteEntry: [3, 5, 7],
    delta: [0.40, 0.45, 0.50],
    stopMult: [1.0, 1.5],
    minCreditPct: [0.20],
    spreadWidth: [100],
  };

  const results: any[] = [];
  for (const dte of grid.dteEntry) {
    for (const delta of grid.delta) {
      for (const sm of grid.stopMult) {
        for (const mcp of grid.minCreditPct) {
          for (const sw of grid.spreadWidth) {
            const t0 = Date.now();
            const params = {
              dteEntry: dte, dteMin: 1, targetProfitPct: 0.50,
              stopLossMultiplier: sm, deltaTarget: delta, ivMultiplier: 1.2,
              spreadWidth: sw, minDaysBetweenTrades: 2, minCreditPct: mcp,
              costPerTrade: 20, lotSize: 30,
            };
            const result = runCreditSpreadBacktest(candles, params, 100, 'AUTO');
            const dt = Date.now() - t0;
            const m = result.metrics;
            console.log(`dte=${dte} d=${delta} sm=${sm} mcp=${mcp} sw=${sw} | ${dt}ms | trades=${m.numTrades} win=${(m.winRate*100).toFixed(1)}% pnl=Rs${m.totalPnL.toFixed(0)} sharpe=${m.sharpe.toFixed(2)}`);
            results.push({
              dte, delta, sm, mcp, sw,
              trades: m.numTrades,
              winRate: m.winRate,
              totalPnl: m.totalPnL,
              profitFactor: m.profitFactor,
              sharpe: m.sharpe,
              maxDD: m.maxDrawdown,
            });
          }
        }
      }
    }
  }

  results.sort((a, b) => {
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.totalPnl - a.totalPnl;
  });
  console.log('\n=== TOP 10 ===');
  for (const r of results.slice(0, 10)) {
    console.log(`DTE=${r.dte} Δ=${r.delta} SM=${r.sm} trades=${r.trades} WR=${(r.winRate*100).toFixed(1)}% PnL=Rs${r.totalPnl.toFixed(0)} PF=${r.profitFactor.toFixed(2)} Sharpe=${r.sharpe.toFixed(2)}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
