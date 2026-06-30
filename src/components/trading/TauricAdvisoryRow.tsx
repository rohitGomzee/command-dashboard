"use client";

/**
 * TauricAdvisoryRow — multi-agent LLM advisory verdict row on /trading.
 *
 * 2 cards (NVDA + BTCUSD), each backed by TauricResearch/TradingAgents
 * (bull/bear researcher -> research manager -> trader -> 3-way risk
 * debate -> portfolio manager), run via Ollama (qwen2.5:7b) on the
 * Next.js server.
 *
 * Click any card to open a modal with the full multi-agent debate
 * summary + a "Re-run now" button that bypasses the 5-min cache.
 *
 * v1 scope: observability only. The verdict is shown here but does NOT
 * feed into signal-gate or veto real positions. Wiring it into the
 * gate is a separate v2 plan.
 *
 * Empty state: cards with no advisory yet render flat ("--" / "NO DATA"
 * / "run on click") with the same dashed-border convention as
 * NetPnLCard's empty state.
 */

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTauricAdvisory, TauricAdvisory, TauricReport } from "@/lib/query-client";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Brain,
  Loader2,
  X,
  RefreshCw,
  AlertCircle,
  Clock,
  FileText,
} from "lucide-react";

type SupportedTicker = "NVDA" | "BTCUSD";

const TICKER_META: Record<
  SupportedTicker,
  { title: string; label: string; footnote: string }
> = {
  NVDA: {
    title: "NVDA Multi-Agent Advisory",
    label: "NVDA",
    footnote:
      "Multi-agent LLM debate (bull/bear/research mgr/trader/risk/PM) on NVDA. Powered by TauricResearch/TradingAgents running on local Ollama (qwen2.5:7b). v1: advisory only — does NOT gate any trades.",
  },
  BTCUSD: {
    title: "BTCUSD Multi-Agent Advisory",
    label: "BTCUSD",
    footnote:
      "Multi-agent LLM debate on BTCUSD. Cross-reference this with the BTCUSD NetPnLCard before sizing any position — advisory is a second opinion, not a trigger. v1: observability only.",
  },
};

const TICKERS: SupportedTicker[] = ["NVDA", "BTCUSD"];

function directionBadge(direction: TauricAdvisory["direction"]) {
  if (direction === "BULLISH") {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono">
        BULLISH
      </Badge>
    );
  }
  if (direction === "BEARISH") {
    return (
      <Badge className="bg-red-500/15 text-red-300 border-red-500/30 px-2 py-0.5 text-[10px] font-mono">
        BEARISH
      </Badge>
    );
  }
  return (
    <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 px-2 py-0.5 text-[10px] font-mono">
      NEUTRAL
    </Badge>
  );
}

function directionIcon(direction: TauricAdvisory["direction"]) {
  if (direction === "BULLISH") return <TrendingUp className="inline h-4 w-4 mr-1 -mt-0.5" />;
  if (direction === "BEARISH") return <TrendingDown className="inline h-4 w-4 mr-1 -mt-0.5" />;
  return <Minus className="inline h-4 w-4 mr-1 -mt-0.5" />;
}

function fmtAge(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return `${Math.round(ms / 3_600_000)}h ago`;
}

function AdvisoryCard({ ticker }: { ticker: SupportedTicker }) {
  const q = useTauricAdvisory(ticker);
  const adv = q.data;
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const meta = TICKER_META[ticker];

  const isEmpty = !adv || adv.error === "advisor_unavailable" || adv.direction === "NEUTRAL" && !adv.fetchedAt;
  const isUnavailable = adv?.error === "advisor_unavailable" || adv?.error?.startsWith("subprocess") || adv?.error?.startsWith("spawn");
  const isStale = !!adv?.stale;
  // Treat "no data yet" as loading so every `adv!` read below routes through
  // the existing loading branch instead of crashing SSR/prerender when
  // react-query hasn't resolved (adv is undefined during static prerender).
  const isLoading = q.isLoading || refreshing || !adv;

  const handleOpen = () => {
    q.refetch();
    setOpen(true);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch("/api/advisory/tauric", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticker, refresh: true }),
        cache: "no-store",
      });
      q.refetch();
    } catch {
      // swallow; refetch will show the error
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <Card
        className={cn(
          "rounded-lg border-border bg-card px-1.5 py-1 cursor-pointer hover:bg-card/80 transition-colors",
          isUnavailable && "border-dashed border-muted-foreground/40 opacity-90 hover:opacity-100",
        )}
        onClick={handleOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleOpen();
          }
        }}
        aria-label={`${meta.label} multi-agent advisory — click for debate summary`}
      >
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            {meta.title}
          </p>
          {isLoading ? (
            <Badge variant="outline" className="border-border text-[8px] px-1 py-0 text-muted-foreground">
              <Loader2 className="h-2.5 w-2.5 mr-1 animate-spin" />
              LOADING
            </Badge>
          ) : isUnavailable ? (
            <Badge variant="outline" className="border-border text-[8px] px-1 py-0 text-muted-foreground">
              UNAVAILABLE
            </Badge>
          ) : (
            directionBadge(adv!.direction)
          )}
        </div>
        <p
          className={cn(
            "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight flex items-center",
            isUnavailable
              ? "text-muted-foreground"
              : adv?.direction === "BULLISH"
              ? "text-positive"
              : adv?.direction === "BEARISH"
              ? "text-negative"
              : "text-foreground",
          )}
        >
          {isUnavailable ? (
            <>—</>
          ) : isLoading ? (
            <span className="text-muted-foreground">…</span>
          ) : (
            <>
              {directionIcon(adv!.direction)}
              {adv!.decision}
            </>
          )}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight flex items-center gap-1">
          {isUnavailable ? (
            "advisor_unavailable · click for details"
          ) : isLoading ? (
            <>
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              running qwen2.5:7b…
            </>
          ) : adv?.fetchedAt ? (
            <>
              <Clock className="h-2.5 w-2.5" />
              {(adv.latencyMs / 1000).toFixed(0)}s · {adv.model.split(":")[0]} ·
              {" "}
              {fmtAge(Date.now() - new Date(adv.fetchedAt).getTime())}
              {isStale && " · stale"}
              {adv.cached && " · cached"}
            </>
          ) : (
            "no data · click for details"
          )}
        </p>
      </Card>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport>
            <Dialog.Popup className="relative w-full max-w-2xl rounded-xl border border-border bg-[#151820] p-6 shadow-2xl">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h2 className="font-mono text-base font-semibold text-white flex items-center gap-2">
                    <Brain className="h-4 w-4 text-primary" />
                    {meta.label} Multi-Agent Debate
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Bull/Bear researcher → Research mgr → Trader → Risk debate → Portfolio mgr
                  </p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="text-muted-foreground hover:text-white transition-colors"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Big verdict */}
              <div
                className={cn(
                  "rounded-lg border p-4 mb-4",
                  isUnavailable
                    ? "border-border bg-card"
                    : adv?.direction === "BULLISH"
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : adv?.direction === "BEARISH"
                    ? "border-red-500/30 bg-red-500/5"
                    : "border-border bg-card",
                )}
              >
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Portfolio Manager verdict
                </p>
                <p
                  className={cn(
                    "mt-1 font-mono text-3xl font-bold tabular-nums leading-none",
                    isUnavailable
                      ? "text-muted-foreground"
                      : adv?.direction === "BULLISH"
                      ? "text-positive"
                      : adv?.direction === "BEARISH"
                      ? "text-negative"
                      : "text-foreground",
                  )}
                >
                  {isUnavailable || !adv ? (
                    <span className="flex items-center gap-2 text-base">
                      <AlertCircle className="h-5 w-5 text-muted-foreground" />
                      {isUnavailable ? "advisor_unavailable" : "loading…"}
                    </span>
                  ) : (
                    <>
                      {directionIcon(adv!.direction)}
                      {adv!.decision}
                    </>
                  )}
                </p>
                <p className="mt-2 text-[10px] font-mono text-muted-foreground">
                  {isUnavailable || !adv
                    ? isUnavailable
                      ? adv?.error || "Check Ollama at localhost:11434"
                      : "loading…"
                    : `5-tier rating: ${adv!.rating_5tier} · confidence ${(adv!.confidence * 100).toFixed(0)}% · ${
                        adv!.analysts.join(", ")
                      } analysts`}
                </p>
                {!isUnavailable && adv && (
                  <p className="mt-1 text-[10px] font-mono text-muted-foreground">
                    {(adv.latencyMs / 1000).toFixed(0)}s · {adv.model} · fetched{" "}
                    {fmtAge(Date.now() - new Date(adv.fetchedAt!).getTime())}
                    {adv.cached && " · cached"}
                    {isStale && " · STALE"}
                  </p>
                )}
              </div>

              {/* Re-run button */}
              <div className="flex items-center justify-between mb-4">
                <Button
                  onClick={handleRefresh}
                  disabled={refreshing || q.isFetching}
                  variant="outline"
                  size="sm"
                  className="text-xs"
                >
                  {refreshing || q.isFetching ? (
                    <>
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      Running…
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Re-run now (bypass cache)
                    </>
                  )}
                </Button>
                {adv?.audit_path && (
                  <p className="text-[9px] font-mono text-muted-foreground truncate max-w-[300px]" title={adv.audit_path}>
                    <FileText className="h-2.5 w-2.5 inline mr-0.5" />
                    {adv.audit_path.split(/[\\\/]/).slice(-2).join("/")}
                  </p>
                )}
              </div>

              {/* Debate summary — only when we have reports */}
              {!isUnavailable && adv && <DebateSummary reports={adv.reports} />}

              <p className="mt-5 text-[10px] text-muted-foreground leading-relaxed">
                {meta.footnote}
              </p>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function DebateSummary({ reports }: { reports: TauricReport }) {
  const rows: Array<{ label: string; key: keyof TauricReport; icon: any }> = [
    { label: "Market analyst",    key: "market",      icon: TrendingUp },
    { label: "News analyst",      key: "news",        icon: FileText },
    { label: "Fundamentals",      key: "fundamentals",icon: BarChart },
    { label: "Social / sentiment",key: "social",      icon: Activity },
    { label: "Bull researcher",   key: "bull",        icon: TrendingUp },
    { label: "Bear researcher",   key: "bear",        icon: TrendingDown },
    { label: "Trader's plan",     key: "trader_plan", icon: Brain },
    { label: "Portfolio mgr",     key: "pm_decision", icon: Brain },
  ];
  return (
    <div className="space-y-2.5">
      {rows
        .filter((r) => reports[r.key])
        .map((r) => {
          const Icon = r.icon;
          const text = reports[r.key]!;
          return (
            <div key={r.key} className="rounded-md border border-border/50 bg-card/40 px-3 py-2">
              <div className="flex items-center gap-1.5 mb-1">
                <Icon className="h-3 w-3 text-muted-foreground" />
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {r.label}
                </span>
              </div>
              <p className="font-mono text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
                {text}
              </p>
            </div>
          );
        })}
    </div>
  );
}

// Inline icon aliases (avoid extra imports at top of file)
function BarChart(props: any) { return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="20" x2="12" y2="10" /><line x1="18" y1="20" x2="18" y2="4" /><line x1="6" y1="20" x2="6" y2="16" /></svg>; }
function Activity(props: any) { return <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>; }

export function TauricAdvisoryRow() {
  return (
    <section aria-label="Tauric multi-agent advisory" className="mb-2">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
            Tauric Multi-Agent Advisory
          </h2>
          <Badge variant="outline" className="border-primary/30 text-[9px] text-primary px-1 py-0">
            v1 · observability only
          </Badge>
        </div>
        <p className="text-[9px] font-mono text-muted-foreground">
          Ollama · qwen2.5:7b · {TICKERS.length} tickers
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {TICKERS.map((t) => (
          <div key={t} className="w-72">
            <AdvisoryCard ticker={t} />
          </div>
        ))}
      </div>
    </section>
  );
}