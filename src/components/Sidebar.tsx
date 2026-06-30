"use client"

import {
  Activity,
  BookOpen,
  FileBarChart,
  LayoutDashboard,
  Layers,
  Network,
  Settings,
  ShieldAlert,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react"
import { navSections } from "@/lib/dashboard-data"
import { cn } from "@/lib/utils"

const iconMap: Record<string, LucideIcon> = {
  LayoutDashboard,
  BookOpen,
  Layers,
  Zap,
  Activity,
  ShieldAlert,
  Wallet,
  FileBarChart,
  Network,
  Settings,
}

export function Sidebar() {
  return (
    <aside className="hidden w-[260px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      {/* Brand */}
      <div className="flex h-12 items-center gap-2.5 border-b border-sidebar-border px-5">
        <div className="flex size-6 items-center justify-center rounded-sm bg-primary">
          <Zap className="size-3.5 text-primary-foreground" aria-hidden="true" />
        </div>
        <span className="font-mono text-sm font-semibold tracking-tight text-sidebar-foreground">
          HELIX<span className="text-primary">::</span>TERM
        </span>
      </div>

      {/* Nav */}
      <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-5">
        {navSections.map((section) => (
          <div key={section.label} className="flex flex-col gap-1">
            <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              {section.label}
            </p>
            {section.items.map((item) => {
              const Icon = iconMap[item.icon]
              const active = "active" in item && item.active
              return (
                <button
                  key={item.name}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors motion-reduce:transition-none",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                  )}
                >
                  {active && (
                    <span className="absolute left-0 h-5 w-0.5 -translate-x-3 rounded-full bg-primary" />
                  )}
                  <Icon
                    className={cn(
                      "size-4 shrink-0",
                      active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <span className="font-medium">{item.name}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Connection status footer */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center justify-between rounded-md bg-sidebar-accent px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping motion-reduce:animate-none rounded-full bg-positive opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-positive" />
            </span>
            <span className="font-mono text-xs text-sidebar-foreground">LIVE</span>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">NYSE · 14:32 ET</span>
        </div>
      </div>
    </aside>
  )
}
