"use client";

import { useLivePositions, useRealizedPnl } from "@/lib/query-client";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * PnlCardsRow — compact 5-card row for the overview page.
 * Order: Total Capital | Realized P&L | NIFTY Unrealized | BANKNIFTY Unrealized | BTCUSD Unrealized.
 * Sizing tuned to fit on one row at lg+ with breathing room.
 */
export function PnlCardsRow() {
  const liveQ = useLivePositions(5_000);
  const realizedQ = useRealizedPnl(30_000);
  const live = liveQ.data;
  const realized = realizedQ.data;

  const totalInr = live?.capital?.totalInr ?? 0;
  const realizedInr = realized?.totals?.pnlInr ?? 0;
  // Net realized P&L (after commissions + GST) across all sources
  const realizedNetInr = realized?.totals?.netInr ?? realizedInr;
  const bySource = realized?.totalsBySource || {};
  const deltaNet = bySource.delta?.netInr ?? 0;
  const indmoneyNet = bySource['indian-fno']?.netInr ?? 0;
  const nifty = live?.totals?.niftyUnrealized ?? 0;
  const banknifty = live?.totals?.bankniftyUnrealized ?? 0;
  const btcusd = live?.totals?.btcusdUnrealized ?? 0;
  const usdInr = Number(process.env.NEXT_PUBLIC_USD_TO_INR || live?.capital?.fxUsed || 85);
  // Net P/L = realized (INR) + NIFTY/BANKNIFTY unrealized (INR) + BTCUSD unrealized (USD → INR)
  const netPlInr = realizedInr + nifty + banknifty + btcusd * usdInr;

  return (
    <section className="grid grid-cols-2 gap-1 md:grid-cols-3 lg:grid-cols-6">
      {/* Total Capital */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Total Capital</p>
          <Badge variant="outline" className="border-border text-[8px] text-muted-foreground px-1 py-0">all</Badge>
        </div>
        <p className="mt-0.5 font-mono text-base font-semibold text-foreground tabular-nums leading-tight">
          ₹{Math.round(totalInr).toLocaleString("en-IN")}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          ${(live?.capital?.delta?.balance ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ·
          {" "}₹{(live?.capital?.dhan?.balance ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
        </p>
        {!live?.capital?.indmoney?.ok && (
          <p className="mt-0 text-[10px] text-amber-500/80">IndMoney manual</p>
        )}
      </Card>

      {/* Realized P&L (combined Delta + IndMoney, after fees) */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Realized P&L</p>
          <Badge variant="outline" className="border-border text-[8px] text-muted-foreground px-1 py-0">
            ₹@{realized?.totals?.fxUsed || 85}
          </Badge>
        </div>
        <p className={cn(
          "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight",
          realizedNetInr >= 0 ? "text-positive" : "text-negative"
        )}>
          {realizedNetInr >= 0 ? "+" : "-"}₹{Math.abs(Math.round(realizedNetInr)).toLocaleString("en-IN")}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          {realized?.totals?.tradeCount
            ? `${realized.totals.wins}W / ${realized.totals.losses}L · ${realized.totals.tradeCount} closed`
            : "No closed trades"}
        </p>
        <p className="mt-0 text-[9px] font-mono text-muted-foreground leading-tight">
          Δ {(deltaNet >= 0 ? "+" : "-")}₹{Math.abs(Math.round(deltaNet)).toLocaleString("en-IN")} · IM {(indmoneyNet >= 0 ? "+" : "-")}₹{Math.abs(Math.round(indmoneyNet)).toLocaleString("en-IN")}
        </p>
      </Card>

      {/* NIFTY Unrealized */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">NIFTY Unrealized</p>
          <Badge variant="outline" className="border-border text-[8px] text-muted-foreground px-1 py-0">live</Badge>
        </div>
        <p className={cn(
          "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight",
          nifty >= 0 ? "text-positive" : "text-negative"
        )}>
          {nifty >= 0 ? "+" : "-"}₹{Math.abs(nifty).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          {live?.byInstrument?.nifty?.length
            ? `${live.byInstrument.nifty.length} open`
            : "No positions"}
        </p>
      </Card>

      {/* BANKNIFTY Unrealized */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">BANKNIFTY Unrealized</p>
          <Badge variant="outline" className="border-border text-[8px] text-muted-foreground px-1 py-0">live</Badge>
        </div>
        <p className={cn(
          "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight",
          banknifty >= 0 ? "text-positive" : "text-negative"
        )}>
          {banknifty >= 0 ? "+" : "-"}₹{Math.abs(banknifty).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          {live?.byInstrument?.banknifty?.length
            ? `${live.byInstrument.banknifty.length} open`
            : "No positions"}
        </p>
      </Card>

      {/* BTCUSD Unrealized */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">BTCUSD Unrealized</p>
          <Badge variant="outline" className="border-border text-[8px] text-muted-foreground px-1 py-0">delta</Badge>
        </div>
        <p className={cn(
          "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight",
          btcusd >= 0 ? "text-positive" : "text-negative"
        )}>
          {btcusd >= 0 ? "+" : "-"}US${Math.abs(btcusd).toLocaleString("en-US", { maximumFractionDigits: 2 })}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          {live?.byInstrument?.btcusd?.length
            ? `${live.byInstrument.btcusd.length} open · ${live.sources.delta.ok ? "live" : "stale"}`
            : "No positions"}
        </p>
      </Card>

      {/* Net P/L Meter — Design A: radial arc gauge (true speedometer).
          Half-circle arc, needle swings left on loss, right on profit. */}
      <Card className="rounded-lg border-border bg-card px-1.5 py-1.5">
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Net P/L</p>
          <Badge
            variant="outline"
            className={cn(
              "text-[8px] px-1 py-0",
              netPlInr > 0 ? "text-positive border-positive/30"
              : netPlInr < 0 ? "text-negative border-negative/30"
              : "text-muted-foreground border-border"
            )}
          >
            {netPlInr > 0 ? "PROFIT" : netPlInr < 0 ? "LOSS" : "FLAT"}
          </Badge>
        </div>
        {(() => {
          // Map netPlInr to angle on a 180° arc.
          // ratio ∈ [-1, 1] where ±1 = full scale (DAILY_TARGET = ₹1,500).
          // Angle: -90° (full left) ↔ 0° (center, top) ↔ +90° (full right).
          const DAILY_TARGET = 1500;
          const ratio = Math.max(-1, Math.min(1, netPlInr / DAILY_TARGET));
          const angleDeg = ratio * 90; // -90 .. +90
          const RADIUS = 22; // SVG radius
          const CX = 30; // SVG center x
          const CY = 26; // SVG center y (arc origin, needle pivots here)
          // Arc path: from (-R, 0) to (+R, 0) through (0, -R) — a 180° arc on top.
          const arcD = `M ${CX - RADIUS} ${CY} A ${RADIUS} ${RADIUS} 0 0 1 ${CX + RADIUS} ${CY}`;
          // Needle endpoint: angle 0 = pointing up (12 o'clock),
          // -90° = pointing left (9 o'clock), +90° = pointing right (3 o'clock).
          // Standard math angle: 0° = up, positive = clockwise.
          const rad = (angleDeg - 90) * Math.PI / 180;
          const needleX = CX + RADIUS * Math.cos(rad);
          const needleY = CY + RADIUS * Math.sin(rad);
          const isProfit = netPlInr > 0;
          const isLoss = netPlInr < 0;
          return (
            <div className="mt-1 flex flex-col items-center">
              <svg viewBox="0 0 60 32" className="w-full h-12">
                <defs>
                  <linearGradient id="gaugeGradProfit" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="rgba(0,230,118,0.15)" />
                    <stop offset="100%" stopColor="rgba(0,230,118,0.85)" />
                  </linearGradient>
                  <linearGradient id="gaugeGradLoss" x1="100%" y1="0%" x2="0%" y2="0%">
                    <stop offset="0%" stopColor="rgba(255,23,68,0.15)" />
                    <stop offset="100%" stopColor="rgba(255,23,68,0.85)" />
                  </linearGradient>
                </defs>
                {/* Background arc (dim full arc) */}
                <path d={arcD} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" strokeLinecap="round" />
                {/* Profit half arc (right side) — drawn from center to right edge */}
                <path
                  d={`M ${CX} ${CY} A ${RADIUS} ${RADIUS} 0 0 1 ${CX + RADIUS} ${CY}`}
                  fill="none"
                  stroke="url(#gaugeGradProfit)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {/* Loss half arc (left side) — drawn from left edge to center */}
                <path
                  d={`M ${CX - RADIUS} ${CY} A ${RADIUS} ${RADIUS} 0 0 1 ${CX} ${CY}`}
                  fill="none"
                  stroke="url(#gaugeGradLoss)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                {/* Tick marks at -90°, -45°, 0°, +45°, +90° */}
                {[-90, -45, 0, 45, 90].map((deg) => {
                  const tRad = (deg - 90) * Math.PI / 180;
                  const x1 = CX + (RADIUS - 4) * Math.cos(tRad);
                  const y1 = CY + (RADIUS - 4) * Math.sin(tRad);
                  const x2 = CX + (RADIUS + 1) * Math.cos(tRad);
                  const y2 = CY + (RADIUS + 1) * Math.sin(tRad);
                  return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />;
                })}
                {/* Needle */}
                <line
                  x1={CX} y1={CY} x2={needleX} y2={needleY}
                  stroke={isProfit ? "rgb(0,230,118)" : isLoss ? "rgb(255,23,68)" : "rgb(148,163,184)"}
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
                {/* Center pivot */}
                <circle cx={CX} cy={CY} r="1.6" fill="rgba(255,255,255,0.7)" />
              </svg>
              <div className="mt-0.5 text-[8px] font-mono text-muted-foreground tabular-nums leading-none">
                <span className="text-negative/70">−₹1.5K</span>
                <span className="mx-1.5">·</span>
                <span>0</span>
                <span className="mx-1.5">·</span>
                <span className="text-positive/70">+₹1.5K</span>
              </div>
            </div>
          );
        })()}
        <p className="mt-1 text-[10px] font-mono leading-tight text-center">
          {netPlInr > 0 && <span className="text-positive">▲ profit</span>}
          {netPlInr < 0 && <span className="text-negative">▼ loss</span>}
          {netPlInr === 0 && <span className="text-muted-foreground">▬ flat</span>}
        </p>
      </Card>
    </section>
  );
}