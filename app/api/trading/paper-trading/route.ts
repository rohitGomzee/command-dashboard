import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || 'C:\\Users\\Rohit\\.openclaw\\workspace';
const VALID_AGENTS = ['nifty', 'banknifty', 'btcusd'];

type Agent = 'nifty' | 'banknifty' | 'btcusd';

function readState(agent: Agent) {
  const path = join(WORKSPACE_ROOT, 'trading', `${agent}-paper-trader`, 'state.json');
  if (existsSync(path)) {
    return { path, state: JSON.parse(readFileSync(path, 'utf-8')) };
  }
  return { path, state: null };
}

function writeState(agent: Agent, state: any) {
  const dir = join(WORKSPACE_ROOT, 'trading', `${agent}-paper-trader`);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 2), 'utf-8');
}

function readConfig(agent: Agent) {
  const path = join(WORKSPACE_ROOT, 'trading', `${agent}-paper-trader`, `config.json`);
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf-8'));
  return null;
}

function defaultState(agent: Agent) {
  return {
    status: 'starting',
    started_at: new Date().toISOString(),
    capital: { initial: 15000, current: 15000, pnl: 0, pnl_percent: 0 },
    positions: [],
    today_trades: [],
    today_date: new Date().toISOString().slice(0, 10),
    total_trades: 0,
    win_rate: 0,
    last_signal_time: null,
    market_status: 'open',
    notifications_sent: [],
  };
}

function todayIst() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getAgentSummary(agent: Agent) {
  const { state } = readState(agent);
  const config = readConfig(agent);
  const s = state || defaultState(agent);
  return {
    agent,
    instrument: config?.instrument || 'UNKNOWN',
    underlying: config?.underlying || null,
    strategy: config?.strategy?.name || null,
    status: s.status,
    capital: s.capital,
    positions: s.positions,
    today_trades: s.today_trades,
    total_trades: s.total_trades,
    win_rate: s.win_rate,
    market_status: s.market_status,
    last_signal_time: s.last_signal_time,
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const agent = searchParams.get('agent');

    if (agent) {
      if (!VALID_AGENTS.includes(agent)) {
        return NextResponse.json({ error: `Invalid agent. Must be one of: ${VALID_AGENTS.join(', ')}` }, { status: 400 });
      }
      return NextResponse.json(getAgentSummary(agent as Agent));
    }

    // No agent specified — return all 3
    const summaries: Record<string, any> = {};
    for (const a of VALID_AGENTS) {
      summaries[a] = getAgentSummary(a as Agent);
    }
    return NextResponse.json({
      nifty: summaries.nifty,
      banknifty: summaries.banknifty,
      btcusd: summaries.btcusd,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error reading paper trading state:', error);
    return NextResponse.json({ error: 'Internal error', message: String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { agent, signal, spotPrice, indicators, regime, playbook } = body;

    if (!VALID_AGENTS.includes(agent)) {
      return NextResponse.json({ error: `Invalid agent. Must be one of: ${VALID_AGENTS.join(', ')}` }, { status: 400 });
    }
    if (!signal || signal.action !== 'ENTRY') {
      return NextResponse.json({ error: 'Invalid signal. Only ENTRY actions accepted.' }, { status: 400 });
    }
    if (!regime || !playbook) {
      return NextResponse.json(
        { error: 'Trade is not gated. Pass through /api/trading/signal-gate first and include the returned regime and playbook.' },
        { status: 400 }
      );
    }

    // Re-gate to ensure signal is still valid
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';
    const { state } = readState(agent);
    const config = readConfig(agent);
    const pnlPct = (state?.capital?.pnl_percent || 0) / 100;
    const maxTradesPerDay = config?.risk_management?.max_positions || 1;
    const dailyStopLossPct = (config?.risk_management?.daily_stoploss || 0.05);

    // 2026-06-24: include open_positions so signal-gate can enforce NO_AVERAGING_DOWN
    const open_positions = (state?.positions || [])
      .filter((p: any) => p.status === 'OPEN')
      .map((p: any) => ({
        underlying: config?.underlying,
        strike: p.strike,
        type: p.signal?.type || p.side,
        side: p.side,
        pnl: p.pnl || 0,
        entry_price: p.entry_price,
      }));

    const riskState = {
      tradesToday: state?.today_trades?.length || 0,
      maxTradesPerDay,
      dailyLossLimitHit: pnlPct <= -0.015,
      weeklyLossLimitHit: pnlPct <= -0.05,
      pnlPctOfCapital: pnlPct,
      dailyStopLossPct,
      open_positions,
    };

    // Inject underlying into signal so signal-gate can enforce NO_SENSEX_OPTIONS
    const signalWithUnderlying = {
      ...signal,
      underlying: config?.underlying || signal?.underlying,
    };

    const market = agent === 'btcusd' ? 'btcusd' : 'indian';

    const gateRes = await fetch(`${baseUrl}/api/trading/signal-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: config?.agent || agent,
        market,
        signal: signalWithUnderlying,
        spotPrice,
        indicators,
        state: riskState,
      }),
      cache: 'no-store',
    });

    if (!gateRes.ok) {
      return NextResponse.json(
        { error: 'Signal gate unavailable. Trade not placed.' },
        { status: 503 }
      );
    }

    const gateDecision = await gateRes.json();
    if (gateDecision.decision !== 'ENTRY') {
      return NextResponse.json(
        { error: 'Trade vetoed by signal gate', veto: gateDecision },
        { status: 403 }
      );
    }

    // Place the paper trade
    const { state: currentState } = readState(agent);
    const s = currentState || defaultState(agent);

    // Daily reset check
    const today = todayIst();
    if (s.today_date !== today) {
      s.today_date = today;
      s.today_trades = [];
    }

    const trade = {
      id: `${agent}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      agent,
      instrument: config?.instrument,
      signal: gateDecision.gatedSignal || signal,
      regime: gateDecision.regime,
      playbook: gateDecision.playbook,
      spot_price: spotPrice,
      status: 'OPEN',
      pnl: 0,
    };

    if (!s.positions) s.positions = [];
    if (!s.today_trades) s.today_trades = [];
    s.positions.push(trade);
    s.today_trades.push(trade);
    s.total_trades = (s.total_trades || 0) + 1;
    s.last_signal_time = trade.timestamp;
    s.status = 'active';

    writeState(agent, s);

    return NextResponse.json({
      success: true,
      trade,
      agent,
      message: `Trade placed: ${agent} (${config?.instrument}) | ${gateDecision.regime} | Playbook ${gateDecision.playbook}`,
    });
  } catch (err) {
    console.error('[paper-trading] POST error:', err);
    return NextResponse.json(
      { error: 'Internal error', message: (err as any)?.message || String(err) },
      { status: 500 }
    );
  }
}