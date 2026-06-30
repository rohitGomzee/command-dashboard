// Multi-confluence signal sweep on BTCUSD 1h
import { fetchYahooOHLC, YAHOO_SYMBOLS } from '../src/lib/backtest/data-source';
import { runConfluenceBacktest, ConfluenceParams } from '../src/lib/backtest/confluence-strategy';

async function main() {
  console.log('[confluence-sweep] fetching BTCUSD 1h...');
  const candles = await fetchYahooOHLC(YAHOO_SYMBOLS.BTCUSD, '1h', '730d');
  console.log(`[confluence-sweep] got ${candles.length} bars`);

  const grid = {
    swingStrength: [3, 5, 7],
    fibMinSwingPct: [0.03, 0.05],
    fibLevel: [0.5, 0.618, 0.786],
    minSignals: [2, 3],
    rr: [2.0, 3.0],
    volConfirm: [false],
  };

  const results: any[] = [];
  for (const ss of grid.swingStrength) {
    for (const ms of grid.fibMinSwingPct) {
      for (const fl of grid.fibLevel) {
        for (const minsig of grid.minSignals) {
          for (const rr of grid.rr) {
            for (const vc of grid.volConfirm) {
              const params: ConfluenceParams = {
                swingStrength: ss, fibSwingStrength: ss * 2,
                fibMinSwingPct: ms, fibLevel: fl, minSignals: minsig,
                requireVolumeConfirm: vc, riskRewardRatio: rr,
                maxHoldBars: 24, costPerTrade: 20,
              };
              const result = runConfluenceBacktest(candles, params);
              const m = result.metrics;
              if (m.numTrades >= 3) {
                results.push({
                  ss, ms, fl, minsig, rr, vc,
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
  }

  results.sort((a, b) => {
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    return b.sharpe - a.sharpe;
  });

  console.log(`\n[confluence-sweep] ${results.length} valid configs (>=3 trades)`);
  console.log('\n=== TOP 20 (sorted by WR, then Sharpe) ===');
  for (const r of results.slice(0, 20)) {
    console.log(`SS=${r.ss} MS=${r.ms} Fib=${r.fl} minSig=${r.minsig} RR=${r.rr} VolConf=${r.vc} | trades=${r.trades} WR=${(r.winRate*100).toFixed(1)}% PnL=$${r.totalPnl.toFixed(0)} PF=${r.profitFactor === Infinity ? 'Inf' : r.profitFactor.toFixed(2)} Sharpe=${r.sharpe.toFixed(2)}`);
  }

  const eightyPlus = results.filter(r => r.winRate >= 0.80 && r.trades >= 5);
  console.log(`\n=== ${eightyPlus.length} configs hit 80%+ WR with >=5 trades ===`);
  for (const r of eightyPlus) {
    console.log(`SS=${r.ss} MS=${r.ms} Fib=${r.fl} minSig=${r.minsig} RR=${r.rr} VolConf=${r.vc} | trades=${r.trades} WR=${(r.winRate*100).toFixed(1)}% PnL=$${r.totalPnl.toFixed(0)} Sharpe=${r.sharpe.toFixed(2)}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
