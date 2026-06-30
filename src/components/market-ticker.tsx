"use client"

import { useEffect, useState } from "react"
import { TrendingUp, TrendingDown } from "lucide-react"

interface MarketItem {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
}

export function MarketTicker() {
  const [markets, setMarkets] = useState<MarketItem[]>([])

  useEffect(() => {
    async function fetchMarkets() {
      try {
        // Fetch Indian market data from NSE
        const nseRes = await fetch('/api/market/indmoney?type=indices')
        let niftyPrice = 23853.9
        let niftyChange = 0.98
        let bankniftyPrice = 57198.8
        let bankniftyChange = 2.15
        
        if (nseRes.ok) {
          const nseData = await nseRes.json()
          if (nseData.indices) {
            const nifty = nseData.indices.find((i: any) => i.symbol === 'NIFTY')
            const banknifty = nseData.indices.find((i: any) => i.symbol === 'BANKNIFTY')
            if (nifty) {
              niftyPrice = nifty.lastPrice
              niftyChange = nifty.pChange
            }
            if (banknifty) {
              bankniftyPrice = banknifty.lastPrice
              bankniftyChange = banknifty.pChange
            }
          }
        }

        // Fetch real BTCUSD data from Delta
        const btcRes = await fetch('/api/market/delta')
        let btcPrice = 65838
        let btcChange = 3.2
        
        if (btcRes.ok) {
          const btcData = await btcRes.json()
          btcPrice = btcData.price || btcPrice
          btcChange = btcData.changePercent || btcChange
        }

        // Build market list with Indian markets first
        const initialMarkets: MarketItem[] = [
          // Indian Markets (Live from NSE)
          { symbol: "NIFTY", name: "Nifty 50", price: niftyPrice, change: (niftyPrice * niftyChange / 100), changePercent: niftyChange },
          { symbol: "BANKNIFTY", name: "Bank Nifty", price: bankniftyPrice, change: (bankniftyPrice * bankniftyChange / 100), changePercent: bankniftyChange },
          
          // Crypto (Live from Delta)
          { symbol: "BTCUSD", name: "Bitcoin", price: btcPrice, change: (btcPrice * btcChange / 100), changePercent: btcChange },
          { symbol: "ETHUSD", name: "Ethereum", price: 3845.20, change: 125.40, changePercent: 3.37 },
          
          // Commodities
          { symbol: "GOLD", name: "Gold", price: 2347.50, change: -12.30, changePercent: -0.52 },
          { symbol: "SILVER", name: "Silver", price: 29.85, change: 0.45, changePercent: 1.53 },
          { symbol: "CRUDE", name: "Crude Oil", price: 88.45, change: 2.15, changePercent: 2.49 },
          
          // Currency
          { symbol: "USDINR", name: "USD/INR", price: 83.42, change: 0.08, changePercent: 0.10 },
          
          // US Markets
          { symbol: "SPX", name: "S&P 500", price: 5487.25, change: 45.80, changePercent: 0.84 },
          { symbol: "NASDAQ", name: "NASDAQ", price: 18234.50, change: 156.30, changePercent: 0.86 },
          { symbol: "DJI", name: "Dow Jones", price: 39875.40, change: 245.60, changePercent: 0.62 },
          
          // Volatility
          { symbol: "VIX", name: "India VIX", price: 12.85, change: -0.45, changePercent: -3.38 },
        ]

        setMarkets(initialMarkets)
      } catch (err) {
        console.error('Failed to fetch markets:', err)
      }
    }

    fetchMarkets()

    // Auto-refresh every 30 seconds
    const interval = setInterval(async () => {
      try {
        // Fetch Indian markets
        const nseRes = await fetch('/api/market/indmoney?type=indices')
        if (nseRes.ok) {
          const nseData = await nseRes.json()
          if (nseData.indices) {
            setMarkets(prev => {
              const newMarkets = [...prev]
              const nifty = nseData.indices.find((i: any) => i.symbol === 'NIFTY')
              const banknifty = nseData.indices.find((i: any) => i.symbol === 'BANKNIFTY')
              
              if (nifty) {
                const niftyIdx = newMarkets.findIndex(m => m.symbol === 'NIFTY')
                if (niftyIdx >= 0) {
                  newMarkets[niftyIdx] = {
                    ...newMarkets[niftyIdx],
                    price: nifty.lastPrice,
                    change: (nifty.lastPrice * nifty.pChange / 100),
                    changePercent: nifty.pChange,
                  }
                }
              }
              if (banknifty) {
                const bankniftyIdx = newMarkets.findIndex(m => m.symbol === 'BANKNIFTY')
                if (bankniftyIdx >= 0) {
                  newMarkets[bankniftyIdx] = {
                    ...newMarkets[bankniftyIdx],
                    price: banknifty.lastPrice,
                    change: (banknifty.lastPrice * banknifty.pChange / 100),
                    changePercent: banknifty.pChange,
                  }
                }
              }
              return newMarkets
            })
          }
        }

        // Fetch BTCUSD
        const btcRes = await fetch('/api/market/delta')
        if (btcRes.ok) {
          const btcData = await btcRes.json()
          setMarkets(prev => {
            const newMarkets = [...prev]
            const btcIndex = newMarkets.findIndex(m => m.symbol === 'BTCUSD')
            if (btcIndex >= 0) {
              newMarkets[btcIndex] = {
                ...newMarkets[btcIndex],
                price: btcData.price || newMarkets[btcIndex].price,
                change: (btcData.price || newMarkets[btcIndex].price) * (btcData.changePercent || 0) / 100,
                changePercent: btcData.changePercent || newMarkets[btcIndex].changePercent,
              }
            }
            return newMarkets
          })
        }
      } catch (err) {
        console.error('Failed to refresh markets:', err)
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-[#0D0F14] border-b border-[#1E293B] overflow-hidden">
      <div className="flex items-center">
        {/* Label */}
        <div className="shrink-0 bg-[#00E5FF]/10 px-4 py-2 border-r border-[#1E293B]">
          <span className="text-xs font-bold text-[#00E5FF] uppercase tracking-wider">Global Markets</span>
          <span className="block text-[9px] text-slate-500 mt-0.5" title="NSE India • Delta Exchange • Yahoo Finance">NSE • Delta • Yahoo</span>
        </div>
        
        {/* Moving ticker */}
        <div className="flex-1 overflow-hidden">
          <div className="flex animate-marquee whitespace-nowrap">
            {[...markets, ...markets].map((item, idx) => {
              const isPositive = item.change >= 0
              return (
                <div
                  key={`${item.symbol}-${idx}`}
                  className="flex items-center gap-3 px-6 py-2 border-r border-[#1E293B]/50"
                >
                  <span className="text-xs font-bold text-white">{item.symbol}</span>
                  <span className="text-xs font-mono text-[#94A3B8]">
                    {item.symbol.includes('USD') || item.symbol === 'GOLD' || item.symbol === 'SILVER' || item.symbol === 'CRUDE' ? '$' : 
                     item.symbol === 'USDINR' ? '₹' : '₹'}
                    {item.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className={`flex items-center gap-1 text-xs font-medium ${isPositive ? 'text-[#00E676]' : 'text-[#FF1744]'}`}>
                    {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {isPositive ? '+' : ''}{item.changePercent.toFixed(2)}%
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Custom animation styles */}
      <style jsx>{`
        @keyframes marquee {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }
        
        .animate-marquee {
          animation: marquee 60s linear infinite;
        }
        
        .animate-marquee:hover {
          animation-play-state: paused;
        }
      `}</style>
    </div>
  )
}
