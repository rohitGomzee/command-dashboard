"use client";

/**
 * DhanLivePanel — UI for the P1d live-order scaffold.
 *
 * Read-only snapshot of /api/dhan/orders (mode, kill-switch, risk-caps,
 * orders-today, token status) + two operator actions:
 *   - toggle the kill-switch (PATCH /api/dhan/kill-switch)
 *   - refresh the Dhan token (POST /api/dhan/token) — token is sent once,
 *     never displayed back; the field clears on submit.
 *
 * Paper-first: until LIVE_TRADING_ENABLED + kill-switch disengaged, the panel
 * shows PAPER / ENGAGED (blocked). The component cannot flip the MODE gate —
 * that requires an env edit + restart by Rohit — so the UI is honest about it.
 */

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldX, ShieldCheck, KeyRound, Loader2 } from "lucide-react";
import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface KillSwitch { engaged: boolean; reason: string | null; at: number; by: string | null; }
interface RiskCaps {
  maxOrderValueInr: number; maxOpenPositions: number; maxOrdersPerDay: number;
  dailyLossLimitInr: number; allowedSegments: string[];
}
interface TokenStatus {
  configured: boolean; clientId: string | null; source: "file" | "env" | "none";
  expiresAt: number | null; expiresInHours: number | null; needsRefresh: boolean;
}
interface OrderAuditEntry {
  at: number; istDate: string; outcome: string; reason?: string;
  underlying?: string; transactionType?: string; quantity?: number; dhanOrderId?: string;
}
interface Panel {
  mode: "paper" | "live";
  liveTradingEnabled: boolean;
  killSwitch: KillSwitch;
  caps: RiskCaps;
  ordersToday: number;
  token: TokenStatus;
  recentOrders: OrderAuditEntry[];
}

const fmtINR = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function DhanLivePanel() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showRefresh, setShowRefresh] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [tokenClientId, setTokenClientId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/dhan/orders", { cache: "no-store" });
      if (r.ok) setPanel(await r.json());
    } catch { /* keep last */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000); // 15s snapshot poll
    return () => clearInterval(t);
  }, [load]);

  async function toggleKill() {
    if (!panel) return;
    const nextEngaged = !panel.killSwitch.engaged;
    // Disengaging is the act that lets live orders through (still gated by MODE).
    if (!nextEngaged && !confirm(
      `Disengage kill-switch? Live orders will be allowed IF LIVE_TRADING_ENABLED is also on (currently ${panel.liveTradingEnabled ? "ON" : "OFF"}).\n\nEngage again anytime to re-block.`
    )) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/dhan/kill-switch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engaged: nextEngaged, reason: nextEngaged ? "re-engaged from UI" : "disengaged from UI", by: "ui" }),
      });
      if (r.ok) { setMsg(`Kill-switch ${nextEngaged ? "ENGAGED (trading blocked)" : "DISENGAGED"}`); await load(); }
      else setMsg("Kill-switch update failed");
    } finally { setBusy(false); }
  }

  async function submitToken(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/dhan/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenInput.trim(), clientId: tokenClientId.trim() || undefined }),
      });
      const j = await r.json();
      if (r.ok) {
        setMsg(`Token stored — expires in ${j.expiresInHours ?? "?"}h (source: ${j.source})`);
        setTokenInput(""); setShowRefresh(false);
        await load();
      } else {
        setMsg(j.error || "Token refresh failed");
      }
    } finally { setBusy(false); }
  }

  const mode = panel?.mode ?? "paper";
  const ks = panel?.killSwitch;
  const caps = panel?.caps;
  const tok = panel?.token;
  const ordersToday = panel?.ordersToday ?? 0;
  const ordersCap = caps?.maxOrdersPerDay ?? 0;

  return (
    <Card className="rounded-lg ring-foreground/10">
      <CardHeader className="border-b">
        <div className="flex items-center gap-2">
          <ShieldCheck className={cn("h-4 w-4", mode === "live" ? "text-positive" : "text-amber-500")} />
          <CardTitle className="font-mono text-sm font-semibold uppercase tracking-wide">Dhan Live Scaffold</CardTitle>
          <Badge variant="outline" className={cn(
            "text-[10px]",
            mode === "live" ? "border-positive/40 text-positive" : "border-amber-500/40 text-amber-500"
          )}>
            {mode === "live" ? "LIVE" : "PAPER"}
          </Badge>
        </div>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={() => load()} disabled={loading} className="h-7 px-2 text-xs">
            <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-4 pt-3">
        {loading && !panel ? (
          <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Loading scaffold status…
          </div>
        ) : !panel ? (
          <p className="py-4 text-xs text-muted-foreground">Unable to reach /api/dhan/orders.</p>
        ) : (
          <>
            {/* MODE gate reminder */}
            <div className={cn(
              "rounded-md border px-3 py-2 text-[11px]",
              panel.liveTradingEnabled
                ? "border-positive/40 bg-positive/10 text-positive"
                : "border-amber-500/40 bg-amber-500/10 text-amber-600"
            )}>
              {panel.liveTradingEnabled
                ? "LIVE_TRADING_ENABLED is ON. Orders pass the MODE gate IF the kill-switch is disengaged."
                : "LIVE_TRADING_ENABLED is OFF (env). To go live: set LIVE_TRADING_ENABLED=true in .env.local and restart, then disengage the kill-switch."}
            </div>

            {/* Kill-switch */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {ks?.engaged ? <ShieldX className="h-4 w-4 text-negative" /> : <ShieldCheck className="h-4 w-4 text-positive" />}
                <div>
                  <p className="font-mono text-xs font-medium">Kill-switch</p>
                  <p className="text-[10px] text-muted-foreground">{ks?.engaged ? "ENGAGED — live trading blocked" : "DISENGAGED — gate open (subject to MODE)"}</p>
                </div>
              </div>
              <Button
                onClick={toggleKill}
                disabled={busy}
                variant={ks?.engaged ? "destructive" : "outline"}
                size="sm"
                className="h-7 px-3 text-xs"
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : ks?.engaged ? "Disengage" : "Engage"}
              </Button>
            </div>

            {/* Risk caps */}
            {caps && (
              <div>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Risk Caps</p>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <Cap label="Per order" value={fmtINR(caps.maxOrderValueInr)} />
                  <Cap label="Open positions" value={`${caps.maxOpenPositions}`} />
                  <Cap label="Orders/day" value={`${ordersToday} / ${caps.maxOrdersPerDay}`} warn={ordersToday >= caps.maxOrdersPerDay} />
                  <Cap label="Daily loss limit" value={fmtINR(caps.dailyLossLimitInr)} />
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  Segments: {caps.allowedSegments.join(" · ")}
                </p>
              </div>
            )}

            {/* Token status */}
            {tok && (
              <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Dhan Token</span>
                  </div>
                  <Badge variant="outline" className={cn(
                    "text-[10px]",
                    tok.configured ? "border-positive/40 text-positive" : "border-negative/40 text-negative"
                  )}>
                    {tok.configured ? "configured" : "missing"}
                  </Badge>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                  <span>client: <span className="font-mono text-foreground">{tok.clientId ?? "—"}</span></span>
                  <span>source: <span className="font-mono text-foreground">{tok.source}</span></span>
                  <span>expires in: <span className={cn("font-mono", tok.needsRefresh ? "text-amber-500" : "text-foreground")}>
                    {tok.expiresInHours != null ? `${tok.expiresInHours}h` : "unknown"}
                  </span></span>
                  <span>refresh: <span className={cn("font-mono", tok.needsRefresh ? "text-amber-500" : "text-foreground")}>
                    {tok.needsRefresh ? "needed" : "ok"}
                  </span></span>
                </div>
                <button
                  onClick={() => setShowRefresh((v) => !v)}
                  className="mt-2 text-[10px] text-primary hover:underline"
                >
                  {showRefresh ? "Cancel refresh" : "Refresh token (paste new JWT)"}
                </button>
                {showRefresh && (
                  <form onSubmit={submitToken} className="mt-2 space-y-1.5">
                    <textarea
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="paste fresh Dhan JWT here — never displayed back"
                      rows={2}
                      className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[10px] text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:outline-none"
                    />
                    <input
                      value={tokenClientId}
                      onChange={(e) => setTokenClientId(e.target.value)}
                      placeholder="client id (optional, defaults to env)"
                      className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[10px] text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:outline-none"
                    />
                    <Button type="submit" size="sm" disabled={busy || !tokenInput.trim()} className="h-7 px-3 text-xs">
                      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : "Store token"}
                    </Button>
                  </form>
                )}
              </div>
            )}

            {/* Recent orders (audit tail) */}
            {panel.recentOrders && panel.recentOrders.length > 0 && (
              <div>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Recent Order Attempts</p>
                <div className="space-y-1">
                  {panel.recentOrders.slice(-5).reverse().map((o, i) => (
                    <div key={i} className="flex items-center justify-between rounded bg-muted/20 px-2 py-1 text-[10px]">
                      <span className="font-mono">{o.underlying ?? "?"} {o.transactionType ?? ""} {o.quantity ?? ""}</span>
                      <Badge variant="outline" className={cn(
                        "text-[9px]",
                        o.outcome === "PLACED" ? "border-positive/40 text-positive"
                          : o.outcome === "BLOCKED" ? "border-amber-500/40 text-amber-500"
                          : "border-negative/40 text-negative"
                      )}>{o.outcome}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {msg && <p className="text-[11px] text-muted-foreground">{msg}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Cap({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5">
      <p className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-xs font-medium", warn ? "text-amber-500" : "text-foreground")}>{value}</p>
    </div>
  );
}