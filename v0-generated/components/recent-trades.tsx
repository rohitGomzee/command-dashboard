import { Card } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { trades, type Trade } from "@/lib/dashboard-data"
import { cn } from "@/lib/utils"

const statusStyle: Record<Trade["status"], string> = {
  Filled: "bg-positive/10 text-positive",
  Partial: "bg-warning/10 text-warning",
  Pending: "bg-muted text-muted-foreground",
}

export function RecentTrades() {
  return (
    <Card className="gap-0 overflow-hidden rounded-lg border-border bg-card p-0">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Recent Trades</h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
            Live execution blotter
          </p>
        </div>
        <button
          type="button"
          className="rounded border border-border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
        >
          View all
        </button>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Time</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Symbol</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Side</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Qty</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Price</TableHead>
              <TableHead className="hidden text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground md:table-cell">Value</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">P&amp;L</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {trades.map((t) => (
              <TableRow key={t.id} className="border-border transition-colors hover:bg-secondary/50">
                <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">{t.time}</TableCell>
                <TableCell className="font-mono text-xs font-semibold text-foreground">{t.symbol}</TableCell>
                <TableCell>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                      t.side === "BUY" ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative",
                    )}
                  >
                    {t.side}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono text-xs text-foreground tabular-nums">{t.qty}</TableCell>
                <TableCell className="text-right font-mono text-xs text-foreground tabular-nums">{t.price}</TableCell>
                <TableCell className="hidden text-right font-mono text-xs text-muted-foreground tabular-nums md:table-cell">{t.value}</TableCell>
                <TableCell
                  className={cn(
                    "text-right font-mono text-xs font-medium tabular-nums",
                    t.trend === "up" ? "text-positive" : "text-negative",
                  )}
                >
                  {t.pnl}
                </TableCell>
                <TableCell className="text-right">
                  <span className={cn("rounded px-1.5 py-0.5 font-mono text-[10px] font-medium", statusStyle[t.status])}>
                    {t.status}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
