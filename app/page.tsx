"use client"

import { useMemo } from "react"
import Link from "next/link"
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Server,
  Bot,
  Wallet,
  BarChart3,
  Clock,
  ExternalLink,
} from "lucide-react"
import { HansalSignals } from "@/components/hansal-signals"
import { RahulSignals } from "@/components/rahul-signals"
import { MarketTicker } from "@/components/market-ticker"
import { PageOverviewCards } from "@/components/page-overview-cards"
import { useModal } from "@/components/modal-provider"
import { ChatBox } from "@/components/chat-box"
import { PnlCardsRow } from "@/components/trading/PnlCardsRow"
import { NewsSection } from "@/components/trading/NewsSection"
import { useSystemHealth, useTradingState, useAgentsList, useIndmoneyIndices } from "@/lib/query-client"

interface SystemStatus {
  name: string
  status: "online" | "warning" | "offline"
  port?: number
  details?: string
}

interface TradingState {
  capital: number
  pnl: number
  pnlPercent: number
  position: "HOLD" | "LONG" | "SHORT"
  niftySpot: number
  niftyChange: number
}

interface AgentStatus {
  name: string
  role: string
  status: "active" | "idle" | "offline"
  cpu?: number
}

export default function OverviewPage() {
  const modal = useModal()

  // ── Live data via TanStack Query ──
  // All 4 endpoints share dedup across components. If /trading page is also
  // open in another tab, requests are still coalesced per-domain.
  const systemQ = useSystemHealth(30_000);
  const tradingQ = useTradingState(5_000);
  const agentsQ = useAgentsList(30_000);
  const indmoneyQ = useIndmoneyIndices(30_000);

  // ── Derived state with safe defaults ──
  const systemStatus: SystemStatus[] = useMemo(() => {
    if (systemQ.data?.services) return systemQ.data.services;
    // Fallback for cold-start / error
    return [
      { name: "Gateway", status: "online", port: 18789 },
      { name: "Ollama", status: "online", port: 11434 },
      { name: "Dashboard", status: "online", port: 3001 },
      { name: "Pinokio Flux", status: "offline", port: 7860 },
    ];
  }, [systemQ.data]);

  const tradingState: TradingState | null = useMemo(() => {
    const s = tradingQ.data;
    if (!s) {
      // Fallback for first load — use IndMoney NIFTY spot if available
      const nifty = indmoneyQ.data?.indices?.find(i => i.symbol === 'NIFTY');
      return {
        capital: 68655.43, pnl: 0, pnlPercent: 0, position: "HOLD",
        niftySpot: nifty?.lastPrice ?? 23853, niftyChange: nifty?.pChange ?? 0.98,
      };
    }
    // Prefer trading-state's NIFTY spot; if missing, fall back to IndMoney
    const nifty = indmoneyQ.data?.indices?.find(i => i.symbol === 'NIFTY');
    return {
      capital: s.capital ?? 68655,
      pnl: s.pnl ?? 0,
      pnlPercent: s.pnlPercent ?? 0,
      position: s.position ?? "HOLD",
      niftySpot: s.niftySpot || nifty?.lastPrice || 23853,
      niftyChange: s.niftyChange || nifty?.pChange || 0.98,
    };
  }, [tradingQ.data, indmoneyQ.data]);

  const agents: AgentStatus[] = useMemo(() => {
    if (agentsQ.data?.agents) return agentsQ.data.agents;
    return [
      { name: "Hansal", role: "Trading Analyst", status: "active" },
      { name: "Khaleesi", role: "Dashboard Architect", status: "idle" },
      { name: "Nano", role: "Personal Assistant", status: "active" },
    ];
  }, [agentsQ.data]);

  // News is rendered by the NewsSection component below — it has its own internal data fetch.

  // Loading: only true on first load when nothing has resolved yet
  const loading = !tradingQ.data && tradingQ.isLoading
    && !systemQ.data && systemQ.isLoading;

  // News is rendered by the NewsSection component below — it has its own internal data fetch + refetch.

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0D0F14]">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin motion-reduce:animate-none rounded-full border-2 border-[#00E5FF] border-t-transparent" />
          <p className="text-sm text-[#94A3B8]">Loading dashboard...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0D0F14]">
      {/* Global Market Ticker */}
      <MarketTicker />

      {/* Live region for screen reader announcements (rate-limit, refresh, errors) */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {tradingQ.isError && 'Trading data temporarily unavailable. Showing last known values.'}
        {tradingQ.dataUpdatedAt && !tradingQ.isError && `Data refreshed at ${new Date(tradingQ.dataUpdatedAt).toLocaleTimeString('en-IN')}.`}
      </div>

      {/* Main Content */}
      <main id="main-content" className="pt-16 p-6" aria-label="Dashboard overview">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white">Overview</h1>
            <p className="text-sm text-[#94A3B8]">Command center summary • {new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</p>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-[#151820] px-4 py-2">
            <div className="h-2 w-2 animate-pulse motion-reduce:animate-none rounded-full bg-[#00E676]" />
            <span className="text-xs font-medium text-[#94A3B8]">All systems operational</span>
          </div>
        </div>

{/* P&L + Capital row (5 compact cards) */}
        <div className="mb-6">
          <PnlCardsRow />
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">

          {/* Left Column - Page Overview & System Health & Agents (3 cols) */}
          <div className="space-y-6 lg:col-span-3">
            {/* Page Overview Cards */}
            <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
              <div className="border-b border-[#1E293B] px-5 py-4">
                <h2 className="text-sm font-semibold text-white">Quick Navigation</h2>
              </div>
              <div className="p-5">
                <PageOverviewCards />
              </div>
            </div>
            {/* Recent Activity */}
            <section className="rounded-xl border border-[#1E293B] bg-[#151820]" aria-labelledby="recent-activity-heading">
              <div className="border-b border-[#1E293B] px-5 py-4">
                <div className="flex items-center justify-between">
                  <h2 id="recent-activity-heading" className="text-sm font-semibold text-white">Recent Activity</h2>
                  <Clock className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
                </div>
              </div>
              <div className="p-5">
                <ul className="space-y-4">
                  {[
                    { title: "NIFTY Paper Trader Started", desc: "Initial capital ₹68,655", time: "Just now" },
                    { title: "Auto-backup Completed", desc: "109 files changed", time: "2 min ago" },
                    { title: "Pre-Market Briefing Generated", desc: "NIFTY bullish breakout", time: "15 min ago" },
                  ].map((item, i) => (
                    <li key={i} className="flex gap-3">
                      <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#00E676]" aria-hidden="true" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-white">{item.title}</p>
                        <p className="text-xs text-[#94A3B8]">{item.desc}</p>
                        <p className="mt-1 text-xs text-[#64748B]">{item.time}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* System Health */}
            <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
              <div className="border-b border-[#1E293B] px-5 py-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">System Health</h2>
                  <Server className="h-4 w-4 text-[#94A3B8]" />
                </div>
              </div>
              <div className="p-5">
                <div className="space-y-3">
                  {systemStatus.map((service) => (
                    <div
                      key={service.name}
                      className="flex cursor-pointer items-center justify-between rounded p-1 transition-colors motion-reduce:transition-none hover:bg-[#1C2030]/60"
                      onClick={() =>
                        modal.show({ kind: "service", data: { ...service, lastChecked: new Date().toLocaleTimeString() } })
                      }
                    >
                      <div className="flex items-center gap-3">
                        <div className={`h-2 w-2 rounded-full ${
                          service.status === "online" ? "bg-[#00E676]" :
                          service.status === "warning" ? "bg-[#FFB300]" : "bg-[#FF1744]"
                        }`} />
                        <div>
                          <p className="text-sm font-medium text-white">{service.name}</p>
                          {service.port && <p className="text-xs text-[#94A3B8]">Port {service.port}</p>}
                        </div>
                      </div>
                      <span className={`rounded-full px-2 py-1 text-xs font-medium ${
                        service.status === "online" ? "bg-[#00E676]/10 text-[#00E676]" :
                        service.status === "warning" ? "bg-[#FFB300]/10 text-[#FFB300]" : "bg-[#FF1744]/10 text-[#FF1744]"
                      }`}>
                        {service.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Agent Fleet */}
            <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
              <div className="border-b border-[#1E293B] px-5 py-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Agent Fleet</h2>
                  <Bot className="h-4 w-4 text-[#94A3B8]" />
                </div>
              </div>
              <div className="p-5">
                <div className="space-y-3">
                  {agents.map((agent) => (
                    <div
                      key={agent.name}
                      className="flex cursor-pointer items-center justify-between rounded p-1 transition-colors motion-reduce:transition-none hover:bg-[#1C2030]/60"
                      onClick={() =>
                        modal.show({
                          kind: "agent",
                          data: {
                            id: agent.name.toLowerCase(),
                            name: agent.name,
                            role: agent.role,
                            status: agent.status,
                            task: undefined,
                            cpu: agent.cpu ?? 0,
                            memory: 0,
                            uptime: "—",
                            lastActive: "—",
                          },
                        })
                      }
                    >
                      <div className="flex items-center gap-3">
                        <div className={`h-2 w-2 rounded-full ${
                          agent.status === "active" ? "bg-[#00E676] animate-pulse motion-reduce:animate-none" :
                          agent.status === "idle" ? "bg-[#FFB300]" : "bg-[#64748B]"
                        }`} />
                        <div>
                          <p className="text-sm font-medium text-white">{agent.name}</p>
                          <p className="text-xs text-[#94A3B8]">{agent.role}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Center Column - Market News (3 cards stacked vertically) */}
          <div className="space-y-6 lg:col-span-6">
            <NewsSection showHeader={false} stacked={true} />
          </div>

          {/* Right Column - Hansal, Rahul */}
          <div className="space-y-6 lg:col-span-3">
            <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
              <HansalSignals />
            </div>
            <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
              <RahulSignals />
            </div>
          </div>
        </div>

      </main>
      <ChatBox />
    </div>
  )
}
