"use client"

import { useMemo } from "react"
import { useQuery } from '@tanstack/react-query'
import { TrendingUp, TrendingDown, Briefcase } from "lucide-react"

interface StockHolding {
  symbol: string
  quantity?: number
  qty?: number
  avgPrice: number
  currentPrice: number
  pnl: number
}

interface PortfolioData {
  portfolio: StockHolding[]
  indices: any[]
  positions: any[]
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function PortfolioCard() {
  // TanStack Query: 60s polling (matches the old setInterval cadence).
  const { data, isLoading } = useQuery<PortfolioData>({
    queryKey: ['market', 'indmoney', 'all'],
    queryFn: () => fetchJson<PortfolioData>('/api/market/indmoney?type=all'),
    refetchInterval: 60_000,
  });

  // Derived totals — memoised so they only recompute when portfolio changes.
  const { totalInvested, totalCurrentValue, totalPnl } = useMemo(() => {
    const portfolio = data?.portfolio ?? [];
    const invested = portfolio.reduce((sum, s) => sum + (s.avgPrice * (s.quantity ?? s.qty ?? 0)), 0);
    const currentVal = portfolio.reduce((sum, s) => sum + (s.currentPrice * (s.quantity ?? s.qty ?? 0)), 0);
    const pnl = portfolio.reduce((sum, s) => sum + s.pnl, 0);
    return { totalInvested: invested, totalCurrentValue: currentVal, totalPnl: pnl };
  }, [data]);

  if (isLoading) {
    return (
      <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5">
        <div className="animate-pulse motion-reduce:animate-none space-y-4">
          <div className="h-6 w-1/3 rounded bg-[#1E293B]" />
          <div className="h-20 rounded bg-[#1E293B]" />
        </div>
      </div>
    )
  }

  if (!data?.portfolio) {
    return (
      <div className="rounded-xl border border-[#1E293B] bg-[#151820] p-5 text-center text-sm text-[#94A3B8]">
        Unable to load portfolio
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-[#1E293B] bg-[#151820]">
      {/* Header */}
      <div className="border-b border-[#1E293B] px-5 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-[#A855F7]" />
            <h2 className="text-sm font-semibold text-white">Stock Portfolio</h2>
          </div>
          <span className="text-xs text-[#94A3B8]">{data.portfolio.length} holdings</span>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3 p-5 pb-3">
        <div className="rounded-lg bg-[#1C2030] px-3 py-2">
          <p className="text-[10px] uppercase text-[#94A3B8]">Invested</p>
          <p className="text-sm font-mono font-semibold text-white">₹{(totalInvested / 100000).toFixed(2)}L</p>
        </div>
        <div className="rounded-lg bg-[#1C2030] px-3 py-2">
          <p className="text-[10px] uppercase text-[#94A3B8]">Current</p>
          <p className="text-sm font-mono font-semibold text-white">₹{(totalCurrentValue / 100000).toFixed(2)}L</p>
        </div>
        <div className="rounded-lg bg-[#1C2030] px-3 py-2">
          <p className="text-[10px] uppercase text-[#94A3B8]">P&L</p>
          <p className={`text-sm font-mono font-semibold ${totalPnl >= 0 ? 'text-[#00E676]' : 'text-[#FF1744]'}`}>
            {totalPnl >= 0 ? '+' : ''}₹{(totalPnl / 1000).toFixed(1)}K
          </p>
        </div>
      </div>

      {/* Holdings List */}
      <div className="max-h-[300px] overflow-y-auto p-5 pt-0 scrollbar-thin scrollbar-track-[#1C2030] scrollbar-thumb-[#1E293B]">
        <div className="space-y-2">
          {data.portfolio.map((stock) => {
            const pnlPercent = ((stock.currentPrice - stock.avgPrice) / stock.avgPrice) * 100
            const isPositive = stock.pnl >= 0
            
            return (
              <div key={stock.symbol} className="rounded-lg bg-[#1C2030] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-white">{stock.symbol}</p>
                    <p className="text-xs text-[#94A3B8]">{stock.quantity ?? stock.qty ?? 0} @ ₹{stock.avgPrice}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-mono text-white">₹{stock.currentPrice}</p>
                    <div className="flex items-center justify-end gap-1">
                      {isPositive ? (
                        <TrendingUp className="h-3 w-3 text-[#00E676]" />
                      ) : (
                        <TrendingDown className="h-3 w-3 text-[#FF1744]" />
                      )}
                      <span className={`text-xs font-medium ${isPositive ? 'text-[#00E676]' : 'text-[#FF1744]'}`}>
                        {isPositive ? '+' : ''}{pnlPercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <p className="text-xs text-[#64748B]">Value: ₹{(stock.currentPrice * (stock.quantity ?? stock.qty ?? 0)).toLocaleString('en-IN')}</p>
                  <p className={`text-xs font-medium ${isPositive ? 'text-[#00E676]' : 'text-[#FF1744]'}`}>
                    P&L: {isPositive ? '+' : ''}₹{stock.pnl.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
