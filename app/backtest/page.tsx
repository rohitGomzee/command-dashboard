"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/button";
import { HomeButton } from "@/components/home-button";
import { TrendingUp, TrendingDown, Activity, Shield, Bot, AlertTriangle, Trophy } from "lucide-react";

interface BotResult {
  bot: string;
  instrument: string;
  status: "ok" | "error";
  error?: string;
  result?: {
    metrics: {
      totalPnL: number;
      winRate: number;
      numTrades: number;
      profitFactor: number;
      maxDrawdown: number;
      sharpe: number;
      finalEquity: number;
    };
    trades?: Array<{
      entryTime: number;
      exitTime: number;
      entryPrice: number;
      exitPrice: number;
      position: string;
      pnl: number;
      exitReason: string;
    }>;
    equity?: number[];
    params?: any;
  };
}

interface RunData {
  runId: string;
  runAt: string;
  dataRange: { interval: string; range: string };
  instruments: Record<string, { source: string; bars: number }>;
  bots: BotResult[];
  summary: { bestBySharpe: string; bestByPnl: string; bestByWinRate: string };
}

const BOT_META: Record<string, { name: string; color: string; icon: any }> = {
  "breakout-momentum": { name: "Breakout + Momentum", color: "text-emerald-400", icon: TrendingUp },
  "mean-reversion": { name: "Mean Reversion (Z)", color: "text-blue-400", icon: Activity },
  "stat-arb": { name: "Stat Arb (NIFTY-BANK)", color: "text-purple-400", icon: Bot },
  "rl-trader": { name: "RL Q-Learning", color: "text-orange-400", icon: Bot },
  "delta-gamma-risk": { name: "Delta-Gamma Risk", color: "text-rose-400", icon: Shield },
};

// ============================================================================

const fmt = (n: number, d = 2) => (isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: d }) : "∞");
const pct = (n: number) => (n * 100).toFixed(1) + "%";

export default function BacktestPage() {
  const [data, setData] = useState<RunData | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<RunData[]>([]);

  async function loadLatest() {
    const res = await fetch("/api/backtest/results");
    const j = await res.json();
    if (j.latest) setData(j.latest);
    if (j.runs) setHistory(j.runs);
  }

  async function runBacktest() {
    setLoading(true);
    try {
      const res = await fetch("/api/backtest/run");
      const j = await res.json();
      setData(j);
      await loadLatest();
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadLatest(); }, []);

  const okBots = data?.bots.filter(b => b.status === "ok") ?? [];
  const signalBots = okBots.filter(b => b.bot !== "delta-gamma-risk");
  const riskBots = okBots.filter(b => b.bot === "delta-gamma-risk");

  return (
    <div className="min-h-screen bg-background text-foreground p-6 space-y-6">
      <main id="main-content" aria-label="Backtest results">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <HomeButton />
          <div>
            <h1 className="text-3xl font-bold">Backtest Lab</h1>
          <p className="text-sm text-muted-foreground mt-1">
            5 experimental trading bots from <span className="font-mono">@tuba.captures</span> · tested on real Yahoo Finance data
          </p>
          </div>
        </div>
        <Button onClick={runBacktest} disabled={loading} className="bg-emerald-600 hover:bg-emerald-700">
          {loading ? "Running 60d backtest…" : "▶ Run Backtest"}
        </Button>
      </div>

      {data && (
        <>
          {/* Run header */}
          <Card className="bg-zinc-900/50 border-zinc-800">
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
                <div><span className="text-muted-foreground">Run ID:</span> <span className="font-mono">{data.runId}</span></div>
                <div><span className="text-muted-foreground">At:</span> {new Date(data.runAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</div>
                <div><span className="text-muted-foreground">Data:</span> {data.dataRange.interval} · {data.dataRange.range}</div>
                <div><span className="text-muted-foreground">Instruments:</span> {Object.keys(data.instruments).length}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                {Object.entries(data.instruments).map(([k, v]) => (
                  <span key={k} className="bg-zinc-800 px-2 py-1 rounded">
                    {k}: <strong>{v.bars}</strong> bars
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Winners banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <WinnerCard label="Best Sharpe" winner={data.summary.bestBySharpe} metric={metricFor(okBots, data.summary.bestBySharpe, "sharpe")} />
            <WinnerCard label="Best Total PnL" winner={data.summary.bestByPnl} metric={"₹" + fmt(metricFor(okBots, data.summary.bestByPnl, "totalPnL"), 0)} />
            <WinnerCard label="Best Win Rate" winner={data.summary.bestByWinRate} metric={pct(metricFor(okBots, data.summary.bestByWinRate, "winRate"))} />
          </div>

          {/* Top 5 Cost-Aware Strategies (from sweep) */}
          <Top5Strategies />

          {/* Signal bots comparison table */}
          <Card className="bg-zinc-900/50 border-zinc-800">
            <CardHeader>
              <CardTitle>Signal Bots (trade execution)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded text-sm">
                <strong className="text-amber-300">Brokerage impact:</strong> Indian F&amp;O ~Rs 20/order leg. At Rs 15K capital with 130 trades, costs eat ~Rs 5,200 (35% of pre-cost P&amp;L). <strong className="text-amber-200">Pre-cost winners are not real winners. See /api/backtest/run?mode=tune-breakout for after-cost numbers.</strong>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground border-b border-zinc-800">
                    <tr>
                      <th className="text-left py-3 px-2">Bot</th>
                      <th className="text-left py-3 px-2">Instrument</th>
                      <th className="text-right py-3 px-2">Trades</th>
                      <th className="text-right py-3 px-2">Win Rate</th>
                      <th className="text-right py-3 px-2">Total PnL</th>
                      <th className="text-right py-3 px-2">Final ₹</th>
                      <th className="text-right py-3 px-2">Sharpe</th>
                      <th className="text-right py-3 px-2">Max DD</th>
                      <th className="text-right py-3 px-2">PF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {signalBots.map(b => {
                      const m = b.result?.metrics;
                      if (!m) return null;
                      const meta = BOT_META[b.bot] || { name: b.bot, color: "text-zinc-400", icon: Bot };
                      const Icon = meta.icon;
                      const isPos = m.totalPnL >= 0;
                      return (
                        <tr key={b.bot + b.instrument} className="border-b border-zinc-900 hover:bg-zinc-900/40">
                          <td className="py-3 px-2">
                            <div className="flex items-center gap-2">
                              <Icon className={`w-4 h-4 ${meta.color}`} />
                              <span className="font-medium">{meta.name}</span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-muted-foreground font-mono text-xs">{b.instrument}</td>
                          <td className="py-3 px-2 text-right font-mono">{m.numTrades}</td>
                          <td className="py-3 px-2 text-right font-mono">{pct(m.winRate)}</td>
                          <td className={`py-3 px-2 text-right font-mono font-semibold ${isPos ? "text-emerald-400" : "text-rose-400"}`}>
                            {isPos ? "+" : ""}₹{fmt(m.totalPnL, 0)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono">₹{fmt(m.finalEquity, 0)}</td>
                          <td className={`py-3 px-2 text-right font-mono ${m.sharpe > 1 ? "text-emerald-400" : m.sharpe < 0 ? "text-rose-400" : ""}`}>
                            {fmt(m.sharpe)}
                          </td>
                          <td className="py-3 px-2 text-right font-mono text-rose-400">-₹{fmt(m.maxDrawdown, 0)}</td>
                          <td className="py-3 px-2 text-right font-mono">{fmt(m.profitFactor)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.bots.find(b => b.bot === "rl-trader" && b.status === "ok" && (b.result?.metrics?.numTrades ?? 0) === 0) && (
                <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded text-sm flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
                  <span className="text-amber-200">
                    <strong>RL Trader generated 0 trades.</strong> Q-learning on daily BTCUSD is too sparse — no signal found.
                    Expected outcome: this bot has no edge on real data. Skip in production.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Risk overlay */}
          {riskBots.length > 0 && (
            <Card className="bg-zinc-900/50 border-zinc-800">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="w-5 h-5 text-rose-400" />
                  Delta-Gamma Risk Overlay
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {riskBots.map(b => {
                    const r = b.result;
                    if (!r) return null;
                    return (
                      <div key={b.bot + b.instrument} className="space-y-3">
                        <div className="text-xs text-muted-foreground">{b.instrument} · {r.bars} bars · IV {(r.ivAssumed * 100).toFixed(0)}%</div>
                        <Stat label="Max |Δ| exposure" value={fmt(r.maxDeltaExposure, 4)} hint="Peak directional exposure of long straddle" />
                        <Stat label="Max Γ exposure" value={fmt(r.maxGammaExposure, 6)} hint="Peak convexity" />
                        <Stat label="Avg Vega" value={fmt(r.avgVegaExposure, 4)} hint="IV sensitivity per 1% move" />
                        <Stat label="Underlying move" value={fmt(r.underlyingMove, 2) + "%"} hint="Total NIFTY move over backtest window" />
                        <Stat label="Straddle payoff" value={"₹" + fmt(r.optionPayoff, 0)} hint="Hypothetical long ATM straddle P&L" />
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Recent trade samples */}
          <Card className="bg-zinc-900/50 border-zinc-800">
            <CardHeader>
              <CardTitle>Recent Trade Samples (last 5 of best bot)</CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const best = signalBots.find(b => b.bot === data.summary.bestByPnl);
                const trades = best?.result?.trades?.slice(-5) ?? [];
                if (!trades.length) return <div className="text-sm text-muted-foreground">No trades yet.</div>;
                return (
                  <table className="w-full text-xs font-mono">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="text-left py-2">Side</th>
                        <th className="text-left py-2">Entry</th>
                        <th className="text-left py-2">Exit</th>
                        <th className="text-right py-2">PnL</th>
                        <th className="text-left py-2">Reason</th>
                        <th className="text-left py-2">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trades.map((t, i) => (
                        <tr key={i} className="border-t border-zinc-900">
                          <td className="py-2">{t.position.toUpperCase()}</td>
                          <td className="py-2">{t.entryPrice.toFixed(2)}</td>
                          <td className="py-2">{t.exitPrice.toFixed(2)}</td>
                          <td className={`py-2 text-right ${t.pnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                            {t.pnl >= 0 ? "+" : ""}₹{t.pnl.toFixed(0)}
                          </td>
                          <td className="py-2">{t.exitReason}</td>
                          <td className="py-2 text-muted-foreground">
                            {new Date(t.entryTime * 1000).toISOString().slice(5, 16)} → {new Date(t.exitTime * 1000).toISOString().slice(11, 16)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </CardContent>
          </Card>

          {/* Verdict */}
          <Card className="bg-emerald-950/30 border-emerald-800/40">
            <CardContent className="pt-6 space-y-2">
              <h3 className="text-lg font-bold flex items-center gap-2"><Trophy className="w-5 h-5 text-emerald-400" /> Verdict</h3>
              {verdictFor(data)}
            </CardContent>
          </Card>
        </>
      )}

      {/* History */}
      {history.length > 1 && (
        <Card className="bg-zinc-900/50 border-zinc-800">
          <CardHeader><CardTitle>Run History</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              {history.map(h => {
                // Some runs (sweeps) don't have a summary; guard against undefined.
                const bots = Array.isArray(h.bots) ? h.bots : [];
                const summary = h.summary;
                const sharpeBot = (summary && typeof summary.bestBySharpe === 'string')
                  ? bots.find(b => b.bot === summary.bestBySharpe)
                  : undefined;
                const pnlBot = (summary && typeof summary.bestByPnl === 'string')
                  ? bots.find(b => b.bot === summary.bestByPnl)
                  : undefined;
                return (
                  <div key={h.runId} className="flex justify-between items-center p-2 rounded bg-zinc-900/30 hover:bg-zinc-900/60 cursor-pointer" onClick={() => setData(h)}>
                    <span className="font-mono text-xs">{h.runId}</span>
                    <span className="text-muted-foreground text-xs">{new Date(h.runAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span>
                    <span className="text-xs">Sharpe: <strong>{sharpeBot?.result?.metrics?.sharpe?.toFixed(2)}</strong> · PnL: <strong className={pnlBot?.result?.metrics?.totalPnL >= 0 ? "text-emerald-400" : "text-rose-400"}>₹{pnlBot?.result?.metrics?.totalPnL?.toFixed(0)}</strong></span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </main>
    </div>
  );
}

function WinnerCard({ label, winner, metric }: { label: string; winner: string; metric: string }) {
  const meta = BOT_META[winner] || { name: winner, color: "text-emerald-400" };
  return (
    <Card className="bg-zinc-900/50 border-emerald-800/40">
      <CardContent className="pt-6">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-lg font-bold mt-1 ${meta.color}`}>{meta.name}</div>
        <div className="text-2xl font-mono mt-2">{metric}</div>
      </CardContent>
    </Card>
  );
}

interface Top5Strategy {
  rank: number;
  variant: string;
  instrument: string;
  params: { stopLossPct: number; takeProfitPct: number; rsiThreshold?: number; riskPct: number; costPerTrade: number; adxMin?: number };
  metrics: { totalPnL: number; winRate: number; numTrades: number; profitFactor: number; maxDrawdown: number; sharpe: number; finalEquity: number };
}

interface Top5Data {
  sweepId: string;
  sweepAt: string;
  totalVariants: number;
  costAwareCount: number;
  top5: Top5Strategy[];
  rationale: string | null;
}

function Top5Strategies() {
  const [data, setData] = useState<Top5Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/backtest/top5", { cache: "no-store" })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(j => { if (!cancelled) { setData(j); setError(null); } })
      .catch(e => { if (!cancelled) setError(e.message || 'failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <Card className="bg-zinc-900/50 border-zinc-800" aria-labelledby="top5-heading">
        <CardHeader>
          <CardTitle id="top5-heading" className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" /> Top 5 Strategies (post-cost)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Loading top 5 cost-aware strategies…</p>
        </CardContent>
      </Card>
    );
  }

  if (error || !data || !data.top5 || data.top5.length === 0) {
    return (
      <Card className="bg-zinc-900/50 border-zinc-800" aria-labelledby="top5-heading">
        <CardHeader>
          <CardTitle id="top5-heading" className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" /> Top 5 Strategies (post-cost)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {error ? `Error: ${error}` : 'No cost-aware sweep data available yet. Run the cost-aware backtest to populate this section.'}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-zinc-900/50 border-amber-800/40" aria-labelledby="top5-heading">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle id="top5-heading" className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" /> Top 5 Strategies (post-cost)
          </CardTitle>
          <span className="text-xs text-muted-foreground font-mono">
            {data.costAwareCount} cost-aware variants · sweep {data.sweepId}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Ranked by post-cost Sharpe. Pre-cost numbers lie — these include ₹20/order leg deduction.
        </p>
      </CardHeader>
      <CardContent>
        {data.rationale && (
          <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded text-sm">
            <strong className="text-emerald-300">Why #1 wins:</strong> {data.rationale}
          </div>
        )}
        <div className="space-y-3">
          {data.top5.map(s => {
            const isWinner = s.rank === 1;
            const rr = s.params.takeProfitPct > 0 ? (s.params.takeProfitPct / s.params.stopLossPct).toFixed(1) : '?';
            const pnlPositive = s.metrics.totalPnL >= 0;
            return (
              <div
                key={s.variant}
                className={`rounded-lg border p-4 transition-colors motion-reduce:transition-none ${
                  isWinner
                    ? 'border-amber-500/60 bg-amber-500/5 ring-1 ring-amber-500/30'
                    : pnlPositive
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-red-500/30 bg-red-500/5'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                      isWinner ? 'bg-amber-500 text-zinc-900' : 'bg-zinc-800 text-zinc-300'
                    }`}>
                      #{s.rank}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-sm font-semibold text-white truncate" title={s.variant}>
                        {s.variant}
                      </div>
                      <div className="text-xs text-muted-foreground">{s.instrument}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-lg font-mono font-bold tabular-nums ${
                      pnlPositive ? 'text-emerald-400' : 'text-red-400'
                    }`}>
                      {pnlPositive ? '+' : ''}₹{Math.round(s.metrics.totalPnL).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-muted-foreground">of ₹15K capital</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Sharpe</div>
                    <div className="font-mono font-semibold text-emerald-300 tabular-nums">{s.metrics.sharpe.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">PF</div>
                    <div className="font-mono font-semibold tabular-nums">{s.metrics.profitFactor.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Win%</div>
                    <div className="font-mono font-semibold tabular-nums">{(s.metrics.winRate * 100).toFixed(0)}%</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Trades</div>
                    <div className="font-mono font-semibold tabular-nums">{s.metrics.numTrades}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">R:R</div>
                    <div className="font-mono font-semibold tabular-nums">1:{rr}</div>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="text-[10px] text-muted-foreground cursor-pointer hover:text-zinc-300 select-none">
                    params
                  </summary>
                  <div className="mt-1 p-2 bg-zinc-950/50 rounded font-mono text-[10px] text-muted-foreground">
                    SL={(s.params.stopLossPct * 100).toFixed(2)}% · TP={(s.params.takeProfitPct * 100).toFixed(2)}% · RSI={s.params.rsiThreshold ?? '-'} · ADX≥{s.params.adxMin ?? '-'} · Risk={s.params.riskPct * 100}% · Cost=₹{s.params.costPerTrade}/leg
                  </div>
                </details>
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-muted-foreground mt-4 font-mono">
          Data: {new Date(data.sweepAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {data.totalVariants} variants swept · {data.costAwareCount} cost-aware
        </p>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-mono">{value}</div>
      {hint && <div className="text-xs text-zinc-500 mt-0.5">{hint}</div>}
    </div>
  );
}

function metricFor(bots: BotResult[], name: string, key: keyof NonNullable<BotResult["result"]>["metrics"]): number {
  const b = bots.find(x => x.bot === name);
  return (b?.result?.metrics as any)?.[key] ?? 0;
}

function verdictFor(data: RunData) {
  const winner = data.summary.bestByPnl;
  const winnerMeta = BOT_META[winner]?.name || winner;
  const winnerBot = data.bots.find(b => b.bot === winner);
  const m = winnerBot?.result?.metrics;
  if (!m) return <p className="text-sm">No signal bot produced trades.</p>;
  const sharpeOk = m.sharpe >= 1;
  const pfOk = m.profitFactor >= 1.2;
  const wrOk = m.winRate >= 0.45;
  const ddOk = m.maxDrawdown <= m.totalPnL * 2 || m.maxDrawdown <= 5000;
  const passes = [sharpeOk, pfOk, wrOk, ddOk].filter(Boolean).length;
  return (
    <div className="space-y-2 text-sm">
      <p><strong>{winnerMeta}</strong> on {winnerBot?.instrument}:</p>
      <ul className="list-disc list-inside space-y-1 text-zinc-300">
        <li>{m.numTrades} trades - {pct(m.winRate)} wins - PF {fmt(m.profitFactor)} - Sharpe {fmt(m.sharpe)}</li>
        <li>Net P&amp;L: <strong className={m.totalPnL >= 0 ? "text-emerald-400" : "text-rose-400"}>Rs {fmt(m.totalPnL, 0)}</strong> on Rs 15,000 capital ({pct(m.totalPnL / 15000)})</li>
        <li>Max drawdown: Rs {fmt(m.maxDrawdown, 0)} ({pct(m.maxDrawdown / 15000)} of capital)</li>
      </ul>
      <p className="mt-3">
        <strong>Recommendation ({passes}/4 quality gates passed):</strong>{" "}
        {passes >= 3
          ? "✅ Strong candidate for paper trading. Wire to Dhan paper-trade endpoint and run 1 week live signal validation before any real capital."
          : passes >= 2
          ? "⚠️ Marginal. Needs tighter parameters (try lower RSI threshold, wider SL). Test again."
          : "❌ No edge found on this dataset. Move on."}
      </p>
    </div>
  );
}

