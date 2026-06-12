import { ArrowDownRight, ArrowUpRight } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Sparkline } from "@/components/sparkline"
import { kpis } from "@/lib/dashboard-data"
import { cn } from "@/lib/utils"

export function KpiGrid() {
  return (
    <section aria-label="Key performance indicators" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {kpis.map((kpi) => {
        const positive = kpi.trend === "up"
        const Arrow = positive ? ArrowUpRight : ArrowDownRight
        return (
          <Card
            key={kpi.label}
            className="gap-0 rounded-lg border-border bg-card p-4 transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                {kpi.label}
              </p>
              <span
                className={cn(
                  "flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-medium",
                  positive ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative",
                )}
              >
                <Arrow className="size-3" aria-hidden="true" />
                {kpi.delta}
              </span>
            </div>

            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {kpi.value}
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{kpi.sub}</p>
              </div>
              <Sparkline data={kpi.spark} trend={kpi.trend} className="h-9 w-24 shrink-0" />
            </div>
          </Card>
        )
      })}
    </section>
  )
}
