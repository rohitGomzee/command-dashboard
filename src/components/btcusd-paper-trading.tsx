"use client"

import { useMemo } from "react"
import { useQuery } from '@tanstack/react-query'
import { TrendingUp, TrendingDown, Activity, DollarSign, BarChart3, Clock } from "lucide-react"
import { Card } from "@/components/ui/Card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface BTCPosition {
  entryPrice: number
  currentPrice: number
  qty: number
  pnl: number
  pnlPercent: number
  side: "LONG" | "SHORT"
  timestamp: string
}

interface BTCStats {
  totalTrades: number
  winRate: number
  totalPnl: number
  avgWin: number
  avgLoss: number
}

interface DeltaResponse {
  price?: number;
}

interface TradingStateResponse {
  position?: {
    entryPrice: number;
    qty: number;
    side?: "LONG" | "SHORT";
    timestamp?: string;
  };
  stats?: BTCStats;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function BTCUSDPaperTrading() {
  // TanStack Query: 3s polling for live price, 3s for paper trading state.
  // Dedup: if /trading page also uses usePaperTrading(), they share the cache.
  const priceQ = useQuery<DeltaResponse>({
    queryKey: ['market', 'delta'],
    queryFn: () => fetchJson<DeltaResponse>('/api/market/delta'),
    refetchInterval: 3_000,
  });
  const stateQ = useQuery<TradingStateResponse>({
    queryKey: ['trading', 'state', 'rahul'],
    queryFn: () => fetchJson<TradingStateResponse>('/api/trading/state?agent=rahul'),
    refetchInterval: 3_000,
  });

  const livePrice = priceQ.data?.price ?? 65838;
  const loading = priceQ.isLoading && !priceQ.data;

  const { position, stats } = useMemo(() => {
    const data = stateQ.data;
    let pos: BTCPosition | null = null;
    if (data?.position) {
      pos = {
        ...data.position,
        entryPrice: data.position.entryPrice,
        qty: data.position.qty,
        currentPrice: livePrice,
        pnl: (livePrice - data.position.entryPrice) * data.position.qty,
        pnlPercent: ((livePrice - data.position.entryPrice) / data.position.entryPrice) * 100,
      };
    }
    return {
      position: pos,
      stats: data?.stats ?? { totalTrades: 0, winRate: 0, totalPnl: 0, avgWin: 0, avgLoss: 0 },
    };
  }, [stateQ.data, livePrice]);

  const openPosition = () => {
    // Simulate opening a long position at current price
    const qty = 0.1 // 0.1 BTC
    const newPosition: BTCPosition = {
      entryPrice: livePrice,
      currentPrice: livePrice,
      qty: qty,
      pnl: 0,
      pnlPercent: 0,
      side: "LONG",
      timestamp: new Date().toISOString(),
    }
    setPosition(newPosition)
    
    // In production, this would call the paper trading API
    console.log('[BTC Paper Trading] Opening LONG position:', newPosition)
  }

  const closePosition = () => {
    if (!position) return
    
    // Simulate closing position
    console.log('[BTC Paper Trading] Closing position:', position)
    setPosition(null)
    
    // Update stats
    setStats(prev => ({
      ...prev,
      totalTrades: prev.totalTrades + 1,
      totalPnl: prev.totalPnl + position.pnl,
      winRate: position.pnl > 0 
        ? Math.round(((prev.winRate * prev.totalTrades) + 100) / (prev.totalTrades + 1))
        : Math.round((prev.winRate * prev.totalTrades) / (prev.totalTrades + 1)),
    }))
  }

  return (
    <Card className="rounded-lg border-border bg-card p-4">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-[#F7931A]" />
          <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">
            Rahul's BTCUSD Paper Trading
          </h2>
        </div>
        <Badge variant="outline" className="border-[#F7931A]/20 text-[#F7931A]">
          LIVE • ₹15,000
        </Badge>
      </div>

      {/* Live Price Display */}
      <div className="mb-4 rounded bg-[#F7931A]/5 p-3">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">BTCUSD Live Price</p>
            <p className="mt-1 font-mono text-3xl font-bold text-foreground">${livePrice.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">
              Updated: {new Date().toLocaleTimeString('en-IN')}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">24h Change</p>
            <p className={cn("mt-1 font-mono text-lg font-medium", livePrice >= 65838 ? "text-positive" : "text-negative")}>
              {livePrice >= 65838 ? '+' : ''}{((livePrice - 65838) / 65838 * 100).toFixed(2)}%
            </p>
          </div>
        </div>
      </div>

      {/* Active Position */}
      {position ? (
        <div className="mb-4 rounded border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <Badge className={cn(
              "text-xs font-medium",
              position.side === "LONG" ? "bg-positive text-white" : "bg-negative text-white"
            )}>
              {position.side}
            </Badge>
            <span className="text-xs text-muted-foreground">
              Opened: {new Date(position.timestamp).toLocaleTimeString('en-IN')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Entry Price</p>
              <p className="font-mono text-sm font-medium">${position.entryPrice?.toLocaleString() || '0'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Current Price</p>
              <p className="font-mono text-sm font-medium">${position.currentPrice?.toLocaleString() || '0'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Quantity</p>
              <p className="font-mono text-sm font-medium">{position.qty || 0} BTC</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Value</p>
              <p className="font-mono text-sm font-medium">${((position.currentPrice || 0) * (position.qty || 0)).toLocaleString()}</p>
            </div>
          </div>

          <div className="mt-4 rounded bg-muted/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Unrealized P&L</span>
              <span className={cn(
                "font-mono text-lg font-bold",
                (position.pnl || 0) >= 0 ? "text-positive" : "text-negative"
              )}>
                {(position.pnl || 0) >= 0 ? '+' : ''}${(position.pnl || 0).toFixed(2)} ({(position.pnlPercent || 0) >= 0 ? '+' : ''}{(position.pnlPercent || 0).toFixed(2)}%)
              </span>
            </div>
          </div>

          <Button
            onClick={closePosition}
            className="mt-3 w-full h-9 text-xs font-medium"
            variant={(position.pnl || 0) >= 0 ? "default" : "destructive"}
          >
            Close Position
          </Button>
        </div>
      ) : (
        <div className="mb-4 rounded border border-dashed border-border p-4 text-center">
          <DollarSign className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">No active position</p>
          <p className="text-xs text-muted-foreground">Waiting for signal...</p>
          <Button
            onClick={openPosition}
            className="mt-3 h-9 px-4 text-xs font-medium"
          >
            Open Long Position
          </Button>
        </div>
      )}

      {/* Trading Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded bg-card p-3 text-center">
          <BarChart3 className="mx-auto mb-1 h-4 w-4 text-primary" />
          <p className="text-xs text-muted-foreground">Total Trades</p>
          <p className="font-mono text-lg font-semibold">{stats.totalTrades}</p>
        </div>
        <div className="rounded bg-card p-3 text-center">
          <TrendingUp className="mx-auto mb-1 h-4 w-4 text-positive" />
          <p className="text-xs text-muted-foreground">Win Rate</p>
          <p className="font-mono text-lg font-semibold text-positive">{stats.winRate}%</p>
        </div>
        <div className="rounded bg-card p-3 text-center">
          <Clock className="mx-auto mb-1 h-4 w-4 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">Total P&L</p>
          <p className={cn("font-mono text-lg font-semibold", stats.totalPnl >= 0 ? "text-positive" : "text-negative")}>
            ${stats.totalPnl.toFixed(0)}
          </p>
        </div>
      </div>
    </Card>
  )
}
