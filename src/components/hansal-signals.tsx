"use client"

import { useQuery } from '@tanstack/react-query'
import { TrendingUp, TrendingDown, Activity, Target, Shield, Zap, RefreshCcw } from "lucide-react"

interface HansalSignal {
  symbol: string
  spot: number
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
  lastUpdate: string
  data_source?: string
}

interface HansalSignalsData {
  nifty: HansalSignal
  banknifty: HansalSignal
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export function HansalSignals() {
  // TanStack Query: 10s polling, dedup, no manual useEffect
  const { data: signals, isLoading } = useQuery<HansalSignalsData>({
    queryKey: ['trading', 'signals', 'hansal'],
    queryFn: () => fetchJson<{ hansal: HansalSignalsData }>('/api/trading/signals').then(d => d.hansal),
    refetchInterval: 10_000,
  })
  const lastUpdate = new Date()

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
        Unable to load Hansal signals
      </div>
    )
  }

  const renderSignalCard = (signal: HansalSignal) => {
    const isBullish = signal.trend.includes("BULLISH")
    const trendColor = isBullish ? "text-[#00E676]" : "text-[#FF1744]"
    const trendBg = isBullish ? "bg-[#00E676]/10" : "bg-[#FF1744]/10"
    const trendIcon = isBullish ? TrendingUp : TrendingDown

    return (
      <article
        key={signal.symbol}
        className="rounded-lg border border-[#1E293B] bg-[#1C2030] p-4"
        aria-label={`${signal.symbol} signal: ${signal.trend}, spot ${signal.spot.toLocaleString('en-IN')}, recommendation ${signal.recommendation}`}
      >
        {/* Header */}
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className={`h-4 w-4 ${trendColor}`} aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-white">{signal.symbol}</h3>
              <p className="text-xs text-[#94A3B8]" aria-label={`Spot price ${signal.spot.toLocaleString('en-IN')}, change ${signal.change > 0 ? 'up' : 'down'} ${Math.abs(signal.change).toFixed(2)} percent`}>
                ₹{signal.spot.toLocaleString("en-IN")} ({signal.change > 0 ? "+" : ""}{signal.change.toFixed(2)}%)
              </p>
              {lastUpdate && (
                <p className="text-[10px] text-[#64748B] flex items-center gap-1 mt-0.5" aria-label={`Last updated ${lastUpdate.toLocaleTimeString('en-IN')}, source ${signal.data_source || 'live'}`}>
                  <RefreshCcw className="h-2.5 w-2.5" aria-hidden="true" />
                  Updated: {lastUpdate.toLocaleTimeString('en-IN')} • {signal.data_source || 'live'}
                </p>
              )}
            </div>
          </div>
          <div className={`rounded px-2 py-1 text-xs font-semibold ${trendBg} ${trendColor}`} aria-label={`Trend ${signal.trend.toLowerCase()}`}>
            <div className="flex items-center gap-1">
              {isBullish ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {signal.trend}
            </div>
          </div>
        </div>

        {/* Recommendation */}
        <div className="mb-3 rounded bg-[#151820] px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#94A3B8]">Hansal says:</span>
            <span className="text-xs font-mono text-[#00E5FF]">{signal.confidence}% confidence</span>
          </div>
          <p className="mt-1 text-sm font-bold text-[#00E5FF]">{signal.recommendation}</p>
        </div>

        {/* Key Levels */}
        <div className="mb-3 grid grid-cols-2 gap-2">
          <div className="rounded bg-[#151820] px-2 py-2">
            <div className="mb-1 flex items-center gap-1.5">
              <Shield className="h-3 w-3 text-[#00E676]" />
              <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">Support</span>
            </div>
            <p className="text-xs font-mono text-white">₹{signal.levels.support1.toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-[#64748B]">₹{signal.levels.support2.toLocaleString("en-IN")}</p>
          </div>
          <div className="rounded bg-[#151820] px-2 py-2">
            <div className="mb-1 flex items-center gap-1.5">
              <Target className="h-3 w-3 text-[#FF1744]" />
              <span className="text-[10px] font-semibold uppercase text-[#94A3B8]">Resistance</span>
            </div>
            <p className="text-xs font-mono text-white">₹{signal.levels.resistance1.toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-[#64748B]">₹{signal.levels.resistance2.toLocaleString("en-IN")}</p>
          </div>
        </div>

        {/* Strategy */}
        <div className="rounded bg-[#00E5FF]/5 px-3 py-2">
          <div className="mb-1 flex items-center gap-1.5">
            <Zap className="h-3 w-3 text-[#00E5FF]" aria-hidden="true" />
            <span className="text-[10px] font-semibold uppercase text-[#00E5FF]">Strategy</span>
          </div>
          <p className="text-xs text-[#94A3B8]">{signal.strategy}</p>
        </div>
      </article>
    )
  }

  return (
    <div className="space-y-4">
      {renderSignalCard(signals.nifty)}
      {renderSignalCard(signals.banknifty)}
    </div>
  )
}
