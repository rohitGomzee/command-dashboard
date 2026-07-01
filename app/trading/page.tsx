'use client'

import { useState, useMemo, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { TrendingUp, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { HomeButton } from '@/components/home-button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { useTradingState, usePaperTrading, useLivePositions, useRealizedPnl, PaperPosition, PaperTrade, PaperTradingAgentData } from '@/lib/query-client'
import { GlobalCards } from '@/components/market/GlobalCards'
import { MoversPanel } from '@/components/market/MoversPanel'
import { Watchlist } from '@/components/market/Watchlist'
import { LiveStrategySignals } from '@/components/trading/LiveStrategySignals'
import { NetPnLCard } from '@/components/trading/NetPnLCard'
import { TauricAdvisoryRow } from '@/components/trading/TauricAdvisoryRow'
import { TauricRecommendationsCard } from '@/components/trading/TauricRecommendationsCard'
import { IndexStrikesCard } from '@/components/trading/IndexStrikesCard'
// News cards (National / International / Crypto) replace old market news section
// (NewsSection moved to /overview page)
import dynamic from 'next/dynamic'

// ChartModal pulls in lightweight-charts (~150KB gzipped). Lazy-load it
// so it only downloads when the user actually opens a chart.
const ChartModal = dynamic(
  () => import('@/components/market/ChartModal').then(m => m.ChartModal),
  { ssr: false }
)

// Ask Hansal — trading chatbot dock (right-rail, collapsible)
import { TradingChatDock } from '@/components/trading/TradingChatDock'

// Dhan live scaffold panel — mode, kill-switch, risk caps, orders-today, token
import { DhanLivePanel } from '@/components/trading/DhanLivePanel'

// Live API shapes
interface LivePosition {
  id?: string
  strike?: number
  type?: 'CE' | 'PE' | 'CALL' | 'PUT'
  symbol?: string
  underlying?: string
  entry_price?: number
  current_price?: number
  quantity?: number
  qty?: number
  pnl?: number
  entry_time?: string
}

interface PaperTradingAgent {
  agent: string
  instrument?: string
  underlying?: string
  status?: string
  capital?: { initial: number; current: number; pnl: number; pnl_percent: number }
  positions?: LivePosition[]
  today_trades?: any[]
  total_trades?: number
  win_rate?: number
  market_status?: string
  last_signal_time?: string | null
}

interface TradingStateLive {
  capital: number
  pnl: number
  pnlPercent: number
  position: 'LONG' | 'SHORT' | 'HOLD'
  niftySpot: number
  niftyChange: number
  bankniftySpot?: number
  bankniftyChange?: number
  dhanAccountConnected?: boolean
  dataSource?: string
}

interface PositionRow extends LivePosition {
  symbol: string
  type: 'CALL' | 'PUT'
  strike: number
  entry: number
  current: number
  qty: number
  pnlComputed: number
  pnlPercent: number
}

interface SignalRow {
  id: string
  time: string
  symbol: string
  type: 'CALL' | 'PUT'
  strike?: number
  action: 'ENTRY' | 'EXIT' | 'TARGET' | 'SL'
  price: number
  pnl?: number
  agent?: string
}

function mapPosition(p: LivePosition, underlying: string, fallbackIdx: number): PositionRow {
  const typeRaw = (p.type || (p.symbol?.includes('PE') ? 'PUT' : 'CALL')).toUpperCase();
  const type: 'CALL' | 'PUT' = typeRaw.includes('P') && !typeRaw.includes('CALL') ? 'PUT' : 'CALL';
  const strike = p.strike ?? 0;
  const entry = Number(p.entry_price ?? 0);
  const current = Number(p.current_price ?? entry);
  const qty = Number(p.quantity ?? p.qty ?? 0);
  const pnlComputed = Number(p.pnl ?? (current - entry) * qty);
  const pnlPercent = entry > 0 ? ((current - entry) / entry) * 100 : 0;
  return {
    ...p,
    symbol: underlying,
    type,
    strike,
    entry,
    current,
    qty,
    pnlComputed,
    pnlPercent,
  };
}

function mapTradeToSignal(t: any, idx: number): SignalRow | null {
  if (!t || typeof t !== 'object') return null;
  const tType = (t.type || t.option_type || '').toString().toUpperCase();
  const type: 'CALL' | 'PUT' = tType.includes('P') && !tType.includes('CALL') ? 'PUT' : 'CALL';
  const action = (t.action || t.side || 'ENTRY').toString().toUpperCase() as SignalRow['action'];
  const time = t.entry_time || t.exit_time || t.time || t.timestamp || '';
  let prettyTime = '';
  try {
    if (time) {
      const d = new Date(time);
      if (!Number.isNaN(d.getTime())) {
        prettyTime = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      } else {
        prettyTime = String(time);
      }
    }
  } catch {
    prettyTime = String(time);
  }
  return {
    id: `${t.agent || ''}-${t.strike || ''}-${idx}-${time}`,
    time: prettyTime,
    symbol: t.underlying || t.symbol || (t.strike ? `${t.strike}` : 'NIFTY'),
    type,
    strike: t.strike,
    action,
    price: Number(t.entry_price ?? t.exit_price ?? t.price ?? 0),
    pnl: Number(t.pnl ?? 0) || undefined,
    agent: t.agent,
  };
}

export default function TradingPage() {
  // ── Live data via TanStack Query ──
  // 5s polling for both. Dedup: if any child component also uses
  // useTradingState() or usePaperTrading(), they share the same fetch.
  const stateQ = useTradingState(5_000);
  const paperQ = usePaperTrading(5_000);
  const liveQ = useLivePositions(5_000);
  const realizedQ = useRealizedPnl(30_000);

  const state = stateQ.data;
  const paper = paperQ.data;
  const live = liveQ.data;
  const realized = realizedQ.data;
  const capital = state?.capital ?? null;
  const todayPnl = state?.pnl ?? 0;
  const niftySpot = state?.niftySpot ?? null;
  const niftyChange = state?.niftyChange ?? 0;
  const dataSource = state?.dataSource || (stateQ.isError ? 'rate limited / stale' : 'connecting...');
  const lastUpdate = stateQ.dataUpdatedAt ? new Date(stateQ.dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

  // ── Derived state (memoised — only recompute when paper changes) ──
  const { positions, signals, tradesToday, winRate, wins, losses, totalTrades, botRunning } = useMemo(() => {
    const niftyAgent: PaperTradingAgentData | undefined = paper?.nifty;
    const bankniftyAgent: PaperTradingAgentData | undefined = paper?.banknifty;

    const positions: PositionRow[] = [];
    niftyAgent?.positions?.forEach((pos, i) => positions.push(mapPosition(pos, 'NIFTY', i)));
    bankniftyAgent?.positions?.forEach((pos, i) => positions.push(mapPosition(pos, 'BANKNIFTY', i)));

    const allSignals: SignalRow[] = [];
    const collect = (agentName: string, trades: PaperTrade[] | undefined) => {
      if (!Array.isArray(trades)) return;
      trades.forEach((t, i) => {
        const sig = mapTradeToSignal({ ...t, agent: t?.agent || agentName }, i);
        if (sig) allSignals.push(sig);
      });
    };
    collect('nifty', niftyAgent?.today_trades);
    collect('banknifty', bankniftyAgent?.today_trades);
    allSignals.sort((a, b) => (b.time || '').localeCompare(a.time || ''));

    const tradesTodayCount = (niftyAgent?.today_trades?.length || 0) + (bankniftyAgent?.today_trades?.length || 0);
    const totalT = (niftyAgent?.total_trades || 0) + (bankniftyAgent?.total_trades || 0);
    const wr = totalT > 0 ? ((niftyAgent?.win_rate || 0) + (bankniftyAgent?.win_rate || 0)) / 2 : 0;
    const allTrades = [...(niftyAgent?.today_trades || []), ...(bankniftyAgent?.today_trades || [])];
    let w = 0, l = 0;
    for (const tr of allTrades) {
      if (typeof tr?.pnl === 'number') {
        if (tr.pnl > 0) w++;
        else if (tr.pnl < 0) l++;
      }
    }

    const botOn = niftyAgent?.status === 'active' || bankniftyAgent?.status === 'active'
      || (niftyAgent?.capital?.current ?? 0) !== (niftyAgent?.capital?.initial ?? 0)
      || (bankniftyAgent?.capital?.current ?? 0) !== (bankniftyAgent?.capital?.initial ?? 0);

    return {
      positions,
      signals: allSignals.slice(0, 20),
      tradesToday: tradesTodayCount,
      winRate: wr,
      wins: w,
      losses: l,
      totalTrades: totalT,
      botRunning: botOn,
    };
  }, [paper]);

  function handleBotControl(action: 'start' | 'stop' | 'restart') {
    // Local UI feedback only — the actual bot is server-side.
    // Trigger a refresh on restart so we see the new state quickly.
    if (action === 'start') {/* no-op: derived from server */}
    else if (action === 'stop') {/* no-op */}
    else {
      // restart: re-trigger query
      paperQ.refetch();
      stateQ.refetch();
    }
  }

  // Global Market Signals � modal state
  const [chartModal, setChartModal] = useState<null | { ticker: string; name?: string; region: 'IN' | 'US'; securityId?: number }>(null);

  const openChart = (item: { ticker?: string; symbol?: string; name?: string; region: 'IN' | 'US'; securityId?: number; id?: string }) => {
    setChartModal({
      ticker: (item.ticker || item.symbol || item.id || '').toUpperCase(),
      name: item.name,
      region: item.region,
      securityId: item.securityId,
    });
  };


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
                botRunning ? "bg-positive animate-pulse motion-reduce:animate-none" : "bg-muted-foreground"
              )} />
              {botRunning ? 'BOT RUNNING' : 'BOT STOPPED'}
            </Badge>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 overflow-auto p-4 lg:p-6" aria-label="Trading terminal">
        <header className="mb-4 flex items-center gap-3">
          <HomeButton />
          <h1 className="font-mono text-lg font-semibold tracking-tight text-white">Trading Terminal</h1>
        </header>
        <div className="mx-auto max-w-[1800px] space-y-4">

          {/* Net P&L tiles — one per asset class (BTCUSD, Indian F&O, Indian Stocks, US Stocks) */}
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="w-72">
            <NetPnLCard source="btcusd" />
          </div>
          <div className="w-72">
            <NetPnLCard source="indian-fno" />
          </div>
          <div className="w-72">
            <NetPnLCard source="indian-stocks" />
          </div>
          <div className="w-72">
            <NetPnLCard source="us-stocks" />
          </div>
        </div>

          {/* Dhan live scaffold panel — mode / kill-switch / risk caps / orders-today / token */}
          <div className="mb-4">
            <DhanLivePanel />
          </div>


          {/* Live Positions (REAL — from Delta + Dhan) */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Live Positions</h2>
                  <Badge variant="outline" className="border-primary/30 text-[10px] text-primary">Delta + Dhan</Badge>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  {!liveQ.isLoading && (
                    <>
                      <span className={cn("inline-block h-1.5 w-1.5 rounded-full", live?.sources.delta.ok ? "bg-positive" : "bg-muted-foreground")} />
                      delta
                      <span className={cn("ml-2 inline-block h-1.5 w-1.5 rounded-full", live?.sources.dhan.ok ? "bg-positive" : "bg-muted-foreground")} />
                      dhan
                    </>
                  )}
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Instrument</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Symbol</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Side</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Size</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Entry</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Mark</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Unrealized P&L</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {liveQ.isLoading ? (
                    <TableRow className="border-border">
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                        Loading live positions…
                      </TableCell>
                    </TableRow>
                  ) : (live?.positions?.length ?? 0) === 0 ? (
                    <TableRow className="border-border">
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                        No open positions. BTCUSD / NIFTY / BANKNIFTY positions will appear here in real time.
                      </TableCell>
                    </TableRow>
                  ) : live!.positions.map((pos) => {
                    const isUsd = pos.instrument === 'BTCUSD';
                    const pnlAbs = Math.abs(pos.unrealizedPnl);
                    const fmt = (n: number) => isUsd
                      ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                      : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
                    return (
                      <TableRow key={pos.id} className="border-border">
                        <TableCell>
                          <Badge variant="outline" className={cn(
                            "h-5 text-[10px]",
                            pos.instrument === 'BTCUSD' ? "border-orange-500/40 text-orange-500" :
                            pos.instrument === 'NIFTY' ? "border-blue-500/40 text-blue-500" :
                            pos.instrument === 'BANKNIFTY' ? "border-purple-500/40 text-purple-500" :
                            "border-muted-foreground/40 text-muted-foreground"
                          )}>
                            {pos.instrument}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm font-medium text-foreground">{pos.underlying}</TableCell>
                        <TableCell>
                          <Badge variant={pos.side === 'LONG' ? 'default' : 'destructive'} className="h-5 text-[10px]">
                            {pos.side}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm text-right text-foreground tabular-nums">{pos.size}</TableCell>
                        <TableCell className="font-mono text-sm text-right text-foreground tabular-nums">{fmt(pos.entryPrice)}</TableCell>
                        <TableCell className="font-mono text-sm text-right text-foreground tabular-nums">{fmt(pos.markPrice)}</TableCell>
                        <TableCell className={cn(
                          "font-mono text-sm text-right font-medium tabular-nums",
                          pos.unrealizedPnl >= 0 ? "text-positive" : "text-negative"
                        )}>
                          {pos.unrealizedPnl >= 0 ? '+' : '-'}{fmt(pnlAbs)}
                        </TableCell>
                        <TableCell className="text-[10px] uppercase text-muted-foreground">{pos.source}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </section>

          {/* Live Strategy Signals (4 backtest-validated winners, 30s poll) */}
          <LiveStrategySignals />

          {/* Tauric Multi-Agent Advisory (v1: observability only, NOT wired to signal-gate) */}
          <TauricAdvisoryRow />

          {/* Tauric Daily Stock Recommendations (5-6 NIFTY 50 + NASDAQ picks, background job) */}
          <TauricRecommendationsCard />

          {/* Intraday NIFTY/BANKNIFTY strikes: Tauric brief -> Hansal -> strike recs (3x/day, WhatsApp push) */}
          <IndexStrikesCard />

          {/* Global Market Signals: Gainers / Losers / Watchlist (restored per Rohit 01:31 IST) */}
          <section className="mt-6 space-y-4">
            <GlobalCards onSelect={(c) => openChart({ ticker: c.symbol, name: c.name, region: c.region === 'CRYPTO' ? 'US' : c.region })} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <MoversPanel onSelect={(m) => openChart({ ticker: m.symbol, name: m.name, region: m.region, securityId: m.securityId })} />
              </div>
              <div className="lg:col-span-1">
                <Watchlist onSelect={(w) => openChart({ ticker: w.ticker, name: w.name, region: w.region })} />
              </div>
            </div>
          </section>

          </div>
      </main>

      {chartModal && (
        <ChartModal
          ticker={chartModal.ticker}
          name={chartModal.name}
          region={chartModal.region}
          securityId={chartModal.securityId}
          onClose={() => setChartModal(null)}
        />
      )}

      {/* Ask Hansal — trading chatbot dock */}
      <TradingChatDock />
    </div>
  )
}
