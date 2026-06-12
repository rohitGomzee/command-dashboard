'use client'

import { useState, useEffect } from 'react'
import { TrendingUp, Activity, Play, Square, RotateCcw, Target, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

interface Position {
  symbol: string
  type: 'CALL' | 'PUT'
  strike: number
  entry: number
  current: number
  qty: number
  pnl: number
  pnlPercent: number
}

interface Signal {
  time: string
  symbol: string
  type: 'CALL' | 'PUT'
  strike: number
  action: 'ENTRY' | 'EXIT' | 'TARGET' | 'SL'
  price: number
  pnl?: number
}

const mockPositions: Position[] = [
  { symbol: 'NIFTY', type: 'CALL', strike: 23250, entry: 52.30, current: 64.57, qty: 350, pnl: 866, pnlPercent: 23.4 },
  { symbol: 'NIFTY', type: 'PUT', strike: 23200, entry: 37.90, current: 46.05, qty: 510, pnl: 4155, pnlPercent: 21.5 },
]

const mockSignals: Signal[] = [
  { time: '10:30 AM', symbol: 'NIFTY 23150', type: 'CALL', strike: 23150, action: 'EXIT', price: 64.57, pnl: 866 },
  { time: '10:15 AM', symbol: 'NIFTY 23150', type: 'CALL', strike: 23150, action: 'ENTRY', price: 51.30 },
  { time: '12:35 PM', symbol: 'NIFTY 23200', type: 'PUT', strike: 23200, action: 'EXIT', price: 46.05, pnl: 4155 },
  { time: '12:20 PM', symbol: 'NIFTY 23200', type: 'PUT', strike: 23200, action: 'ENTRY', price: 37.90 },
  { time: '2:45 PM', symbol: 'NIFTY 23250', type: 'PUT', strike: 23250, action: 'ENTRY', price: 37.95 },
]

export default function TradingPage() {
  const [positions, setPositions] = useState<Position[]>(mockPositions)
  const [signals, setSignals] = useState<Signal[]>(mockSignals)
  const [botRunning, setBotRunning] = useState(false)
  const [capital, setCapital] = useState(68655)
  const [todayPnl, setTodayPnl] = useState(5021)

  // Simulate real-time updates
  useEffect(() => {
    const interval = setInterval(() => {
      // Update positions with slight variations
      setPositions(prev => prev.map(pos => ({
        ...pos,
        current: pos.current * (1 + (Math.random() - 0.5) * 0.02),
        pnl: Math.round((pos.current - pos.entry) * pos.qty),
        pnlPercent: ((pos.current - pos.entry) / pos.entry * 100)
      })))
      
      // Update capital and P&L
      setCapital(prev => prev + Math.round(Math.random() * 100 - 50))
      setTodayPnl(prev => prev + Math.round(Math.random() * 100 - 50))
    }, 3000)

    return () => clearInterval(interval)
  }, [])

  async function handleBotControl(action: 'start' | 'stop' | 'restart') {
    if (action === 'start') setBotRunning(true)
    else if (action === 'stop') setBotRunning(false)
    else {
      setBotRunning(false)
      setTimeout(() => setBotRunning(true), 1000)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <TrendingUp className="h-6 w-6 text-primary" />
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Trading Terminal</h1>
              <p className="text-xs text-muted-foreground">NIFTY Options • Live Positions</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant={botRunning ? 'default' : 'secondary'} className={cn(
              "px-2 py-0.5 text-xs font-medium",
              botRunning ? "bg-positive/10 text-positive" : "bg-muted text-muted-foreground"
            )}>
              <span className={cn(
                "mr-1.5 inline-block h-1.5 w-1.5 rounded-full",
                botRunning ? "bg-positive animate-pulse" : "bg-muted-foreground"
              )} />
              {botRunning ? 'BOT RUNNING' : 'BOT STOPPED'}
            </Badge>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">
          
          {/* Capital & P&L Cards */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Total Capital</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
                ₹{capital.toLocaleString('en-IN')}
              </p>
              <p className="mt-1 text-xs text-positive">+₹16,165 (+30.8%)</p>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Today's P&L</p>
              <p className={cn(
                "mt-2 font-mono text-2xl font-semibold tabular-nums",
                todayPnl >= 0 ? "text-positive" : "text-negative"
              )}>
                {todayPnl >= 0 ? '+' : '-'}₹{Math.abs(todayPnl).toLocaleString('en-IN')}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{todayPnl > 0 ? '3W / 0L' : 'Adjusting positions'}</p>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Win Rate</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">92.3%</p>
              <p className="mt-1 text-xs text-muted-foreground">12W / 1L (13 trades)</p>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Active Positions</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{positions.length}</p>
              <p className="mt-1 text-xs text-muted-foreground">Total exposure: ₹{(positions.reduce((sum, p) => sum + p.current * p.qty, 0) / 1000).toFixed(1)}K</p>
            </Card>
          </section>

          {/* Hansal Bot Controls */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="rounded-lg border-border bg-card p-4 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-primary" />
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Hansal Bot Control</h2>
                </div>
                <Badge variant="outline" className="border-primary/20 text-primary">
                  NIFTY Options Scalping
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <Button
                  onClick={() => handleBotControl('start')}
                  disabled={botRunning}
                  className={cn(
                    "h-9 text-xs font-medium",
                    botRunning 
                      ? "bg-muted text-muted-foreground cursor-not-allowed" 
                      : "bg-positive hover:bg-positive/90 text-white"
                  )}
                >
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  Start Bot
                </Button>

                <Button
                  onClick={() => handleBotControl('stop')}
                  disabled={!botRunning}
                  className={cn(
                    "h-9 text-xs font-medium",
                    !botRunning 
                      ? "bg-muted text-muted-foreground cursor-not-allowed" 
                      : "bg-negative hover:bg-negative/90 text-white"
                  )}
                >
                  <Square className="mr-1.5 h-3.5 w-3.5" />
                  Stop Bot
                </Button>

                <Button
                  onClick={() => handleBotControl('restart')}
                  variant="outline"
                  className="h-9 border-border text-xs font-medium hover:bg-muted"
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Restart
                </Button>
              </div>

              <div className="mt-4 grid grid-cols-4 gap-4 border-t border-border pt-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Strategy</p>
                  <p className="mt-1 font-mono text-sm text-foreground">Mean Reversion</p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Timeframe</p>
                  <p className="mt-1 font-mono text-sm text-foreground">5-min candles</p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Last Signal</p>
                  <p className="mt-1 font-mono text-sm text-foreground">2:45 PM</p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Accuracy</p>
                  <p className="mt-1 font-mono text-sm text-positive">92.3%</p>
                </div>
              </div>
            </Card>

            {/* Quick Stats */}
            <Card className="rounded-lg border-border bg-card p-4">
              <div className="mb-4 flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" />
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Session Stats</h2>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Trades Today</span>
                  <span className="font-mono text-sm font-medium text-foreground">3</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Win Rate</span>
                  <span className="font-mono text-sm font-medium text-positive">100%</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Avg Win</span>
                  <span className="font-mono text-sm font-medium text-positive">+₹1,674</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Largest Win</span>
                  <span className="font-mono text-sm font-medium text-positive">+₹4,155</span>
                </div>
                <div className="flex items-center justify-between border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">Profit Factor</span>
                  <span className="font-mono text-sm font-medium text-foreground">∞</span>
                </div>
              </div>
            </Card>
          </section>

          {/* Live Positions Table */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Live Positions</h2>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Symbol</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Type</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Strike</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Entry</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Current</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Qty</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">P&L</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">% Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {positions.map((position, i) => (
                    <TableRow key={i} className="border-border">
                      <TableCell className="font-mono text-sm font-medium text-foreground">{position.symbol}</TableCell>
                      <TableCell>
                        <Badge variant={position.type === 'CALL' ? 'default' : 'destructive'} className="h-5 text-[10px]">
                          {position.type}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-sm text-foreground">{position.strike}</TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">₹{position.entry.toFixed(2)}</TableCell>
                      <TableCell className={cn(
                        "font-mono text-sm text-right tabular-nums",
                        position.current > position.entry ? "text-positive" : "text-negative"
                      )}>₹{position.current.toFixed(2)}</TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">{position.qty}</TableCell>
                      <TableCell className={cn(
                        "font-mono text-sm text-right font-medium tabular-nums",
                        position.pnl >= 0 ? "text-positive" : "text-negative"
                      )}>
                        {position.pnl >= 0 ? '+' : '-'}₹{Math.abs(position.pnl).toLocaleString('en-IN')}
                      </TableCell>
                      <TableCell className={cn(
                        "font-mono text-sm text-right tabular-nums",
                        position.pnlPercent >= 0 ? "text-positive" : "text-negative"
                      )}>
                        {position.pnlPercent >= 0 ? '+' : ''}{position.pnlPercent.toFixed(1)}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

          {/* Signal History */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Signal History</h2>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Time</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Symbol</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Type</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Action</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Price</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">P&L</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {signals.map((signal, i) => (
                    <TableRow key={i} className="border-border">
                      <TableCell className="font-mono text-xs text-muted-foreground">{signal.time}</TableCell>
                      <TableCell className="font-mono text-sm text-foreground">{signal.symbol}</TableCell>
                      <TableCell>
                        <Badge variant={signal.type === 'CALL' ? 'default' : 'destructive'} className="h-5 text-[10px]">
                          {signal.type}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge 
                          variant="outline" 
                          className={cn(
                            "h-5 text-[10px]",
                            signal.action === 'ENTRY' ? "border-primary text-primary" :
                            signal.action === 'EXIT' ? "border-muted-foreground text-muted-foreground" :
                            signal.action === 'TARGET' ? "border-positive text-positive" :
                            "border-negative text-negative"
                          )}
                        >
                          {signal.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">₹{signal.price.toFixed(2)}</TableCell>
                      <TableCell className={cn(
                        "font-mono text-sm text-right tabular-nums",
                        signal.pnl ? (signal.pnl >= 0 ? "text-positive" : "text-negative") : "text-muted-foreground"
                      )}>
                        {signal.pnl ? `${signal.pnl >= 0 ? '+' : '-'}₹${Math.abs(signal.pnl).toLocaleString('en-IN')}` : '-'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

        </div>
      </main>
    </div>
  )
}
