"use client"

import { useEffect, useState } from "react"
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
  CheckCircle2,
  AlertCircle,
  XCircle,
  ArrowRight,
  Zap,
  Shield,
  MessageSquare
} from "lucide-react"

// Types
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

interface RecentActivity {
  id: string
  type: "trade" | "signal" | "system" | "agent"
  title: string
  description: string
  timestamp: string
  status?: "success" | "warning" | "error"
}

interface AgentStatus {
  name: string
  role: string
  status: "active" | "idle" | "offline"
  cpu?: number
}

export default function OverviewPage() {
  const [systemStatus, setSystemStatus] = useState<SystemStatus[]>([])
  const [tradingState, setTradingState] = useState<TradingState | null>(null)
  const [agents, setAgents] = useState<AgentStatus[]>([])
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([])
  const [loading, setLoading] = useState(true)

  // Fetch all data on mount
  useEffect(() => {
    async function fetchData() {
      try {
        // Parallel fetch all data
        const [systemRes, tradingRes, agentsRes] = await Promise.all([
          fetch("/api/system/health").catch(() => null),
          fetch("/api/trading/state").catch(() => null),
          fetch("/api/agents/list").catch(() => null),
        ])

        // System health
        if (systemRes?.ok) {
          const data = await systemRes.json()
          setSystemStatus(data.services || [])
        } else {
          // Fallback static status
          setSystemStatus([
            { name: "Gateway", status: "online", port: 18789, details: "Responding" },
            { name: "Ollama", status: "online", port: 11434, details: "5 models loaded" },
            { name: "Dashboard", status: "warning", port: 3000, details: "Health endpoint timeout" },
            { name: "Pinokio Flux", status: "offline", port: 7860, details: "Manual start required" },
          ])
        }

        // Trading state
        if (tradingRes?.ok) {
          const data = await tradingRes.json()
          setTradingState({
            capital: data.capital || 68655,
            pnl: data.pnl || 0,
            pnlPercent: data.pnlPercent || 0,
            position: data.position || "HOLD",
            niftySpot: data.niftySpot || 23591,
            niftyChange: data.niftyChange || 1.5,
          })
        } else {
          // Fallback static trading state
          setTradingState({
            capital: 68655.43,
            pnl: 0,
            pnlPercent: 0,
            position: "HOLD",
            niftySpot: 23591.80,
            niftyChange: 1.50,
          })
        }

        // Agents
        if (agentsRes?.ok) {
          const data = await agentsRes.json()
          setAgents(data.agents || [])
        } else {
          // Fallback static agents
          setAgents([
            { name: "Hansal", role: "Trading Analyst", status: "active", cpu: 12 },
            { name: "Khaleesi", role: "Dashboard Architect", status: "idle", cpu: 8 },
            { name: "Nano", role: "Personal Assistant", status: "active", cpu: 2 },
          ])
        }

        // Recent activity (static for now)
        setRecentActivity([
          {
            id: "1",
            type: "system",
            title: "GitHub Daily Sync Completed",
            description: "3 repos synced, 2 path errors",
            timestamp: "14:51",
            status: "warning",
          },
          {
            id: "2",
            type: "trade",
            title: "NIFTY Paper Trader Started",
            description: "Initial capital ₹68,655 • RSI + EMA strategy",
            timestamp: "14:52",
            status: "success",
          },
          {
            id: "3",
            type: "system",
            title: "Auto-backup Completed",
            description: "109 files changed • Pushed to GitHub",
            timestamp: "14:52",
            status: "success",
          },
          {
            id: "4",
            type: "agent",
            title: "Pre-Market Briefing Generated",
            description: "NIFTY 23,508 (+1.50%) • Bullish breakout",
            timestamp: "14:53",
            status: "success",
          },
        ])

        setLoading(false)
      } catch (error) {
        console.error("Failed to fetch overview data:", error)
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0D0F14]">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#00E5FF] border-t-transparent" />
          <p className="text-sm text-[#94A3B8]">Loading dashboard...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0D0F14] p-6">
      {/* Header */}
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">Overview</h1>
          <p className="text-sm text-[#94A3B8]">Command center summary • {new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full bg-[#151820] px-4 py-2">
            <div className="h-2 w-2 animate-pulse rounded-full bg-[#00E676]" />
            <span className="text-xs font-medium text-[#94A3B8]">All systems operational</span>
          </div>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Trading Capital */}
        <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">Trading Capital</span>
            <Wallet className="h-4 w-4 text-[#00E5FF]" />
          </div>
          <div className="text-2xl font-bold text-white">
            ₹{tradingState?.capital.toLocaleString("en-IN")}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className={`text-xs font-medium ${tradingState!.pnl >= 0 ? "text-[#00E676]" : "text-[#FF1744]"}`}>
              {tradingState!.pnl >= 0 ? "+" : ""}₹{tradingState!.pnl.toLocaleString("en-IN")} ({tradingState!.pnlPercent.toFixed(2)}%)
            </span>
          </div>
        </div>

        {/* NIFTY Spot */}
        <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">NIFTY Spot</span>
            <TrendingUp className="h-4 w-4 text-[#00E5FF]" />
          </div>
          <div className="text-2xl font-bold text-white">
            ₹{tradingState?.niftySpot.toLocaleString("en-IN")}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs font-medium text-[#00E676]">
              +{tradingState!.niftyChange.toFixed(2)}%
            </span>
          </div>
        </div>

        {/* Position Status */}
        <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">Current Position</span>
            <BarChart3 className="h-4 w-4 text-[#00E5FF]" />
          </div>
          <div className="text-2xl font-bold text-white">
            {tradingState?.position}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-[#94A3B8]">
              Waiting for setup
            </span>
          </div>
        </div>

        {/* Active Agents */}
        <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">Active Agents</span>
            <Bot className="h-4 w-4 text-[#00E5FF]" />
          </div>
          <div className="text-2xl font-bold text-white">
            {agents.filter(a => a.status === "active").length} / {agents.length}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-[#94A3B8]">
              {agents.filter(a => a.status === "active").length} running
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column - System Health & Agents */}
        <div className="space-y-6 lg:col-span-1">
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
                  <div key={service.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`h-2 w-2 rounded-full ${
                        service.status === "online" ? "bg-[#00E676]" :
                        service.status === "warning" ? "bg-[#FFB300]" : "bg-[#FF1744]"
                      }`} />
                      <div>
                        <p className="text-sm font-medium text-white">{service.name}</p>
                        {service.port && (
                          <p className="text-xs text-[#94A3B8]">Port {service.port}</p>
                        )}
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
                  <div key={agent.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`h-2 w-2 rounded-full ${
                        agent.status === "active" ? "bg-[#00E676] animate-pulse" :
                        agent.status === "idle" ? "bg-[#FFB300]" : "bg-[#64748B]"
                      }`} />
                      <div>
                        <p className="text-sm font-medium text-white">{agent.name}</p>
                        <p className="text-xs text-[#94A3B8]">{agent.role}</p>
                      </div>
                    </div>
                    {agent.cpu !== undefined && (
                      <span className="text-xs font-mono text-[#94A3B8]">CPU {agent.cpu}%</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Middle Column - Quick Navigation */}
        <div className="space-y-6 lg:col-span-1">
          <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
            <div className="border-b border-[#1E293B] px-5 py-4">
              <h2 className="text-sm font-semibold text-white">Quick Navigation</h2>
            </div>
            <div className="p-5">
              <div className="space-y-2">
                <Link href="/trading" className="group flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#1C2030] p-4 transition-all hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#00E5FF]/10">
                      <TrendingUp className="h-5 w-5 text-[#00E5FF]" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">Trading Terminal</p>
                      <p className="text-xs text-[#94A3B8]">Live positions & signals</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-1" />
                </Link>

                <Link href="/agents" className="group flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#1C2030] p-4 transition-all hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#A855F7]/10">
                      <Bot className="h-5 w-5 text-[#A855F7]" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">Agents Fleet</p>
                      <p className="text-xs text-[#94A3B8]">Task management & chat</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-1" />
                </Link>

                <Link href="/apis" className="group flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#1C2030] p-4 transition-all hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#00E676]/10">
                      <Zap className="h-5 w-5 text-[#00E676]" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">API Services</p>
                      <p className="text-xs text-[#94A3B8]">Health monitoring</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-1" />
                </Link>

                <Link href="/airbnb" className="group flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#1C2030] p-4 transition-all hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FF1744]/10">
                      <Shield className="h-5 w-5 text-[#FF1744]" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">Airbnb Analytics</p>
                      <p className="text-xs text-[#94A3B8]">Property performance</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-1" />
                </Link>

                <Link href="/instagram" className="group flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#1C2030] p-4 transition-all hover:border-[#00E5FF]/50 hover:bg-[#1C2030]/80">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EC4899]/10">
                      <MessageSquare className="h-5 w-5 text-[#EC4899]" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">Instagram Insights</p>
                      <p className="text-xs text-[#94A3B8]">Social media metrics</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column - Recent Activity */}
        <div className="lg:col-span-1">
          <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
            <div className="border-b border-[#1E293B] px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
                <Clock className="h-4 w-4 text-[#94A3B8]" />
              </div>
            </div>
            <div className="p-5">
              <div className="space-y-4">
                {recentActivity.map((activity) => (
                  <div key={activity.id} className="flex gap-3">
                    <div className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                      activity.status === "success" ? "bg-[#00E676]" :
                      activity.status === "warning" ? "bg-[#FFB300]" :
                      activity.status === "error" ? "bg-[#FF1744]" : "bg-[#64748B]"
                    }`} />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-white">{activity.title}</p>
                      <p className="text-xs text-[#94A3B8]">{activity.description}</p>
                      <p className="mt-1 text-xs text-[#64748B]">{activity.timestamp}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
