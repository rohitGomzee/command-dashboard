/**
 * /api/trading/execute
 *
 * Single endpoint for paper-trade lifecycle:
 *   GET ?agent=nifty  -> check positions against current price (tick)
 *   POST { agent, signal, gated, spotPrice } -> place paper trade
 *
 * Cron hits GET every 5 minutes during market hours.
 * Signal generator hits POST when a signal is gated to ENTRY.
 */

import { NextRequest, NextResponse } from 'next/server';
import { placePaperTrade, tickPositions, getExecutorState } from '@/lib/paper-executor';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const VALID_AGENTS = ['nifty', 'banknifty', 'btcusd'] as const;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const agent = searchParams.get('agent') as 'nifty' | 'banknifty' | 'btcusd' | null;
    const spotStr = searchParams.get('spot');
    const premiumStr = searchParams.get('premium');

    if (!agent || !VALID_AGENTS.includes(agent)) {
      return NextResponse.json({ error: 'Valid agent (nifty|banknifty|btcusd) required' }, { status: 400 });
    }

    // If no spot provided, just return state
    if (!spotStr) {
      return NextResponse.json({ agent, state: getExecutorState(agent) });
    }

    const spot = parseFloat(spotStr);
    const premium = premiumStr ? parseFloat(premiumStr) : undefined;

    if (isNaN(spot)) {
      return NextResponse.json({ error: 'spot must be a number' }, { status: 400 });
    }

    const result = tickPositions(agent, spot, premium);
    return NextResponse.json({
      agent,
      spot,
      premium,
      ...result,
      state: getExecutorState(agent),
    });
  } catch (err: any) {
    console.error('[execute] GET error:', err);
    return NextResponse.json({ error: 'Internal error', message: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { agent, signal, gated, spotPrice } = body;

    if (!agent || !VALID_AGENTS.includes(agent)) {
      return NextResponse.json({ error: 'Valid agent required' }, { status: 400 });
    }
    if (!signal || !gated) {
      return NextResponse.json({ error: 'signal and gated required' }, { status: 400 });
    }
    if (gated.decision !== 'ENTRY') {
      return NextResponse.json({ error: 'Signal not gated to ENTRY', gated }, { status: 400 });
    }
    if (typeof spotPrice !== 'number') {
      return NextResponse.json({ error: 'spotPrice required' }, { status: 400 });
    }

    const result = placePaperTrade({ agent, signal, gated, spotPrice });
    if (!result.placed) {
      return NextResponse.json({ placed: false, reason: result.reason }, { status: 409 });
    }
    return NextResponse.json({
      placed: true,
      trade: result.trade,
      agent,
    });
  } catch (err: any) {
    console.error('[execute] POST error:', err);
    return NextResponse.json({ error: 'Internal error', message: err?.message }, { status: 500 });
  }
}