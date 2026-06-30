"use client";

/**
 * IndexStrikesCard - intraday NIFTY/BANKNIFTY strike recommendations on /trading.
 *
 * 3x/day pipeline (scripts/index-strikes.mjs, fires 09:00 / 11:30 / 14:00 IST
 * on trading days): a Tauric multi-agent directional brief on each index is
 * handed to the Hansal agent, who vets it vs regime + playbooks + risk rules
 * and returns concrete credit-spread STRIKE recs for the remaining market
 * window. This card shows one panel per slot with both index briefs, Hansal's
 * strike rec, and the WhatsApp push status. Click a slot for the full brief
 * + Hansal reasoning.
 *
 * Data: index-strikes-latest.json via /api/advisory/tauric/strikes (instant
 * file read - the heavy debate runs in the scheduled task, not on request).
 *
 * v1 scope: advisory only - paper recs, does NOT gate or place live trades.
 * Empty state: a single dashed card until the first slot fires.
 */

import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import { useIndexStrikes, IndexStrikeSlot, IndexBrief } from "@/lib/query-client";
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
  MessageCircle,
  AlertCircle,
} from "lucide-react";

const SLOT_LABELS: Record<string, string> = {
  "09:00": "morning",
  "11:30": "midday",
  "14:00": "closing",
};

function dirColor(d: IndexBrief["direction"]) {
  if (d === "BULLISH") return "text-positive";
  if (d === "BEARISH") return "text-negative";
  return "text-foreground";
}
function dirIcon(d: IndexBrief["direction"]) {
  if (d === "BULLISH") return <TrendingUp className="inline h-3 w-3 mr-0.5 -mt-0.5" />;
  if (d === "BEARISH") return <TrendingDown className="inline h-3 w-3 mr-0.5 -mt-0.5" />;
  return <Minus className="inline h-3 w-3 mr-0.5 -mt-0.5" />;
}

function fmtNum(v: number | null) {
  if (v == null) return "—";
  return v.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function fmtAge(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return "just now";
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return `${Math.round(ms / 3_600_000)}h ago`;
}

function IndexMini({ b }: { b: IndexBrief | undefined }) {
  if (!b || !b.ok) {
    return (
      <div className="rounded-md border border-border/50 bg-card/40 px-2 py-1.5">
        <p className="font-mono text-[10px] text-muted-foreground">
          {b?.symbol ?? "—"}: unavailable{b?.error ? ` (${b.error})` : ""}
        </p>
      </div>
    );
  }
  const rr = b.r_r;
  return (
    <div className="rounded-md border border-border/50 bg-card/40 px-2 py-1.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-semibold text-foreground">{b.symbol}</span>
        <span className={cn("font-mono text-[10px] flex items-center", dirColor(b.direction))}>
          {dirIcon(b.direction)} {b.direction ?? "—"} · {(b.confidence != null ? (b.confidence * 100).toFixed(0) : "—")}%
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-muted-foreground tabular-nums">
        <span className="flex items-center gap-0.5"><LogIn className="h-2.5 w-2.5" />{fmtNum(b.entry)}</span>
        <span className="flex items-center gap-0.5 text-red-300"><Shield className="h-2.5 w-2.5" />{fmtNum(b.stop_loss)}</span>
        <span className="flex items-center gap-0.5 text-emerald-300"><Target className="h-2.5 w-2.5" />{fmtNum(b.target)}</span>
        <span className={cn("ml-auto", rr != null && rr >= 1.5 ? "text-emerald-300" : "text-foreground")}>R:R {rr ?? "—"}</span>
      </div>
    </div>
  );
}

function SlotCard({ slot }: { slot: IndexStrikeSlot }) {
  const [open, setOpen] = useState(false);
  const nifty = slot.indices?.NIFTY;
  const bn = slot.indices?.BANKNIFTY;
  const hansalText = slot.hansal_text;

  return (
    <>
      <Card
        className="rounded-lg border-border bg-card px-3 py-2.5 cursor-pointer hover:bg-card/80 transition-colors"
        onClick={() => setOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(true); } }}
        aria-label={`Index strikes for ${slot.slot} slot - click for details`}
      >
        {/* header: slot + window + WA status */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-sm font-semibold text-foreground">{slot.slot}</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[9px] font-mono border-primary/30 text-primary">
              {slot.label || SLOT_LABELS[slot.slot] || ""}
            </Badge>
          </div>
          <div className="flex items-center gap-1">
            {slot.whatsapp_sent ? (
              <Badge variant="outline" className="px-1 py-0 text-[8px] font-mono border-emerald-500/40 text-emerald-300">
                <MessageCircle className="h-2.5 w-2.5 mr-0.5" /> sent
              </Badge>
            ) : (
              <Badge variant="outline" className="px-1 py-0 text-[8px] font-mono border-border text-muted-foreground">
                no WA
              </Badge>
            )}
          </div>
        </div>
        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
          window {slot.window} · {fmtAge(slot.generated_at)}
        </p>

        {/* index briefs */}
        <div className="mt-2 space-y-1.5">
          <IndexMini b={nifty} />
          <IndexMini b={bn} />
        </div>

        {/* Hansal strike rec */}
        <div className={cn(
          "mt-2 rounded-md border px-2 py-1.5",
          slot.hansal_ok ? "border-primary/30 bg-primary/5" : "border-border bg-card/40",
        )}>
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Brain className="h-3 w-3 text-primary" /> Hansal strike rec
          </p>
          {slot.hansal_ok && hansalText ? (
            <p className="mt-1 font-mono text-[11px] leading-snug text-foreground/90 line-clamp-4 whitespace-pre-wrap">
              {hansalText}
            </p>
          ) : (
            <p className="mt-1 font-mono text-[10px] text-muted-foreground">
              {slot.ok ? "Hansal unavailable for this slot" : (slot.error || "brief failed")}
            </p>
          )}
        </div>
      </Card>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport>
            <Dialog.Popup className="relative w-full max-w-2xl rounded-xl border border-border bg-[#151820] p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h2 className="font-mono text-base font-semibold text-white flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-primary" />
                    {slot.slot} IST · {slot.label || SLOT_LABELS[slot.slot] || ""}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    window {slot.window} · generated {fmtAge(slot.generated_at)} ·{" "}
                    {slot.whatsapp_sent ? "WhatsApp pushed" : "WhatsApp not sent"}
                  </p>
                </div>
                <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-white transition-colors" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* index briefs expanded */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                {[nifty, bn].filter(Boolean).map((b) => (
                  <div key={b!.symbol} className="rounded-lg border border-border/60 bg-card/50 p-3">
                    <p className={cn("font-mono text-xs font-semibold flex items-center gap-1", dirColor(b!.direction))}>
                      {dirIcon(b!.direction)} {b!.symbol} · {b!.direction} ({b!.rating}, {(b!.confidence != null ? (b!.confidence * 100).toFixed(0) : "—")}%)
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <span><LogIn className="inline h-2.5 w-2.5 mr-0.5" />entry {fmtNum(b!.entry)}</span>
                      <span className="text-red-300"><Shield className="inline h-2.5 w-2.5 mr-0.5" />SL {fmtNum(b!.stop_loss)}</span>
                      <span className="text-emerald-300"><Target className="inline h-2.5 w-2.5 mr-0.5" />tgt {fmtNum(b!.target)}</span>
                      <span>tf {b!.timeframe ?? "—"}</span>
                      <span>R:R {b!.r_r ?? "—"}</span>
                    </div>
                    {b!.regime_hint && (
                      <p className="mt-1.5 font-mono text-[10px] text-foreground/70 leading-snug">
                        <span className="text-muted-foreground">regime hint: </span>{b!.regime_hint}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Hansal full rec */}
              <div className={cn("rounded-lg border p-4", slot.hansal_ok ? "border-primary/30 bg-primary/5" : "border-border bg-card")}>
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1 mb-2">
                  <Brain className="h-3 w-3 text-primary" /> Hansal strike recommendation
                </p>
                {slot.hansal_ok && hansalText ? (
                  <p className="font-mono text-xs leading-relaxed text-foreground/95 whitespace-pre-wrap">{hansalText}</p>
                ) : (
                  <p className="font-mono text-xs text-muted-foreground flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5" /> {slot.ok ? "Hansal did not return a rec for this slot" : (slot.error || "brief failed")}
                  </p>
                )}
              </div>

              <p className="mt-5 text-[10px] text-muted-foreground leading-relaxed">
                Tauric multi-agent directional brief → Hansal (regime + playbook + risk-rule vetting) →
                credit-spread strike recs for the {slot.window} IST window. Advisory only - paper recs, do
                NOT place live trades. Cross-reference with your own sizing rules before acting.
              </p>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function EmptyCard() {
  return (
    <Card className="rounded-lg border-dashed border-muted-foreground/40 bg-card/40 px-3 py-6 text-center">
      <Clock className="h-5 w-5 text-muted-foreground mx-auto mb-2" />
      <p className="font-mono text-xs text-muted-foreground">No intraday strikes yet</p>
      <p className="font-mono text-[10px] text-muted-foreground/70 mt-1">
        Pipeline fires 09:00 / 11:30 / 14:00 IST on trading days
      </p>
    </Card>
  );
}

export function IndexStrikesCard() {
  const q = useIndexStrikes();
  const data = q.data;
  const slots = data?.slots ?? [];
  const isLoading = q.isLoading;
  const isError = q.isError;

  return (
    <section aria-label="Intraday index strike recommendations" className="mb-2">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
            Intraday Index Strikes
          </h2>
          <Badge variant="outline" className="border-orange-500/40 text-[9px] text-orange-300 px-1 py-0">
            Tauric x Hansal · 3x/day
          </Badge>
          {data?.date && (
            <span className="font-mono text-[9px] text-muted-foreground flex items-center gap-0.5">
              <Clock className="h-2.5 w-2.5" />
              {data.date} {data.updated_at && `· ${fmtAge(data.updated_at)}`}
            </span>
          )}
        </div>
        <p className="text-[9px] font-mono text-muted-foreground">
          {isLoading
            ? "loading…"
            : isError
            ? "fetch error"
            : slots.length > 0
            ? `${slots.length} slot${slots.length > 1 ? "s" : ""} · WA ${data?.whatsapp_to ?? ""}`
            : "awaiting first fire"}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {isLoading ? (
          <div className="col-span-full flex items-center gap-2 text-muted-foreground font-mono text-xs py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> loading index strikes…
          </div>
        ) : slots.length === 0 ? (
          <div className="col-span-full">
            <EmptyCard />
          </div>
        ) : (
          slots.map((s) => <SlotCard key={s.slot} slot={s} />)
        )}
      </div>
    </section>
  );
}