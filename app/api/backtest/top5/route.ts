import { NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

/**
 * GET /api/backtest/top5
 *
 * Returns the 5 best cost-aware strategy variants from the latest sweep.
 * "Best" = highest Sharpe ratio (post-cost).
 *
 * Reads from data/backtest/latest-sweep.json (the cost-aware tuning run
 * from 2026-06-20 04:44 UTC). Falls back gracefully if the file is missing.
 */
export async function GET() {
  try {
    const sweepPath = path.join(process.cwd(), 'data', 'backtest', 'latest-sweep.json');
    if (!existsSync(sweepPath)) {
      return NextResponse.json({
        error: 'No sweep data available. Run a cost-aware backtest first.',
        top5: [],
        totalVariants: 0,
      });
    }

    const sweep = JSON.parse(readFileSync(sweepPath, 'utf-8'));
    const allResults: any[] = sweep.results || [];

    // Only cost-aware variants (costPerTrade > 0) — pre-cost numbers are lies.
    const costAware = allResults.filter((r: any) => r?.params?.costPerTrade > 0);

    // Sort by Sharpe desc, then totalPnL desc as tiebreaker.
    const ranked = [...costAware].sort((a: any, b: any) => {
      const sa = Number(a?.metrics?.sharpe ?? -Infinity);
      const sb = Number(b?.metrics?.sharpe ?? -Infinity);
      if (sb !== sa) return sb - sa;
      return (Number(b?.metrics?.totalPnL ?? -Infinity) - Number(a?.metrics?.totalPnL ?? -Infinity));
    });

    const top5 = ranked.slice(0, 5).map((r: any, idx: number) => ({
      rank: idx + 1,
      variant: r.variant,
      instrument: r.instrument,
      params: r.params,
      metrics: r.metrics,
    }));

    return NextResponse.json({
      sweepId: sweep.sweepId,
      sweepAt: sweep.sweepAt,
      totalVariants: allResults.length,
      costAwareCount: costAware.length,
      top5,
      // Include a brief rationale for the #1 pick so users understand WHY it's top.
      rationale: top5[0]
        ? `Best post-cost Sharpe at ${top5[0].metrics.sharpe.toFixed(2)}. ${top5[0].params.riskPct * 100}% risk per trade, ${top5[0].params.numTrades > 0 ? Math.round(top5[0].params.numTrades) : '~'} trades over 60 days, PnL ₹${Math.round(top5[0].metrics.totalPnL).toLocaleString('en-IN')}.`
        : null,
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || 'Failed to load top 5', top5: [] },
      { status: 500 }
    );
  }
}
