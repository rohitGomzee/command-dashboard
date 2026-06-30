"use client"

import { useQuery } from '@tanstack/react-query'
import { TrendingUp, TrendingDown, Activity, Target, Shield, Zap, BarChart3 } from "lucide-react"

interface RahulSignal {
  symbol: string
  price: number
  change: number
  trend: string
  recommendation: string
  confidence: number
  levels: {
    support1: number
    support2: number
    resistance1: number
    resistance2: number
  }
  strategy: string
  onChainMetrics: {
    etfInflows: string
    fundingRate: string
    openInterest: string
  }
  lastUpdate: string
}

interface RahulSignalsData {
  btcusd: RahulSignal
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export function RahulSignals() {
  // TanStack Query: 2min polling for BTC signals (crypto moves fast but no need to spam)
  const { data: signals, isLoading } = useQuery<RahulSignalsData>({
    queryKey: ['trading', 'signals', 'rahul'],
    queryFn: () => fetchJson<{ rahul: RahulSignalsData }>('/api/trading/signals').then(d => d.rahul),
    refetchInterval: 2 * 60 * 1000,
  })

  if (isLoading) {
    return (
      <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
        <div className="animate-pulse motion-reduce:animate-none space-y-4">
          <div className="h-6 w-1/3 rounded bg-[#1E293B]" />
          <div className="h-4 w-1/2 rounded bg-[#1E293B]" />
          <div className="h-20 rounded bg-[#1E293B]" />
        </div>
      </div>
    )
  }

  if (!signals) {
    return (
      <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5 text-center text-sm text-[#94A3B8]" role="status" aria-live="polite">
        Unable to load Rahul signals
      </div>
    )
  }

  const signal = signals.btcusd
  const isBullish = signal.trend.includes("BULLISH")
  const trendColor = isBullish ? "text-[#00E676]" : "text-[#FF1744]"
  const trendBg = isBullish ? "bg-[#00E676]/10" : "bg-[#FF1744]/10"
  const trendIcon = isBullish ? TrendingUp : TrendingDown

  return (
    <article className="rounded-xl border border-[#1E293B] bg-[#151820] p-5" aria-label={`${signal.symbol} signal: ${signal.trend}, spot $${signal.price.toLocaleString()}, recommendation ${signal.recommendation}, ${signal.confidence} percent confidence`}>
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className={`h-5 w-5 ${trendColor}`} aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-white">{signal.symbol} Signals</h2>
            <p className="text-xs text-[#94A3B8]" aria-label={`Spot price $${signal.price.toLocaleString()}, change ${signal.change > 0 ? 'up' : 'down'} ${Math.abs(signal.change).toFixed(2)} percent`}>
              ${signal.price.toLocaleString()} ({signal.change > 0 ? "+" : ""}{signal.change.toFixed(2)}%)
            </p>
          </div>
        </div>
        <div className={`rounded px-3 py-1.5 text-xs font-semibold ${trendBg} ${trendColor}`} aria-label={`Trend ${signal.trend.toLowerCase()}`}>
          <div className="flex items-center gap-1">
            {isBullish ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {signal.trend}
          </div>
        </div>
      </div>

      {/* Recommendation */}
      <div className="mb-4 rounded-lg bg-[#1C2030] px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#94A3B8]">Rahul says:</span>
          <span className="text-xs font-mono text-[#00E5FF]">{signal.confidence}% confidence</span>
        </div>
        <p className="mt-2 text-lg font-bold text-[#00E5FF]">{signal.recommendation}</p>
      </div>

      {/* Key Levels */}
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-[#1C2030] px-4 py-3">
          <div className="mb-2 flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#00E676]" />
            <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">Support Levels</span>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#64748B]">S1</span>
              <span className="text-sm font-mono text-white">${signal.levels.support1.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#64748B]">S2</span>
              <span className="text-sm font-mono text-white">${signal.levels.support2.toLocaleString()}</span>
            </div>
          </div>
        </div>
        <div className="rounded-lg bg-[#1C2030] px-4 py-3">
          <div className="mb-2 flex items-center gap-2">
            <Target className="h-4 w-4 text-[#FF1744]" />
            <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">Resistance Levels</span>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#64748B]">R1</span>
              <span className="text-sm font-mono text-white">${signal.levels.resistance1.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#64748B]">R2</span>
              <span className="text-sm font-mono text-white">${signal.levels.resistance2.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Strategy */}
      <div className="mb-4 rounded-lg bg-[#00E5FF]/5 px-4 py-3">
        <div className="mb-2 flex items-center gap-2">
          <Zap className="h-4 w-4 text-[#00E5FF]" />
          <span className="text-[10px] font-semibold uppercase text-[#00E5FF]">Trading Strategy</span>
        </div>
        <p className="text-sm text-[#94A3B8]">{signal.strategy}</p>
      </div>

      {/* On-Chain Metrics */}
      <div className="rounded-lg bg-[#1C2030] px-4 py-3">
        <div className="mb-2 flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#A855F7]" />
          <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">On-Chain Metrics</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <p className="text-[10px] text-[#64748B]">ETF Inflows</p>
            <p className="text-xs font-mono text-[#00E676]">{signal.onChainMetrics.etfInflows}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#64748B]">Funding Rate</p>
            <p className="text-xs font-mono text-white">{signal.onChainMetrics.fundingRate}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#64748B]">Open Interest</p>
            <p className="text-xs font-mono text-white">{signal.onChainMetrics.openInterest}</p>
          </div>
        </div>
      </div>
    </article>
  )
}
