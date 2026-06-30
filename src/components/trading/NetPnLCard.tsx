"use client";

/**
 * NetPnLCard — Actual realized P&L after commissions + GST.
 * Displays net P&L prominently; clicking opens a modal with the full breakdown
 * (realized, base fee, GST, net, per-instrument, per-month).
 *
 * Used on /trading page (not /overview).
 *
 * Props:
 *   source: 'btcusd' | 'indian-fno' | 'indian-stocks' | 'us-stocks'
 *
 * Data source: /api/trading/realized-pnl?source=<source>
 * Computes: realized_pnl_inr - commission_inr (incl. 18% GST) = net_pnl_inr
 *
 * Empty state: cards for sources with no trades render flat ("—" + "no trades")
 * and the modal shows a helpful empty-state message. They auto-populate when the
 * corresponding ingest pipeline writes entries to the ledger.
 */

import { useState } from "react";
import { useRealizedPnl } from "@/lib/query-client";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, X, Info } from "lucide-react";

type Source = "btcusd" | "indian-fno" | "indian-stocks" | "us-stocks";

const SOURCE_META: Record<
  Source,
  { title: string; label: string; emptyMessage: string; footnote: string; instruments: string[] }
> = {
  "btcusd": {
    title: "BTCUSD Net P&L",
    label: "BTCUSD",
    emptyMessage: "No BTCUSD trades yet.",
    footnote:
      "Source: Delta Exchange BTCUSD perpetual fills (auto-ingested, FIFO matching). Commissions include maker/taker fees + 18% Indian IGST.",
    instruments: ["BTCUSD", "ETHUSD"],
  },
  "indian-fno": {
    title: "Indian F&O Net P&L",
    label: "Indian F&O",
    emptyMessage: "No F&O trades yet.",
    footnote:
      "Source: IndMoney F&O tax reports (Hansal). Per-trade gains already net of brokerage + STT + GST.",
    instruments: [
      "NIFTY",
      "SENSEX",
      "BANKNIFTY",
      "FINNIFTY",
      "MIDCPNIFTY",
      "BANKEX",
      "F&O_SUMMARY",
    ],
  },
  "indian-stocks": {
    title: "Indian Stocks Net P&L",
    label: "Indian Stocks",
    emptyMessage:
      "No Indian stock (equity delivery) trades yet. This card will populate automatically when an IndMoney equity-delivery ingest writes entries with source='indmoney-stocks'.",
    footnote:
      "Source: IndMoney equity delivery trades (future ingest pipeline). Trades settle T+1 in INR; brokerage + STT + GST applied per trade.",
    instruments: [],
  },
  "us-stocks": {
    title: "US Stocks Net P&L",
    label: "US Stocks",
    emptyMessage:
      "No US stock trades yet. This card will populate automatically when a US-broker ingest (e.g. Interactive Brokers, Robinhood) writes entries with source='us-stocks'.",
    footnote:
      "Source: US broker fills (future ingest pipeline). P&L converted to INR using daily FX. Commissions include broker fees + any SEC/FINRA TAFF charged on sells.",
    instruments: [],
  },
};

export function NetPnLCard({ source }: { source: Source }) {
  const realizedQ = useRealizedPnl(30_000, source);
  const realized = realizedQ.data;
  const [open, setOpen] = useState(false);
  const meta = SOURCE_META[source];

  // Force a fresh fetch when the modal opens so byMonth is always current
  const handleOpen = () => {
    realizedQ.refetch();
    setOpen(true);
  };

  // Pull the source-specific data from the API response
  const src = realized?.totalsBySource?.[source];
  const realizedInr = src?.pnlInr ?? 0;
  const commissionInr = src?.commissionInr ?? 0;
  const netInr = src?.netInr ?? (realizedInr - commissionInr);
  const fx = realized?.totals?.fxUsed ?? 85;
  const tradeCount = src?.tradeCount ?? 0;
  const wins = src?.wins ?? 0;
  const losses = src?.losses ?? 0;
  const isEmpty = tradeCount === 0;

  // GST is already inside `commissionInr` from the ingest. Show gross GST portion.
  const gstInr = commissionInr * 18 / 118;
  const baseFeeInr = commissionInr - gstInr;
  const isProfit = netInr > 0;
  const isLoss = netInr < 0;

  return (
    <>
      <Card
        className={cn(
          "rounded-lg border-border bg-card px-1.5 py-1 cursor-pointer hover:bg-card/80 transition-colors",
          isEmpty && "border-dashed border-muted-foreground/40 opacity-90 hover:opacity-100"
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
        aria-label={`${meta.label} net realized P&L after fees — click for breakdown`}
      >
        <div className="flex items-center justify-between gap-1">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            {meta.title}
          </p>
          <Badge
            variant="outline"
            className={cn(
              "text-[8px] px-1 py-0",
              isEmpty
                ? "text-muted-foreground border-border"
                : isProfit
                ? "text-positive border-positive/30"
                : isLoss
                ? "text-negative border-negative/30"
                : "text-muted-foreground border-border"
            )}
          >
            {isEmpty ? "NO DATA" : isProfit ? "PROFIT" : isLoss ? "LOSS" : "FLAT"}
          </Badge>
        </div>
        <p
          className={cn(
            "mt-0.5 font-mono text-base font-semibold tabular-nums leading-tight",
            isEmpty
              ? "text-muted-foreground"
              : isProfit
              ? "text-positive"
              : isLoss
              ? "text-negative"
              : "text-foreground"
          )}
        >
          {isEmpty ? (
            <>₹—</>
          ) : (
            <>
              {netInr >= 0 ? "+" : "-"}₹
              {Math.abs(Math.round(netInr)).toLocaleString("en-IN")}
            </>
          )}
        </p>
        <p className="mt-0 text-[10px] font-mono text-muted-foreground leading-tight">
          {isEmpty
            ? `${tradeCount} trades · click for details`
            : `₹@${fx} · ${tradeCount} trades · click for breakdown`}
        </p>
      </Card>

      {/* Breakdown modal */}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop />
          <Dialog.Viewport>
            <Dialog.Popup className="relative w-full max-w-lg rounded-xl border border-border bg-[#151820] p-6 shadow-2xl">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h2 className="font-mono text-base font-semibold text-white">
                    {meta.label} Net P&L Breakdown
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Realized P&L minus total commissions (incl. GST)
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

              {/* Big number */}
              <div
                className={cn(
                  "rounded-lg border p-4 mb-4",
                  isEmpty
                    ? "border-border bg-card"
                    : isProfit
                    ? "border-positive/30 bg-positive/5"
                    : isLoss
                    ? "border-negative/30 bg-negative/5"
                    : "border-border bg-card"
                )}
              >
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {meta.label} Net Realized P&L
                </p>
                <p
                  className={cn(
                    "mt-1 font-mono text-3xl font-bold tabular-nums leading-none",
                    isEmpty
                      ? "text-muted-foreground"
                      : isProfit
                      ? "text-positive"
                      : isLoss
                      ? "text-negative"
                      : "text-foreground"
                  )}
                >
                  {isEmpty ? (
                    <span className="flex items-center gap-2">
                      <Info className="h-5 w-5 text-muted-foreground" />₹—
                    </span>
                  ) : (
                    <>
                      {isProfit && <TrendingUp className="inline h-6 w-6 mr-1 -mt-1" />}
                      {isLoss && <TrendingDown className="inline h-6 w-6 mr-1 -mt-1" />}
                      {netInr >= 0 ? "+" : "-"}₹
                      {Math.abs(Math.round(netInr)).toLocaleString("en-IN")}
                    </>
                  )}
                </p>
                <p className="mt-2 text-[10px] font-mono text-muted-foreground">
                  FX: ₹{fx}/USD · {tradeCount} trades ({wins}W / {losses}L)
                </p>
              </div>

              {/* Empty-state message for sources with no data */}
              {isEmpty && (
                <div className="rounded-md border border-border/50 bg-card/40 px-3 py-3 mb-4">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {meta.emptyMessage}
                  </p>
                </div>
              )}

              {/* Breakdown rows — only meaningful when there are trades */}
              {!isEmpty && (
                <div className="space-y-1.5">
                  <BreakdownRow
                    label="Realized P&L (gross)"
                    value={realizedInr}
                    positive={realizedInr >= 0}
                  />
                  <BreakdownRow
                    label="Base commission"
                    value={-baseFeeInr}
                    positive={false}
                    muted
                  />
                  <BreakdownRow
                    label="GST @ 18% (IGST)"
                    value={-gstInr}
                    positive={false}
                    muted
                  />
                  <div className="my-2 border-t border-border/50" />
                  <BreakdownRow
                    label="Total commissions + GST"
                    value={-commissionInr}
                    positive={false}
                    bold
                  />
                  <div className="my-2 border-t border-border" />
                  <BreakdownRow
                    label="Net = Realized − Fees"
                    value={netInr}
                    positive={netInr >= 0}
                    bold
                    large
                  />
                </div>
              )}

              {/* Per-instrument breakdown (filtered to instruments this source traded) */}
              {!isEmpty && realized?.totalsByInstrument && (
                <div className="mt-5 pt-4 border-t border-border/50">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
                    By Instrument
                  </p>
                  <div className="space-y-1">
                    {Object.entries(realized.totalsByInstrument).map(([inst, t]: [string, any]) => {
                      if (!t.tradeCount) return null;
                      // Filter by source-aware instrument allowlist
                      const allowList = meta.instruments;
                      if (allowList.length > 0 && !allowList.includes(inst)) return null;
                      return (
                        <div
                          key={inst}
                          className="grid grid-cols-4 gap-2 text-[11px] font-mono"
                        >
                          <span className="text-muted-foreground">{inst}</span>
                          <span
                            className={cn(
                              "text-right tabular-nums",
                              (t.netInr ?? 0) >= 0 ? "text-positive" : "text-negative"
                            )}
                          >
                            {t.netInr != null
                              ? `${t.netInr >= 0 ? "+" : "-"}₹${Math.abs(
                                  Math.round(t.netInr)
                                ).toLocaleString("en-IN")}`
                              : "—"}
                          </span>
                          <span className="text-right tabular-nums text-muted-foreground">
                            ₹
                            {Math.round(t.commissionInr ?? 0).toLocaleString("en-IN")}
                          </span>
                          <span className="text-right tabular-nums text-muted-foreground">
                            {t.wins}W/{t.losses}L
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-2 text-[9px] font-mono text-muted-foreground">
                    <span></span>
                    <span className="text-right">net INR</span>
                    <span className="text-right">fees</span>
                    <span className="text-right">w/l</span>
                  </div>
                </div>
              )}

              {/* Month-wise breakdown — net P&L per month */}
              {!isEmpty && realized?.byMonth && Object.keys(realized.byMonth).length > 0 && (
                <div className="mt-5 pt-4 border-t border-border/50">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
                    By Month
                  </p>
                  <div className="space-y-1">
                    {Object.entries(realized.byMonth)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([month, m]: [string, any]) => (
                        <div
                          key={month}
                          className="grid grid-cols-2 gap-2 text-[11px] font-mono py-0.5"
                        >
                          <span className="text-muted-foreground">
                            {month} · {m.tradeCount} trades
                          </span>
                          <span
                            className={cn(
                              "text-right tabular-nums font-semibold",
                              (m.netInr ?? 0) >= 0 ? "text-positive" : "text-negative"
                            )}
                          >
                            {m.netInr != null
                              ? `${m.netInr >= 0 ? "+" : "-"}₹${Math.abs(
                                  Math.round(m.netInr)
                                ).toLocaleString("en-IN")}`
                              : "—"}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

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

function BreakdownRow({
  label,
  value,
  positive,
  bold,
  large,
  muted,
}: {
  label: string;
  value: number;
  positive: boolean;
  bold?: boolean;
  large?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 items-baseline">
      <span
        className={cn(
          "font-mono text-xs",
          muted ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "font-mono tabular-nums text-right",
          large ? "text-base font-bold" : bold ? "text-sm font-semibold" : "text-xs",
          positive ? "text-positive" : "text-negative"
        )}
      >
        {value >= 0 ? "+" : "-"}₹
        {Math.abs(Math.round(value)).toLocaleString("en-IN")}
      </span>
    </div>
  );
}