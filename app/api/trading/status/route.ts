/**
 * /api/trading/status
 *
 * Aggregate status across all three paper-trader agents (nifty / banknifty /
 * btcusd), read from the live state.json files via the paper-executor
 * (single source of truth).
 *
 * Previously this route read a single legacy file at
 *   ../trading/hansal-bot/nifty-paper-trading-state.json
 * which no longer exists — so it 404'd on every call. Repointed 2026-06-30
 * to the canonical per-agent state so the endpoint is functional again.
 */

import { NextResponse } from 'next/server';
import { getExecutorState } from '@/lib/paper-executor';

export const dynamic = 'force-dynamic';

type Agent = 'nifty' | 'banknifty' | 'btcusd';
const AGENTS: Agent[] = ['nifty', 'banknifty', 'btcusd'];

function summarize(agent: Agent) {
  const s = getExecutorState(agent) as any;
  const positions = Array.isArray(s.positions) ? s.positions : [];
  const todayTrades = Array.isArray(s.today_trades) ? s.today_trades : [];
  const totalTrades = typeof s.total_trades === 'number' ? s.total_trades : (Array.isArray(s.trades) ? s.trades.length : 0);
  const wins = typeof s.wins === 'number' ? s.wins : 0;
  const todayPnL = todayTrades.reduce((sum: number, t: any) => sum + (Number(t.pnl) || 0), 0);
  const winRate = totalTrades > 0 ? +((wins / totalTrades) * 100).toFixed(1) : 0;

  return {
    agent,
    capital: s.capital ?? null,
    inPosition: positions.length > 0,
    openPositions: positions.length,
    currentPosition: positions[0] ?? null,
    tradesToday: todayTrades.length,
    todayPnL,
    totalTrades,
    winRate,
    todayDate: s.today_date ?? null,
    lastUpdate: s.lastUpdate ?? s.last_update ?? s.started_at ?? null,
  };
}

export async function GET() {
  try {
    const agents = AGENTS.map(summarize);
    const totalPnL = agents.reduce((n, a) => n + (a.capital?.pnl ?? 0), 0);
    return NextResponse.json({
      asOf: new Date().toISOString(),
      agents,
      totalPnL,
      anyInPosition: agents.some((a) => a.inPosition),
    });
  } catch (error) {
    console.error('Error reading trading status:', error);
    return NextResponse.json({ error: 'Failed to read trading state' }, { status: 500 });
  }
}