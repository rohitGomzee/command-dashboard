'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Zap, TrendingUp, Activity, BarChart3, ChevronRight, Target, ShieldAlert, Loader2 } from 'lucide-react';
import { useLiveStrategies, LiveStrategySignal } from '@/lib/query-client';
import { cn } from '@/lib/utils';

const STRATEGY_META: Record<string, { name: string; icon: any; color: string; tag: string }> = {
  'smc-bos-btc': {
    name: 'SMC BOS NY',
    icon: TrendingUp,
    color: 'text-amber-400 border-amber-500/30 bg-amber-500/5',
    tag: 'BTC • 1h • NY session',
  },
  'fib-btc': {
    name: 'Fibonacci 0.618',
    icon: BarChart3,
    color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/5',
    tag: 'BTC • 1d • Daily',
  },
  'credit-nifty': {
    name: 'NIFTY Credit Spread',
    icon: Target,
    color: 'text-cyan-400 border-cyan-500/30 bg-cyan-500/5',
    tag: 'NIFTY • 5m • Tue/Wed/Thu',
  },
  'credit-banknifty': {
    name: 'BANKNIFTY Credit Spread',
    icon: Target,
    color: 'text-violet-400 border-violet-500/30 bg-violet-500/5',
    tag: 'BANKNIFTY • 5m • Tue/Wed/Thu',
  },
};

function actionBadge(action: LiveStrategySignal['action']) {
  if (action === 'ENTRY') {
    return <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono">ENTRY</Badge>;
  }
  if (action === 'SKIP') {
    return <Badge className="bg-red-500/15 text-red-300 border-red-500/30 px-2 py-0.5 text-[10px] font-mono">SKIP</Badge>;
  }
  return <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 px-2 py-0.5 text-[10px] font-mono">WAIT</Badge>;
}

function sideBadge(side?: string) {
  if (!side) return null;
  const isLong = side === 'LONG' || side === 'CALL';
  return (
    <Badge className={cn(
      "px-1.5 py-0 text-[9px] font-mono",
      isLong ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300"
    )}>
      {side}
    </Badge>
  );
}

export function LiveStrategySignals() {
  const q = useLiveStrategies(30_000); // 30s poll
  const [placingStrategy, setPlacingStrategy] = useState<string | null>(null);
  const [placeResults, setPlaceResults] = useState<Record<string, { ok: boolean; text: string }>>({});

  async function placeTrade(strategy: string) {
    setPlacingStrategy(strategy);
    try {
      const res = await fetch(`/api/signals/strategies?strategy=${strategy}&place=true`, { cache: 'no-store' });
      const data = await res.json();
      const sig = data?.results?.[strategy];
      const gate = sig?.gate_result;
      setPlaceResults(prev => ({
        ...prev,
        [strategy]: {
          ok: sig?.action === 'ENTRY' && (!gate || !gate.error),
          text: sig?.action === 'ENTRY'
            ? `Placed ${sig?.type || sig?.side} @ ${sig?.spotPrice} (gate: ${gate?.decision || 'n/a'})`
            : `No entry: ${sig?.reason || 'unknown'}`,
        },
      }));
    } catch (e: any) {
      setPlaceResults(prev => ({ ...prev, [strategy]: { ok: false, text: e?.message || 'failed' } }));
    }
    setPlacingStrategy(null);
    // Refetch after place
    setTimeout(() => q.refetch(), 1500);
  }

  const data = q.data;
  const lastUpdate = q.dataUpdatedAt
    ? new Date(q.dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';
  const summary = data?.summary;
  const hasEntry = summary?.entry && summary.entry > 0;

  return (
    <Card className="border-border bg-card p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Zap className={cn("h-4 w-4", hasEntry ? "text-emerald-400 animate-pulse" : "text-amber-400")} />
          <h2 className="font-mono text-sm font-semibold tracking-wide text-foreground">Live Strategy Signals</h2>
          {summary && (
            <span className="text-[10px] font-mono text-muted-foreground ml-2">
              {summary.entry} ENTRY · {summary.wait} WAIT · {summary.skip} SKIP
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {q.isFetching && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
          <span className="text-[10px] font-mono text-muted-foreground tabular-nums">{lastUpdate}</span>
        </div>
      </div>

      {q.isError && (
        <div className="text-xs text-red-400 font-mono p-2 border border-red-500/20 rounded">
          Error: {String((q.error as any)?.message || 'fetch failed')}
        </div>
      )}

      {!data && !q.isError && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono py-3 justify-center">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading live signals…
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {data?.results && Object.entries(data.results).map(([id, sig]) => {
          const meta = STRATEGY_META[id] || { name: id, icon: Activity, color: 'text-slate-400 border-slate-500/30', tag: '—' };
          const Icon = meta.icon;
          const placeResult = placeResults[id];
          const isPlacing = placingStrategy === id;
          return (
            <div
              key={id}
              className={cn(
                "rounded-md border p-3 flex flex-col gap-1.5 transition-colors",
                sig.action === 'ENTRY' ? meta.color : "border-border bg-background/30"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="font-mono text-xs font-semibold truncate">{meta.name}</span>
                  {sideBadge(sig.side || sig.type)}
                </div>
                {actionBadge(sig.action)}
              </div>

              <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                <span>{meta.tag}</span>
                {sig.strike && <span className="text-foreground/70">· Strike {sig.strike}</span>}
                {sig.spotPrice > 0 && <span className="text-foreground/70">· @ {sig.spotPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>}
              </div>

              <div className="text-[10px] font-mono text-muted-foreground/80 line-clamp-2 leading-tight" title={sig.reason}>
                {sig.reason}
              </div>

              {sig.action === 'ENTRY' && (
                <div className="flex items-center gap-3 text-[10px] font-mono pt-1">
                  <span className="text-red-400/80">SL {(sig.stopLossPct * 100).toFixed(1)}%</span>
                  <span className="text-emerald-400/80">TP {(sig.targetPct * 100).toFixed(1)}%</span>
                  <span className="text-foreground/60">conf {(sig.confidence * 100).toFixed(0)}%</span>
                  <span className="ml-auto text-[9px] text-muted-foreground/60">{sig.agent}</span>
                </div>
              )}

              {sig.action === 'ENTRY' && !placeResult && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-1 h-6 text-[10px] font-mono border-emerald-500/30 hover:bg-emerald-500/10"
                  onClick={() => placeTrade(id)}
                  disabled={isPlacing}
                >
                  {isPlacing ? <><Loader2 className="h-3 w-3 animate-spin mr-1" />Placing…</> : 'Place paper trade'}
                </Button>
              )}

              {placeResult && (
                <div className={cn(
                  "text-[10px] font-mono mt-1 px-2 py-1 rounded",
                  placeResult.ok ? "text-emerald-300 bg-emerald-500/10" : "text-red-300 bg-red-500/10"
                )}>
                  {placeResult.text}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 pt-2 border-t border-border/50 text-[9px] font-mono text-muted-foreground/60 flex items-center gap-1">
        <ShieldAlert className="h-3 w-3" />
        4 backtest-validated strategies (80%+ WR, Sharpe 5-25). Polls every 30s. Paper trading only.
        <a href="/api/signals/strategies?strategy=all" target="_blank" rel="noreferrer" className="ml-auto text-muted-foreground/80 hover:text-foreground underline-offset-2 hover:underline flex items-center gap-0.5">
          raw JSON <ChevronRight className="h-2.5 w-2.5" />
        </a>
      </div>
    </Card>
  );
}
