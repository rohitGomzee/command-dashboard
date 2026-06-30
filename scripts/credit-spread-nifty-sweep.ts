// Standalone NIFTY credit spread sweep
// Goal: NIFTY maxes at 77.8% (0.50d, 7d). Find config that hits 80%+.
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '../src/lib/backtest/data-source';
import { runCreditSpreadBacktest } from '../src/lib/backtest/credit-spread';

async function main() {
  console.log('[cs-nifty-sweep] fetching NIFTY 5m...');
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.NIFTY, '5m', '60d');
  console.log(`[cs-nifty-sweep] got ${candles.length} bars`);

  const grid = {
    dteEntry: [5, 7, 10],
    delta: [0.40, 0.45, 0.50, 0.55],
    stopMult: [1.5, 2.0, 2.5],
    minCreditPct: [0.20, 0.25],
    spreadWidth: [50],
  };

  const results: any[] = [];
  for (const dte of grid.dteEntry) {
    for (const delta of grid.delta) {
      for (const sm of grid.stopMult) {
        for (const mcp of grid.minCreditPct) {
          for (const sw of grid.spreadWidth) {
            const params = {
              dteEntry: dte, dteMin: 1, targetProfitPct: 0.50,
              stopLossMultiplier: sm, deltaTarget: delta, ivMultiplier: 1.2,
              spreadWidth: sw, minDaysBetweenTrades: 2, minCreditPct: mcp,
              costPerTrade: 20, lotSize: 75, // NIFTY lot = 75
            };
            const result = runCreditSpreadBacktest(candles, params, 50, 'AUTO');
            const m = result.metrics;
            if (m.numTrades >= 3) {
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
  }

  results.sort((a, b) => {
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.sharpe - a.sharpe;
  });

  console.log(`\n[cs-nifty-sweep] ${results.length} valid configs (>=3 trades)`);
  console.log('\n=== TOP 20 (sorted by WR, then Sharpe) ===');
  for (const r of results.slice(0, 20)) {
    console.log(`DTE=${r.dte.toString().padStart(2)} Δ=${r.delta} SM=${r.sm} mcp=${r.mcp} sw=${r.spreadWidth} | trades=${r.trades} WR=${(r.winRate*100).toFixed(1)}% PnL=Rs${r.totalPnl.toFixed(0)} PF=${r.profitFactor === Infinity ? 'Inf' : r.profitFactor.toFixed(2)} Sharpe=${r.sharpe.toFixed(2)}`);
  }

  // Filter: 80%+ WR, >= 5 trades, positive PnL
  const eightyPlus = results.filter(r => r.winRate >= 0.80 && r.trades >= 5 && r.totalPnl > 0);
  console.log(`\n=== ${eightyPlus.length} configs hit 80%+ WR + positive PnL ===`);
  for (const r of eightyPlus) {
    console.log(`DTE=${r.dte} Δ=${r.delta} SM=${r.sm} mcp=${r.mcp} sw=${r.spreadWidth} | trades=${r.trades} WR=${(r.winRate*100).toFixed(1)}% PnL=Rs${r.totalPnl.toFixed(0)} Sharpe=${r.sharpe.toFixed(2)}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
