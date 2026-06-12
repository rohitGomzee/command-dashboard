import { Card } from "@/components/ui/Card"
import { healthItems, type HealthItem } from "@/lib/dashboard-data"
import { cn } from "@/lib/utils"

const statusConfig: Record<
  HealthItem["status"],
  { label: string; dot: string; text: string; bar: string }
> = {
  operational: { label: "Operational", dot: "bg-positive", text: "text-positive", bar: "bg-positive" },
  degraded: { label: "Degraded", dot: "bg-warning", text: "text-warning", bar: "bg-warning" },
  down: { label: "Down", dot: "bg-negative", text: "text-negative", bar: "bg-negative" },
}

export function SystemHealth() {
  const operational = healthItems.filter((h) => h.status === "operational").length
  return (
    <Card className="gap-0 rounded-lg border-border bg-card p-0">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">System Health</h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
            Infrastructure &amp; connectivity
          </p>
        </div>
        <span className="rounded bg-secondary px-2 py-1 font-mono text-[11px] text-muted-foreground">
          {operational}/{healthItems.length} OK
        </span>
      </div>

      <ul className="divide-y divide-border">
        {healthItems.map((item) => {
          const cfg = statusConfig[item.status]
          return (
            <li key={item.name} className="flex items-center gap-3 px-4 py-3">
              <span className={cn("size-2 shrink-0 rounded-full", cfg.dot)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm text-foreground">{item.name}</p>
                  <span className={cn("font-mono text-[11px] font-medium", cfg.text)}>{cfg.label}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn("h-full rounded-full", cfg.bar)}
                      style={{ width: `${item.load}%` }}
                    />
                  </div>
                  <span className="w-9 shrink-0 text-right font-mono text-[10px] text-muted-foreground tabular-nums">
                    {item.load}%
                  </span>
                </div>
              </div>
              <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:block">
                {item.uptime}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
