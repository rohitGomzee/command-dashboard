'use client'

import { Card } from "@/components/ui/Card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { useTradingStore } from "@/stores/trading-store"

export function RecentTrades() {
  const { niftyPositions, cryptoPositions, lastUpdate } = useTradingStore()
  
  const allPositions = [...niftyPositions, ...cryptoPositions]

  return (
    <Card className="gap-0 overflow-hidden rounded-lg border-border bg-card p-0">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Live Positions</h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
            Real-time blotter{lastUpdate && ` • Updated ${lastUpdate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
        </div>
        <button
          type="button"
          className="rounded border border-border px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors motion-reduce:transition-none hover:border-primary/40 hover:text-primary"
        >
          View all
        </button>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Symbol</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Type</TableHead>
              <TableHead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Strike</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Entry</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Current</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Qty</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">P&L</TableHead>
              <TableHead className="text-right font-mono text-[10px] uppercase tracking-wider text-muted-foreground">% Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {allPositions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                  No active positions
                </TableCell>
              </TableRow>
            ) : (
              allPositions.map((pos, i) => (
                <TableRow key={i} className="border-border transition-colors motion-reduce:transition-none hover:bg-secondary/50">
                  <TableCell className="font-mono text-xs font-semibold text-foreground">{pos.symbol}</TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                        pos.type === 'CALL' || pos.type === 'FUTURE' ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative",
                      )}
                    >
                      {pos.type}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-foreground">{pos.strike || '-'}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-foreground tabular-nums">₹{pos.entry.toFixed(2)}</TableCell>
                  <TableCell className={cn(
                    "text-right font-mono text-xs tabular-nums",
                    pos.current > pos.entry ? "text-positive" : "text-negative"
                  )}>₹{pos.current.toFixed(2)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-foreground tabular-nums">{pos.qty}</TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-mono text-xs font-medium tabular-nums",
                      pos.pnl >= 0 ? "text-positive" : "text-negative",
                    )}
                  >
                    {pos.pnl >= 0 ? '+' : '-'}₹{Math.abs(pos.pnl).toLocaleString('en-IN')}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-mono text-xs tabular-nums",
                      pos.pnlPercent >= 0 ? "text-positive" : "text-negative",
                    )}
                  >
                    {pos.pnlPercent >= 0 ? '+' : ''}{pos.pnlPercent.toFixed(1)}%
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
