"use client"

import { useMarketNews } from '@/lib/query-client'

interface MarketNewsProps {
  limit?: number
}

export function MarketNews({ limit = 12 }: MarketNewsProps) {
  // TanStack Query handles:
  // - 30s polling (was manual setInterval)
  // - dedup if multiple components consume this hook
  // - background refetch on mount, no manual useEffect
  // - graceful error state without try/catch
  const { data, error, isLoading, isError, dataUpdatedAt } = useMarketNews(30_000)

  const news = data?.news ?? []
  const sources = data?.sources ?? []
  const lastUpdate = data?.lastUpdate ? new Date(data.lastUpdate) : null
  const feedError = error?.message || data?.error || ''

  if (isLoading && news.length === 0) {
    return (
      <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
        <div className="border-b border-[#1E293B] px-5 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Market News</h2>
            <Newspaper className="h-4 w-4 text-[#94A3B8]" />
          </div>
        </div>
        <div className="p-5">
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="animate-pulse motion-reduce:animate-none">
                <div className="mb-2 h-4 w-3/4 rounded bg-[#1E293B]" />
                <div className="h-3 w-1/2 rounded bg-[#1E293B]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
      <div className="border-b border-[#1E293B] px-5 py-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Market News</h2>
          <Newspaper className="h-4 w-4 text-[#94A3B8]" />
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
          <span>
            {lastUpdate
              ? `Last updated: ${lastUpdate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
              : 'Loading...'}
          </span>
          {sources.length > 0 && (
            <>
              <span>•</span>
              <span className="truncate">{sources.slice(0, 2).join(', ')}</span>
            </>
          )}
          {isError && (
            <>
              <span>•</span>
              <span className="text-[#FFB300]">rate limited / stale</span>
            </>
          )}
        </p>
      </div>
      <div className="p-5">
        {news.length === 0 && !isLoading ? (
          <div className="rounded-lg border border-dashed border-[#1E293B] p-6 text-center">
            <p className="text-sm text-[#94A3B8]">
              {feedError || 'No news available right now.'}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">Next refresh in a few minutes.</p>
          </div>
        ) : (
        <div className="space-y-4">
          {news.slice(0, limit).map((item) => (
            <div key={item.id} className="group">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="flex-1">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${item.title} - ${item.source} - opens in new tab`}
                      className="block text-sm font-medium text-white leading-snug group-hover:text-[#00E5FF] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#151820] rounded"
                    >
                      {item.title}
                      {item.isStale && (
                        <span className="ml-2 text-[9px] font-bold uppercase tracking-wider text-amber-500/90 align-middle" aria-label="weekend or holiday news, may be older than 24 hours">
                          weekend
                        </span>
                      )}
                      <ExternalLink className="ml-1 inline h-3 w-3 opacity-0 transition-opacity motion-reduce:transition-none group-hover:opacity-100" aria-hidden="true" />
                    </a>
                  ) : (
                    <h3 className="text-sm font-medium text-white leading-snug group-hover:text-[#00E5FF] transition-colors motion-reduce:transition-none">
                      {item.title}
                      {item.isStale && (
                        <span className="ml-2 text-[9px] font-bold uppercase tracking-wider text-amber-500/90 align-middle" aria-label="weekend or holiday news, may be older than 24 hours">
                          weekend
                        </span>
                      )}
                    </h3>
                  )}
                </div>
                <div className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${getImpactBg(item.impact)}`}>
                  <div className="flex items-center gap-1">
                    {getImpactIcon(item.impact)}
                    <span className="capitalize">{item.impact}</span>
                  </div>
                </div>
              </div>
              {item.summary && (
                <p className="mb-2 text-xs text-[#94A3B8] line-clamp-2">{item.summary}</p>
              )}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex flex-wrap gap-1">
                    {item.instruments.slice(0, 3).map((instrument) => (
                      <span
                        key={instrument}
                        className="rounded bg-[#1C2030] px-1.5 py-0.5 text-[10px] font-mono font-medium text-[#00E5FF]"
                      >
                        {instrument}
                      </span>
                    ))}
                  </div>
                  <span className="text-xs text-[#64748B]">•</span>
                  <span className="text-xs text-[#64748B]">{item.source}</span>
                </div>
                <span className="text-xs text-[#64748B]">{item.timestamp}</span>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>
    </div>
  )
}

// helpers below — extracted to keep render clean
import { Newspaper, TrendingUp, TrendingDown, ExternalLink, Minus } from 'lucide-react'

function getImpactIcon(impact: string) {
  if (impact === 'positive') return <TrendingUp className="h-3.5 w-3.5 text-[#00E676]" />
  if (impact === 'negative') return <TrendingDown className="h-3.5 w-3.5 text-[#FF1744]" />
  return <Minus className="h-3.5 w-3.5 text-[#94A3B8]" />
}

function getImpactBg(impact: string) {
  if (impact === 'positive') return 'bg-[#00E676]/10 text-[#00E676]'
  if (impact === 'negative') return 'bg-[#FF1744]/10 text-[#FF1744]'
  return 'bg-[#94A3B8]/10 text-[#94A3B8]'
}
