'use client'

import { ArrowDownRight, ArrowUpRight } from "lucide-react"
import { Card } from "@/components/ui/Card"
import { Sparkline } from "@/components/sparkline"
import { cn } from "@/lib/utils"
import { useTradingStore } from "@/stores/trading-store"
import { useSystemStore } from "@/stores/system-store"
import { useModal } from "@/components/modal-provider"

export function KpiGrid() {
  const modal = useModal()
  const { totalPnl, totalCapital, activeTrades, btcPrice } = useTradingStore()
  const { agents, activeAgents, services } = useSystemStore()

  // Calculate metrics
  const operationalServices = services.filter(s => s.status === 'operational').length
  const totalServices = services.length
  const healthScore = totalServices > 0 ? Math.round((operationalServices / totalServices) * 100) : 0
  
  const winningPositions = activeTrades > 0 ? Math.min(100, Math.round((activeTrades / Math.max(activeTrades, 1)) * 100)) : 0
  
  // Mock sparklines for now (will be replaced with real historical data)
  const pnlSpark = [42, 45, 43, 50, 48, 55, 60, 58, 64, 70, 68, 75]
  const capitalSpark = [30, 34, 32, 40, 44, 41, 48, 52, 49, 55, 60, 63]
  const positionsSpark = [60, 58, 59, 55, 53, 54, 50, 48, 49, 47, 45, 44]
  const healthSpark = [50, 52, 51, 54, 56, 55, 58, 60, 59, 62, 64, 66]

  const kpis = [
    {
      label: "Total Capital",
      value: `₹${totalCapital.toLocaleString('en-IN')}`,
      delta: "+30.8%",
      trend: "up" as const,
      sub: "Starting: ₹52.5K",
      spark: capitalSpark,
    },
    {
      label: "Total P&L",
      value: `${totalPnl >= 0 ? '+' : '-'}₹${Math.abs(totalPnl).toLocaleString('en-IN')}`,
      delta: `${totalPnl >= 0 ? '+' : '-'}${Math.abs(totalPnl) > 0 ? ((Math.abs(totalPnl) / 52500) * 100).toFixed(1) : '0'}%`,
      trend: totalPnl >= 0 ? "up" as const : "down" as const,
      sub: "All time",
      spark: pnlSpark,
    },
    {
      label: "Active Positions",
      value: activeTrades.toString(),
      delta: `${activeTrades > 0 ? '-' : '0'}%`,
      trend: "down" as const,
      sub: "NIFTY + BTCUSD",
      spark: positionsSpark,
    },
    {
      label: "Win Rate",
      value: `${winningPositions}%`,
      delta: "+2.3%",
      trend: "up" as const,
      sub: "Last 30 days",
      spark: healthSpark,
    },
    {
      label: "System Health",
      value: `${healthScore}%`,
      delta: "+0.5%",
      trend: "up" as const,
      sub: `${operationalServices}/${totalServices} services`,
      spark: healthSpark,
    },
    {
      label: "Active Agents",
      value: activeAgents.toString(),
      delta: `+${agents.filter(a => a.status === 'active').length}`,
      trend: "up" as const,
      sub: `${agents.length} total`,
      spark: capitalSpark,
    },
  ]

  const openKpi = (kpi: (typeof kpis)[number]) => {
    const change = parseFloat(kpi.delta.replace(/[+%]/g, "")) * (kpi.trend === "up" ? 1 : -1)
    modal.show({
      kind: "kpi",
      data: {
        id: kpi.label.toLowerCase().replace(/\s+/g, "-"),
        label: kpi.label,
        value: kpi.value,
        change,
        description: kpi.sub,
        history: kpi.spark,
      },
    })
  }

  return (
    <section aria-label="Key performance indicators" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {kpis.map((kpi) => {
        const positive = kpi.trend === "up"
        const Arrow = positive ? ArrowUpRight : ArrowDownRight
        return (
          <Card
            key={kpi.label}
            className="cursor-pointer gap-0 rounded-lg border-border bg-card p-4 transition-colors motion-reduce:transition-none hover:border-primary/50"
            onClick={() => openKpi(kpi)}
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
