"use client";

/**
 * TauricRecommendationsCard — daily stock-pick card on /trading.
 *
 * Shows 5-6 recommendations produced by the Tauric daily orchestrator
 * (screen NIFTY 50 + NASDAQ → deep-dive top candidates through the
 * TradingAgents multi-agent debate on the cloud model → region/timeframe-
 * balanced picks). Each card surfaces the trade plan the Portfolio Manager
 * committed to: entry, stop loss, target, timeframe, and the key factors
 * driving the call. Click a card for the full multi-agent debate summary.
 *
 * Data comes from recommendations-latest.json via
 * /api/advisory/tauric/recommendations (instant file read — the heavy
 * debate runs once daily in a background task, not on the request path).
 *
 * v1 scope: observability only — does NOT feed signal-gate or veto trades.
 * Empty state: a single dashed "no recommendations yet" card while the
 * orchestrator's first daily run is pending.
 */

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import {
  useTauricRecommendations,
  TauricRecommendation,
  TauricReport,
} from "@/lib/query-client";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Brain,
  Loader2,
  X,
  Clock,
  Target,
  Shield,
  LogIn,
  CalendarClock,
  Sparkles,
} from "lucide-react";

function directionColor(d: TauricRecommendation["direction"]) {
  if (d === "BULLISH") return "text-positive";
  if (d === "BEARISH") return "text-negative";
  return "text-foreground";
}

function directionIcon(d: TauricRecommendation["direction"]) {
  if (d === "BULLISH") return <TrendingUp className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />;
  if (d === "BEARISH") return <TrendingDown className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />;
  return <Minus className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />;
}

function ratingBadge(r: TauricRecommendation) {
  const tone =
    r.direction === "BULLISH"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : r.direction === "BEARISH"
      ? "bg-red-500/15 text-red-300 border-red-500/30"
      : "bg-amber-500/15 text-amber-300 border-amber-500/30";
  return (
    <Badge className={cn("px-2 py-0.5 text-[10px] font-mono border", tone)}>
      {r.rating}
    </Badge>
  );
}

function regionBadge(region: TauricRecommendation["region"]) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "px-1.5 py-0 text-[9px] font-mono",
        region === "IN" ? "border-orange-500/40 text-orange-300" : "border-sky-500/40 text-sky-300",
      )}
    >
      {region === "IN" ? "🇮🇳 NIFTY" : "🇺🇸 NASDAQ"}
    </Badge>
  );
}

function tfBucketColor(bucket: TauricRecommendation["timeframe_bucket"]) {
  if (bucket === "short") return "text-rose-300";
  if (bucket === "medium") return "text-amber-300";
  if (bucket === "long") return "text-emerald-300";
  return "text-muted-foreground";
}

function PlanRow({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: any;
  label: string;
  value: string | null;
  tone?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-0.5">
      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
        <Icon className="h-3 w-3" />
        {label}
      </span>
      <span className={cn("font-mono text-xs tabular-nums", tone || "text-foreground")}>
        {value ?? "—"}
      </span>
    </div>
  );
}

function fmtMoney(v: number | null, region: string) {
  if (v == null) return null;
  const cur = region === "IN" ? "₹" : "$";
  return `${cur}${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function rrPct(entry: number | null, sl: number | null, target: number | null): string | null {
  if (entry == null || sl == null || target == null) return null;
  const risk = Math.abs(entry - sl);
  if (risk === 0) return null;
  const reward = Math.abs(target - entry);
  return `${(reward / risk).toFixed(2)}`;
}

function fmtAge(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  const h = Math.round(ms / 3_600_000);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function PickCard({ rec }: { rec: TauricRecommendation }) {
  const [open, setOpen] = useState(false);
  const rr = rrPct(rec.entry, rec.stop_loss, rec.target);

  return (
    <>
      <Card
        className={cn(
          "rounded-lg border-border bg-card px-3 py-2.5 cursor-pointer hover:bg-card/80 transition-colors",
          rec.watch && "border-dashed border-amber-500/40",
        )}
        onClick={() => setOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-label={`${rec.symbol} recommendation — click for debate summary`}
      >
        {/* header: symbol + badges */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-sm font-semibold text-foreground truncate">
              {rec.symbol}
            </span>
            {regionBadge(rec.region)}
          </div>
          {ratingBadge(rec)}
        </div>
        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground truncate" title={rec.name}>
          {rec.name}
        </p>

        {/* trade plan */}
        <div className="mt-2 divide-y divide-border/40">
          <PlanRow icon={LogIn} label="Entry" value={fmtMoney(rec.entry, rec.region)} />
          <PlanRow
            icon={Shield}
            label="Stop Loss"
            value={fmtMoney(rec.stop_loss, rec.region)}
            tone="text-red-300"
          />
          <PlanRow
            icon={Target}
            label="Target"
            value={fmtMoney(rec.target, rec.region)}
            tone="text-emerald-300"
          />
          <PlanRow
            icon={CalendarClock}
            label="Timeframe"
            value={rec.timeframe}
            tone={tfBucketColor(rec.timeframe_bucket)}
          />
        </div>

        {/* R:R + confidence footer */}
        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
          <span>
            R:R{" "}
            <span className={cn(rr && parseFloat(rr) >= 2 ? "text-emerald-300" : "text-foreground")}>
              {rr ?? "—"}
            </span>
          </span>
          <span>conf {(rec.confidence * 100).toFixed(0)}%</span>
        </div>

        {/* factors */}
        {rec.factors.length > 0 && (
          <ul className="mt-2 space-y-0.5">
            {rec.factors.slice(0, 3).map((f, i) => (
              <li key={i} className="font-mono text-[10px] text-foreground/75 leading-snug flex gap-1">
                <Sparkles className="h-2.5 w-2.5 mt-0.5 shrink-0 text-primary/70" />
                <span>{f}</span>
              </li>
            ))}
            {rec.factors.length > 3 && (
              <li className="font-mono text-[9px] text-muted-foreground pl-3.5">
                +{rec.factors.length - 3} more — click to expand
              </li>
            )}
          </ul>
        )}
      </Card>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport>
            <Dialog.Popup className="relative w-full max-w-2xl rounded-xl border border-border bg-[#151820] p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h2 className="font-mono text-base font-semibold text-white flex items-center gap-2">
                    <Brain className="h-4 w-4 text-primary" />
                    {rec.symbol} · {rec.name}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                    {regionBadge(rec.region)} {ratingBadge(rec)}{" "}
                    <span className={directionColor(rec.direction)}>
                      {directionIcon(rec.direction)} {rec.direction}
                    </span>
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

              {/* trade plan block */}
              <div
                className={cn(
                  "rounded-lg border p-4 mb-4",
                  rec.direction === "BULLISH"
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : rec.direction === "BEARISH"
                    ? "border-red-500/30 bg-red-500/5"
                    : "border-border bg-card",
                )}
              >
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Portfolio Manager trade plan
                </p>
                <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
                  <PlanRow icon={LogIn} label="Entry" value={fmtMoney(rec.entry, rec.region)} />
                  <PlanRow
                    icon={Target}
                    label="Target"
                    value={fmtMoney(rec.target, rec.region)}
                    tone="text-emerald-300"
                  />
                  <PlanRow
                    icon={Shield}
                    label="Stop Loss"
                    value={fmtMoney(rec.stop_loss, rec.region)}
                    tone="text-red-300"
                  />
                  <PlanRow
                    icon={CalendarClock}
                    label="Timeframe"
                    value={rec.timeframe}
                    tone={tfBucketColor(rec.timeframe_bucket)}
                  />
                </div>
                {rec.factors.length > 0 && (
                  <div className="mt-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                      Key factors
                    </p>
                    <ul className="space-y-1">
                      {rec.factors.map((f, i) => (
                        <li
                          key={i}
                          className="font-mono text-xs text-foreground/90 leading-snug flex gap-1.5"
                        >
                          <Sparkles className="h-3 w-3 mt-0.5 shrink-0 text-primary/70" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-3 text-[10px] font-mono text-muted-foreground">
                  confidence {(rec.confidence * 100).toFixed(0)}% · R:R {rr ?? "—"} · screen score{" "}
                  {rec.screen_score?.toFixed(3)} · {rec.model} · {(rec.latencyMs / 1000).toFixed(0)}s
                </p>
              </div>

              {rec.reports && <DebateSummary reports={rec.reports} />}

              <p className="mt-5 text-[10px] text-muted-foreground leading-relaxed">
                Multi-agent LLM debate (analysts → bull/bear → trader → 3-way risk debate → portfolio
                manager) on the cloud model. Observability only — does NOT gate any trades.
                Cross-reference with your own sizing rules before acting.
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
    { label: "Market analyst", key: "market", icon: TrendingUp },
    { label: "News analyst", key: "news", icon: Brain },
    { label: "Fundamentals", key: "fundamentals", icon: BarChart },
    { label: "Social / sentiment", key: "social", icon: Activity },
    { label: "Bull researcher", key: "bull", icon: TrendingUp },
    { label: "Bear researcher", key: "bear", icon: TrendingDown },
    { label: "Trader's plan", key: "trader_plan", icon: Brain },
    { label: "Portfolio mgr", key: "pm_decision", icon: Brain },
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
function BarChart(props: any) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="20" x2="12" y2="10" /><line x1="18" y1="20" x2="18" y2="4" /><line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  );
}
function Activity(props: any) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function EmptyCard() {
  return (
    <Card className="rounded-lg border-dashed border-muted-foreground/40 bg-card/40 px-3 py-6 text-center">
      <Clock className="h-5 w-5 text-muted-foreground mx-auto mb-2" />
      <p className="font-mono text-xs text-muted-foreground">No recommendations yet today</p>
      <p className="font-mono text-[10px] text-muted-foreground/70 mt-1">
        The daily orchestrator runs after both markets close (~05:00 IST)
      </p>
    </Card>
  );
}

export function TauricRecommendationsCard() {
  const q = useTauricRecommendations();
  const data = q.data;
  const picks = data?.picks ?? [];
  const isLoading = q.isLoading;
  const isError = q.isError;

  const inCount = picks.filter((p) => p.region === "IN").length;
  const usCount = picks.filter((p) => p.region === "US").length;

  return (
    <section aria-label="Tauric daily stock recommendations" className="mb-2">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
            Daily Stock Recommendations
          </h2>
          <Badge variant="outline" className="border-primary/30 text-[9px] text-primary px-1 py-0">
            Tauric · {data?.model ?? "gemma4:31b-cloud"}
          </Badge>
          {data?.date && (
            <span className="font-mono text-[9px] text-muted-foreground flex items-center gap-0.5">
              <Clock className="h-2.5 w-2.5" />
              {data.date} {fmtAge(data.runAt) && `· ${fmtAge(data.runAt)}`}
            </span>
          )}
        </div>
        <p className="text-[9px] font-mono text-muted-foreground">
          {isLoading
            ? "loading…"
            : isError
            ? "fetch error"
            : picks.length > 0
            ? `${picks.length} picks · ${usCount} US / ${inCount} IN · NIFTY 50 + NASDAQ`
            : "awaiting first run"}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {isLoading ? (
          <div className="col-span-full flex items-center gap-2 text-muted-foreground font-mono text-xs py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> loading recommendations…
          </div>
        ) : picks.length === 0 ? (
          <div className="col-span-full">
            <EmptyCard />
          </div>
        ) : (
          picks.map((rec) => <PickCard key={rec.symbol} rec={rec} />)
        )}
      </div>
    </section>
  );
}