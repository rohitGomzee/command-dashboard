/**
 * /api/paper-trader/daily-report
 *
 * Reads the 3 paper-trader state.json files (nifty/banknifty/btcusd), aggregates
 * each agent's trades for the current IST day, and writes a RunData-shaped JSON
 * to data/backtest/{runId}.json (and latest.json) so the /backtest page picks it up.
 *
 * Discriminator:  `kind: 'paper-trader-daily'` and runId prefix `daily-YYYYMMDD`
 * so the backtest UI can label these differently from backtest sweeps.
 *
 * Triggered by:
 *   - OpenClaw Paper Trader Daily Report  scheduled task  (16:00 IST weekdays)
 *   - Manual POST  (e.g. during testing / backfilling)
 *
 * No auto-tuning of config.json.  This report is human-readable only — Rohit
 * reviews it on /backtest and tweaks strategies manually.
 */

import { NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

interface PaperPosition {
  id: string;
  timestamp?: string;
  agent?: string;
  instrument?: string;
  side?: 'LONG' | 'SHORT' | 'CALL' | 'PUT' | 'CE' | 'PE';
  strike?: number;
  entry_price?: number;
  spot_at_entry?: number;
  exit_price?: number;
  exit_time?: string;
  exit_reason?: string;
  status?: 'OPEN' | 'CLOSED';
  pnl?: number;
  regime?: string;
  playbook?: string;
  quantity?: number;
  signal_reason?: string;
  confidence?: number;
}

interface PaperState {
  status?: string;
  capital?: { initial: number; current: number; pnl: number; pnl_percent: number };
  positions?: PaperPosition[];
  total_trades?: number;
  wins?: number;
  losses?: number;
  win_rate?: number;
  market_status?: string;
  last_signal_time?: string | null;
}

interface AgentConfig {
  agent: 'hansal' | 'rahul';
  underlying: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD';
  interval: '5min' | '1min';
  statePath: string;
  bot: string;
  instrument: string;
}

const AGENTS: AgentConfig[] = [
  {
    agent: 'hansal',
    underlying: 'NIFTY',
    interval: '5min',
    statePath: 'trading/nifty-paper-trader/state.json',
    bot: 'paper-trader-nifty',
    instrument: 'NIFTY-5min',
  },
  {
    agent: 'hansal',
    underlying: 'BANKNIFTY',
    interval: '5min',
    statePath: 'trading/banknifty-paper-trader/state.json',
    bot: 'paper-trader-banknifty',
    instrument: 'BANKNIFTY-5min',
  },
  {
    agent: 'rahul',
    underlying: 'BTCUSD',
    interval: '1min',
    statePath: 'trading/btcusd-paper-trader/state.json',
    bot: 'paper-trader-btcusd',
    instrument: 'BTCUSD-1min',
  },
];

// Resolve paths relative to the workspace root (one level up from the dashboard
// dir), not process.cwd() which varies between `next dev` (dashboard/) and
// `next start` from npm scripts.
const WORKSPACE_ROOT = path.resolve(process.cwd(), '..');

function loadState(relPath: string): PaperState | null {
  const fullPath = path.join(WORKSPACE_ROOT, relPath);
  if (!existsSync(fullPath)) return null;
  try {
    return JSON.parse(readFileSync(fullPath, 'utf-8')) as PaperState;
  } catch (e) {
    console.error(`[daily-report] failed to load ${relPath}:`, e);
    return null;
  }
}

/** Convert an ISO timestamp to a unix-seconds number (matches backtest schema). */
function isoToUnix(iso?: string | null): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

/** True if the position closed on the given YYYY-MM-DD date (IST). */
function closedOnDate(pos: PaperPosition, ymd: string): boolean {
  if (pos.status !== 'CLOSED' || !pos.exit_time) return false;
  // exit_time is ISO UTC; convert to IST date string for comparison
  const d = new Date(pos.exit_time);
  if (Number.isNaN(d.getTime())) return false;
  // IST = UTC+5:30
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}` === ymd;
}

/** True if the position was opened on the given YYYY-MM-DD date (IST). */
function openedOnDate(pos: PaperPosition, ymd: string): boolean {
  if (!pos.timestamp) return false;
  const d = new Date(pos.timestamp);
  if (Number.isNaN(d.getTime())) return false;
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}` === ymd;
}

function computeMetrics(trades: PaperPosition[], initialEquity: number): {
  totalPnL: number;
  winRate: number;
  numTrades: number;
  profitFactor: number;
  maxDrawdown: number;
  sharpe: number;
  finalEquity: number;
} {
  let wins = 0, losses = 0;
  let grossProfit = 0, grossLoss = 0;
  let equity = initialEquity;
  let peak = initialEquity;
  let maxDd = 0;
  const returns: number[] = [];

  for (const t of trades) {
    const pnl = Number(t.pnl) || 0;
    equity += pnl;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? (equity - peak) / peak : 0;
    if (dd < maxDd) maxDd = dd;
    if (pnl > 0) {
      wins += 1;
      grossProfit += pnl;
      returns.push(pnl / initialEquity);
    } else if (pnl < 0) {
      losses += 1;
      grossLoss += Math.abs(pnl);
      returns.push(pnl / initialEquity);
    }
  }

  const numTrades = wins + losses;
  const winRate = numTrades > 0 ? wins / numTrades : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);

  // Sharpe: simple stddev-based, no annualization for intraday
  let sharpe = 0;
  if (returns.length >= 2) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length;
    const std = Math.sqrt(variance);
    sharpe = std > 0 ? (mean / std) * Math.sqrt(252) : 0;
  }

  return {
    totalPnL: Math.round((equity - initialEquity) * 100) / 100,
    winRate: Math.round(winRate * 10000) / 10000,
    numTrades,
    profitFactor: profitFactor === Infinity ? 99.99 : Math.round(profitFactor * 100) / 100,
    maxDrawdown: Math.round(maxDd * 10000) / 10000,
    sharpe: Math.round(sharpe * 100) / 100,
    finalEquity: Math.round(equity * 100) / 100,
  };
}

function buildEquityCurve(trades: PaperPosition[], initialEquity: number): number[] {
  // Backtest schema expects a flat list of equity points (one per bar).
  // For a daily report we sample at each trade close — same shape as backtest.
  const curve: number[] = [initialEquity];
  let eq = initialEquity;
  // For the seed phase (before any trade today) we still need many points to
  // match the backtest UI's expectation that equity is dense.  Backtest reports
  // typically have 1000+ entries for a 60d run; for a daily report a couple
  // hundred padding entries is plenty for the chart.
  for (let i = 0; i < 50; i++) curve.push(initialEquity);
  for (const t of trades) {
    eq += Number(t.pnl) || 0;
    curve.push(Math.round(eq * 100) / 100);
  }
  return curve;
}

/** Auto-generated "lessons learned" observations for human review. */
function buildLessons(
  cfg: AgentConfig,
  todayClosed: PaperPosition[],
  openCount: number,
  metrics: { winRate: number; totalPnL: number; numTrades: number },
): string[] {
  const lessons: string[] = [];

  if (metrics.numTrades === 0) {
    lessons.push(
      `${cfg.bot}: 0 trades closed today (${openCount} still open) — ` +
        `signal-gate vetoed, market closed, or no qualifying setup.`,
    );
    return lessons;
  }

  // Loss clustering
  const losers = todayClosed.filter((t) => (t.pnl || 0) < 0);
  const winners = todayClosed.filter((t) => (t.pnl || 0) > 0);
  if (losers.length > 0 && losers.length === todayClosed.length) {
    lessons.push(
      `All ${losers.length} trade(s) closed at a loss today — ` +
        `review exit_reason field; possible regime mismatch (${cfg.underlying} not in playbook regime).`,
    );
  }

  // Stop-loss vs time-exit split
  const slCount = losers.filter((t) => t.exit_reason === 'stop_loss').length;
  const teCount = losers.filter((t) => t.exit_reason === 'time_exit').length;
  if (slCount > 0) {
    lessons.push(
      `${slCount} of ${losers.length} losers hit stop_loss — consider tightening stop or filtering entries by regime.`,
    );
  }
  if (teCount > 0 && teCount === losers.length && losers.length > 1) {
    lessons.push(
      `All losers were time_exits with negative P&L — ` +
        `time_decay not favoring the position; consider shorter hold window for ${cfg.underlying}.`,
    );
  }

  // TP hits
  const tpHits = winners.filter((t) => t.exit_reason === 'take_profit').length;
  if (tpHits > 0) {
    lessons.push(
      `${tpHits} winner(s) hit take_profit — TP target is working for ${cfg.underlying}.`,
    );
  }

  // Regime distribution on entries
  const regimes = new Map<string, number>();
  for (const t of todayClosed) {
    const r = t.regime || 'unknown';
    regimes.set(r, (regimes.get(r) || 0) + 1);
  }
  if (regimes.size > 0) {
    const regStr = Array.from(regimes.entries())
      .map(([r, n]) => `${r}=${n}`)
      .join(', ');
    lessons.push(`Regime distribution today: ${regStr}.`);
  }

  // Playbook distribution
  const playbooks = new Map<string, number>();
  for (const t of todayClosed) {
    const p = t.playbook || 'unknown';
    playbooks.set(p, (playbooks.get(p) || 0) + 1);
  }
  if (playbooks.size > 0) {
    const pbStr = Array.from(playbooks.entries())
      .map(([p, n]) => `${p}=${n}`)
      .join(', ');
    lessons.push(`Playbook distribution today: ${pbStr}.`);
  }

  return lessons;
}

function buildBotEntry(cfg: AgentConfig, state: PaperState | null): any {
  if (!state) {
    return {
      bot: cfg.bot,
      instrument: cfg.instrument,
      status: 'state_missing',
      error: `State file not found at ${cfg.statePath}`,
      result: {
        bot: cfg.bot,
        trades: [],
        equity: [],
        metrics: {
          totalPnL: 0, winRate: 0, numTrades: 0, profitFactor: 0,
          maxDrawdown: 0, sharpe: 0, finalEquity: 0,
        },
      },
    };
  }

  const initialEquity = state.capital?.initial || 15000;
  const allPositions = state.positions || [];

  // Today's trades: those closed today OR opened today (still open)
  // Use the IST date that the paper-trader tracks (state.today_date)
  const ymd = state.today_date || new Date().toISOString().slice(0, 10);
  const todayClosed = allPositions.filter((p) => p.status === 'CLOSED' && closedOnDate(p, ymd));
  const todayOpened = allPositions.filter((p) => p.status === 'OPEN' && openedOnDate(p, ymd));
  const todayAll = [...todayClosed, ...todayOpened];

  // Build trades[] in backtest schema
  const trades = todayClosed.map((t) => ({
    entryTime: isoToUnix(t.timestamp),
    exitTime: isoToUnix(t.exit_time),
    entryPrice: t.entry_price || t.spot_at_entry || 0,
    exitPrice: t.exit_price || 0,
    position: (t.side || 'LONG').toLowerCase(),
    pnl: Math.round((t.pnl || 0) * 100) / 100,
    exitReason: t.exit_reason || 'unknown',
    regime: t.regime || null,
    playbook: t.playbook || null,
    strike: t.strike || null,
    signalReason: t.signal_reason || null,
    confidence: t.confidence || null,
  }));

  const metrics = computeMetrics(todayClosed, initialEquity);
  const equity = buildEquityCurve(todayClosed, initialEquity);
  const lessons = buildLessons(cfg, todayClosed, todayOpened.length, metrics);

  return {
    bot: cfg.bot,
    instrument: cfg.instrument,
    status: 'ok',
    agent: cfg.agent,
    underlying: cfg.underlying,
    marketStatus: state.market_status || 'unknown',
    openPositions: todayOpened.length,
    result: {
      bot: cfg.bot,
      instrument: cfg.instrument,
      initialEquity,
      currentEquity: Math.round((state.capital?.current || initialEquity) * 100) / 100,
      cumulativePnL: Math.round((state.capital?.pnl || 0) * 100) / 100,
      cumulativePnLPct: Math.round((state.capital?.pnl_percent || 0) * 10000) / 10000,
      totalTrades: state.total_trades || 0,
      wins: state.wins || 0,
      losses: state.losses || 0,
      cumulativeWinRate: state.win_rate || 0,
      trades,
      equity,
      metrics,
      lessons,
    },
  };
}

export async function POST() {
  try {
    // Use IST date for the runId (matches paper-trader's today_date)
    const now = new Date();
    const istMs = now.getTime() + 5.5 * 3600 * 1000;
    const istDate = new Date(istMs);
    const ymd =
      `${istDate.getUTCFullYear()}-` +
      `${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-` +
      `${String(istDate.getUTCDate()).padStart(2, '0')}`;
    const runId = `daily-${ymd.replace(/-/g, '')}`;

    const bots = AGENTS.map((cfg) => {
      const state = loadState(cfg.statePath);
      return buildBotEntry(cfg, state);
    });

    // Summary: best by P&L today, best by win rate today, total P&L today
    const botsWithTrades = bots.filter((b) => b.result?.metrics?.numTrades > 0);
    const bestByPnL = botsWithTrades.length === 0
      ? null
      : botsWithTrades.reduce((a, b) =>
          (b.result.metrics.totalPnL > (a?.result.metrics.totalPnL ?? -Infinity)) ? b : a,
        botsWithTrades[0]).bot;
    const bestByWinRate = botsWithTrades.length === 0
      ? null
      : botsWithTrades.reduce((a, b) =>
          (b.result.metrics.winRate > (a?.result.metrics.winRate ?? -Infinity)) ? b : a,
        botsWithTrades[0]).bot;
    const totalPnL = bots.reduce((acc, b) => acc + (b.result?.metrics?.totalPnL || 0), 0);

    const report = {
      runId,
      runAt: now.toISOString(),
      kind: 'paper-trader-daily',
      dataRange: { interval: '5min', range: '1d' },
      instruments: {
        'NIFTY-5min':    { source: 'paper:nifty',    bars: bots[0]?.result?.trades?.length || 0 },
        'BANKNIFTY-5min':{ source: 'paper:banknifty', bars: bots[1]?.result?.trades?.length || 0 },
        'BTCUSD-1min':   { source: 'paper:btcusd',    bars: bots[2]?.result?.trades?.length || 0 },
      },
      bots,
      summary: {
        bestByPnL,
        bestByWinRate,
        totalPnL: Math.round(totalPnL * 100) / 100,
        date: ymd,
        reportType: 'paper-trader-daily',
      },
    };

    // Write to data/backtest/{runId}.json AND data/backtest/latest.json
    const outDir = path.join(WORKSPACE_ROOT, 'unified-dashboard', 'data', 'backtest');
    if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

    const datedPath = path.join(outDir, `${runId}.json`);
    const latestPath = path.join(outDir, 'latest.json');
    writeFileSync(datedPath, JSON.stringify(report, null, 2), 'utf-8');
    writeFileSync(latestPath, JSON.stringify(report, null, 2), 'utf-8');

    return NextResponse.json({
      ok: true,
      runId,
      file: datedPath,
      latestFile: latestPath,
      bots: bots.map((b) => ({
        bot: b.bot,
        status: b.status,
        numTrades: b.result.metrics.numTrades,
        totalPnL: b.result.metrics.totalPnL,
      })),
      summary: report.summary,
    });
  } catch (err: any) {
    console.error('[daily-report] error:', err);
    return NextResponse.json(
      { error: 'daily-report failed', message: err?.message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return POST();
}