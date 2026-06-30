'use client'

import { Card } from "@/components/ui/Card"
import { cn } from "@/lib/utils"
import { useSystemStore } from "@/stores/system-store"

const statusConfig: Record<
  string,
  { label: string; dot: string; text: string; bar: string }
> = {
  operational: { label: "Operational", dot: "bg-positive", text: "text-positive", bar: "bg-positive" },
  degraded: { label: "Degraded", dot: "bg-warning", text: "text-warning", bar: "bg-warning" },
  down: { label: "Down", dot: "bg-negative", text: "text-negative", bar: "bg-negative" },
  unknown: { label: "Unknown", dot: "bg-muted-foreground", text: "text-muted-foreground", bar: "bg-muted-foreground" },
}

export function SystemHealth() {
  const { services } = useSystemStore()
  const operational = services.filter(s => s.status === 'operational').length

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
          {operational}/{services.length} OK
        </span>
      </div>

      <ul className="divide-y divide-border">
        {services.map((item) => {
          const cfg = statusConfig[item.status] || statusConfig.unknown
          return (
            <li key={item.name} className="flex items-center gap-3 px-4 py-3">
              <span className={cn("size-2 shrink-0 rounded-full", cfg.dot)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm text-foreground">{item.name}</p>
                  <span className={cn("font-mono text-[11px] font-medium", cfg.text)}>{cfg.label}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  {item.load !== undefined ? (
                    <>
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn("h-full rounded-full", cfg.bar)}
                          style={{ width: `${item.load}%` }}
                        />
                      </div>
                      <span className="w-9 shrink-0 text-right font-mono text-[10px] text-muted-foreground tabular-nums">
                        {item.load}%
                      </span>
                    </>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">
                      {item.port ? `Port ${item.port}` : '—'}
                    </span>
                  )}
                </div>
              </div>
              <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:block">
                {item.uptime || ''}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
