"use client"

import { Bell, ChevronDown, Search } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"

const ticker = [
  { sym: "SPX", val: "5,842.31", chg: "+0.62%", up: true },
  { sym: "NDX", val: "20,418.7", chg: "+0.94%", up: true },
  { sym: "VIX", val: "13.84", chg: "-3.21%", up: false },
  { sym: "DXY", val: "104.22", chg: "+0.11%", up: true },
  { sym: "BTC", val: "$98,240", chg: "-1.45%", up: false },
]

export function TopNav() {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4">
      {/* Left: market ticker */}
      <div className="flex min-w-0 items-center gap-5 overflow-hidden">
        <h1 className="hidden shrink-0 font-mono text-xs font-semibold uppercase tracking-wider text-foreground sm:block">
          Operations Overview
        </h1>
        <div className="hidden items-center gap-5 md:flex">
          {ticker.map((t) => (
            <div key={t.sym} className="flex shrink-0 items-center gap-1.5 font-mono text-xs">
              <span className="text-muted-foreground">{t.sym}</span>
              <span className="text-foreground">{t.val}</span>
              <span className={t.up ? "text-positive" : "text-negative"}>{t.chg}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right: search + actions */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="relative hidden sm:block">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            placeholder="Search symbol…"
            aria-label="Search symbol"
            className="h-7 w-44 rounded-md border border-input bg-secondary pl-8 pr-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <button
          type="button"
          aria-label="Notifications"
          className="relative flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-secondary hover:text-foreground"
        >
          <Bell className="size-4" aria-hidden="true" />
          <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-warning" />
        </button>

        <div className="flex items-center gap-2 rounded-md py-0.5 pl-1 pr-2 transition-colors motion-reduce:transition-none hover:bg-secondary">
          <Avatar className="size-7 rounded-md">
            <AvatarFallback className="rounded-md bg-primary/15 font-mono text-[10px] font-semibold text-primary">
              JD
            </AvatarFallback>
          </Avatar>
          <div className="hidden text-left leading-tight sm:block">
            <p className="text-xs font-medium text-foreground">J. Doe</p>
            <p className="font-mono text-[10px] text-muted-foreground">Desk 4 · PM</p>
          </div>
          <ChevronDown className="hidden size-3.5 text-muted-foreground sm:block" aria-hidden="true" />
        </div>
      </div>
    </header>
  )
}
