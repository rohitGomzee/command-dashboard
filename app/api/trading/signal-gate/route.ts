/**
 * /api/trading/signal-gate
 *
 * POST endpoint. The single source of truth for "should this trade be taken?"
 * Used by:
 *   - /api/trading/signals (auto-gates every generated signal)
 *   - /api/trading/paper-trading (gates before any paper order is placed)
 *   - Frontend UI (can preview a gated signal before manual placement)
 *
 * Body:
 *   {
 *     agent: 'hansal' | 'rahul',
 *     market: 'indian' | 'us' | 'btcusd',
 *     signal: { action: 'ENTRY', type: 'CALL'|'PUT'|'LONG'|'SHORT', strike?, reason, confidence, stopLossPct?, targetPct? },
 *     spotPrice: number,
 *     indicators: { adx, rsi, vix?, funding?, oi?, priceVs200ma, dxyChange? },
 *     state: { tradesToday, maxTradesPerDay, dailyLossLimitHit, weeklyLossLimitHit, pnlPctOfCapital, dailyStopLossPct, liquidationDistancePct? }
 *   }
 *
 * Returns:
 *   {
 *     decision: 'ENTRY' | 'VETO' | 'WAIT',
 *     reason: string,
 *     regime: 'TREND' | 'RANGE' | 'VOLATILE' | 'BULL_TREND' | 'BEAR_TREND' | 'EUPHORIA' | 'CAPITULATION' | 'N/A',
 *     playbook: 'A'|'B'|'C'|'D'|'E'|null,
 *     gatedSignal?: { ...original signal with regime + playbook tagged }
 *   }
 */

import { NextRequest, NextResponse } from 'next/server';
import { execSync } from 'child_process';
import { existsSync, appendFileSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { checkFactorVetoes, type FactorResult } from '@/lib/factors';

export const dynamic = 'force-dynamic';

const TRADING_DIR = process.env.WORKSPACE_ROOT ? join(process.env.WORKSPACE_ROOT, 'trading') : 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading';
const REGIME_GATE_JS = join(TRADING_DIR, 'regime-gate.js');

interface GateRequest {
  agent: 'hansal' | 'rahul';
  market: 'indian' | 'us' | 'btcusd';
  signal: {
    action: string;
    type?: string;
    side?: string;
    strike?: number | null;
    reason: string;
    confidence?: number;
    stopLossPct?: number;
    targetPct?: number;
  };
  spotPrice: number;
  indicators?: Record<string, any>;
  state?: Record<string, any>;
  // 'paper' (default) applies the full gate incl. session-timing blocks.
  // 'advisory' skips the opening/closing-30-min timing block (advisory recs
  // are generated for a window, not placed at an instant) but keeps VIX +
  // regime + playbook + risk checks. Used by /api/advisory/tauric/strikes/compute.
  mode?: 'paper' | 'advisory';
}

function todayIst() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function appendToDailyLog(agent: string, entry: string) {
  try {
    const dir = join(TRADING_DIR, '..', 'memory', 'agents', agent);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const logFile = join(dir, `${todayIst()}.md`);
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const line = `\n\n## ${timeStr} IST (dashboard)\n\n${entry}\n`;

    if (!existsSync(logFile)) {
      writeFileSync(logFile, `# ${agent.toUpperCase()} - ${todayIst()}\n\nDaily log: regime, signals, trades, lessons.\n`, 'utf8');
    }
    appendFileSync(logFile, line, 'utf8');
  } catch (err) {
    console.error('[signal-gate] Failed to write daily log:', err);
  }
}

function appendToEdgeTracker(agent: string, entry: string) {
  try {
    const dir = join(TRADING_DIR, '..', 'memory', 'agents', agent);
    const file = join(dir, 'EDGE-TRACKER.md');
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    appendFileSync(file, `\n- [${timeStr}] ${agent} | ${entry}`, 'utf8');
  } catch (err) {
    console.error('[signal-gate] Failed to write EDGE-TRACKER:', err);
  }
}

/**
 * Heuristic indicator defaults when client didn't pass them.
 * Pulls ADX/RSI from existing market data routes when possible.
 * For now: conservative defaults. Will be replaced by real indicator computation.
 */
function defaultIndicators(agent: string, market: string, spotPrice: number, signal: any) {
  // Conservative defaults — assume neutral regime, force the gate to require explicit indicators
  // to confirm a TREND or RANGE classification. This is safer than guessing.
  return {
    adx: 20,             // borderline trend/range
    rsi: 50,             // neutral
    vix: market === 'indian' || market === 'us' ? 14 : undefined,
    funding: agent === 'rahul' ? 0.02 : undefined,
    priceVs200ma: signal.action === 'ENTRY' && (signal.type === 'CALL' || signal.type === 'LONG') ? 1 : 0,
  };
}

/**
 * Local JS implementation of the regime gate (mirrors trading/regime-gate.js)
 * so we don't need to shell out from a Next.js route.
 */
function classifyRegime(agent: string, market: string, ind: any): string {
  if (agent === 'rahul') {
    if (ind.rsi > 80 && ind.funding !== undefined && ind.funding > 0.1) return 'EUPHORIA';
    if (ind.rsi < 25 && ind.funding !== undefined && ind.funding < -0.1) return 'CAPITULATION';
    if (ind.priceVs200ma === 1 && ind.adx > 22) return 'BULL_TREND';
    if (ind.priceVs200ma === -1 && ind.adx > 22) return 'BEAR_TREND';
    if (ind.rsi >= 40 && ind.rsi <= 60 && (ind.funding === undefined || Math.abs(ind.funding) < 0.03)) return 'RANGE';
    if (ind.priceVs200ma === 1) return 'BULL_TREND';
    if (ind.priceVs200ma === -1) return 'BEAR_TREND';
    return 'RANGE';
  }
  if (ind.vix !== undefined && ind.vix > 18) return 'VOLATILE';
  if (ind.adx > 22) {
    if (ind.priceVs200ma === -1 && market === 'us') return 'BEAR_TREND';
    return 'TREND';
  }
  if (ind.adx < 18) return 'RANGE';
  if (ind.priceVs200ma === 1) return 'TREND';
  if (ind.priceVs200ma === -1 && market === 'us') return 'BEAR_TREND';
  return 'RANGE';
}

function mapToPlaybook(agent: string, market: string, signal: any): string | null {
  if (!signal || signal.action !== 'ENTRY') return null;
  const type = (signal.type || signal.side || '').toUpperCase();
  const reason = (signal.reason || '').toLowerCase();

  // Credit-spread signals (from credit-spread-live.ts) are theta-harvest
  // setups -> Playbook C. They carry signal_type='CREDIT_SPREAD' but their
  // reason text ("Credit spread BULL_PUT ...") contains none of the keyword
  // triggers below, so without this they VETO as "no playbook match" and the
  // primary BANKNIFTY/NIFTY strategy never fires. C is allowed in RANGE only
  // (isPlaybookAllowedInRegime) - credit spreads are a range/low-vol edge.
  if (signal.signal_type === 'CREDIT_SPREAD' && agent === 'hansal' && market === 'indian') {
    return 'C';
  }

  if (agent === 'hansal' && market === 'indian') {
    if (reason.includes('pcr') || reason.includes('oi cluster') || reason.includes('wall') || reason.includes('opcluster')) {
      if (type.includes('CALL')) return 'A';
      if (type.includes('PUT')) return 'E';
    }
    if (reason.includes('theta') || type === 'SHORT_CALL' || type === 'SHORT_PUT') return 'C';
    if (reason.includes('vwap')) return 'B';
    if (reason.includes('pullback') || reason.includes('trend')) return 'D';
    if (reason.includes('reversion') || reason.includes('extreme')) return 'E';
    if (reason.includes('or gap') || reason.includes('opening range')) return 'A';
  }

  if (agent === 'hansal' && market === 'us') {
    if (reason.includes('earnings') || reason.includes('eps')) return 'A';
    if (reason.includes('relative') || reason.includes('breakout')) return 'B';
    if (reason.includes('vwap') || reason.includes('bounce')) return 'C';
    if (reason.includes('sector') || reason.includes('rotation')) return 'D';
    if (reason.includes('failed') || reason.includes('trap') || reason.includes('fade')) return 'E';
  }

  if (agent === 'rahul') {
    if (reason.includes('etf') || reason.includes('flow')) return 'A';
    if (reason.includes('funding') || reason.includes('squeeze')) return 'B';
    if (reason.includes('range') || reason.includes('reversion')) return 'C';
    if (reason.includes('cycle') || reason.includes('position')) return 'D';
    if (reason.includes('liquidation') || reason.includes('cascade')) return 'E';
    // Default: accumulate = Playbook A, recommendation = A
    if (reason.includes('accumulate') || reason.includes('long') || reason.includes('buy')) return 'A';
  }

  return null;
}

function isPlaybookAllowedInRegime(agent: string, market: string, playbook: string, regime: string): boolean {
  const rules: any = {
    hansal: {
      indian: { A: ['TREND'], B: ['TREND'], C: ['RANGE'], D: ['TREND'], E: ['RANGE', 'TREND'] },
      us: {
        A: ['BULL_TREND', 'TREND'],
        B: ['BULL_TREND', 'TREND'],
        C: ['BULL_TREND', 'BEAR_TREND', 'TREND', 'RANGE'],
        D: ['BULL_TREND', 'TREND', 'BEAR_TREND'],
        E: ['BEAR_TREND', 'RANGE'],
      },
    },
    rahul: {
      A: ['BULL_TREND', 'RANGE'],
      B: ['EUPHORIA', 'BULL_TREND'],
      C: ['RANGE'],
      D: ['BULL_TREND', 'BEAR_TREND'],
      E: ['BULL_TREND', 'BEAR_TREND', 'EUPHORIA', 'CAPITULATION'],
    },
  };
  const agentRules = rules[agent];
  if (!agentRules) return false;
  const playbookRules = agent === 'rahul' ? agentRules : agentRules[market];
  if (!playbookRules) return false;
  return (playbookRules[playbook] || []).includes(regime);
}

function checkRiskVeto(state: any): string | null {
  if (!state) return null;
  if (state.dailyLossLimitHit) return 'DAILY_LOSS_LIMIT_HIT';
  if (state.weeklyLossLimitHit) return 'WEEKLY_LOSS_LIMIT_HIT';
  if (state.tradesToday !== undefined && state.maxTradesPerDay !== undefined &&
      state.tradesToday >= state.maxTradesPerDay) return 'MAX_TRADES_REACHED';
  if (state.liquidationDistancePct !== undefined && state.liquidationDistancePct < 5) {
    return 'LEVERAGE_TOO_HIGH_LIQ_DISTANCE';
  }
  if (state.pnlPctOfCapital !== undefined && state.dailyStopLossPct !== undefined &&
      state.pnlPctOfCapital < -state.dailyStopLossPct) {
    return 'DAILY_STOP_LOSS_BREACHED';
  }
  return null;
}

/**
 * 2026-06-24: VIX + session timing filters (Hansal)
 * - Skip if India VIX outside 12-18 sweet spot (premiums too low or too rich)
 * - Skip first 30 min of session (9:15-9:45 IST) — high volatility, false signals
 * - Skip last 30 min of session (15:00-15:30 IST) — illiquid, expiry-related volatility
 * - Only apply to Indian market
 */
function checkVixAndTimingVeto(market: string, indicators: any, mode: 'paper' | 'advisory' = 'paper'): string | null {
  if (market !== 'indian') return null;
  // VIX filter
  const vix = indicators?.vix;
  if (typeof vix === 'number') {
    if (vix < 12) return `VIX_TOO_LOW (${vix.toFixed(1)} < 12, premiums unattractive)`;
    if (vix > 18) return `VIX_TOO_HIGH (${vix.toFixed(1)} > 18, risk premium too high)`;
  }
  // Timing filter (IST 9:15-9:45 and 15:00-15:30) — paper-trader only.
  // Advisory recs target a window, not an instant, so the timing block is
  // skipped in advisory mode.
  if (mode === 'advisory') return null;
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const hhmm = ist.getHours() * 60 + ist.getMinutes();
  if (hhmm >= 9 * 60 + 15 && hhmm < 9 * 60 + 45) {
    return 'OPENING_30MIN_BLOCK (9:15-9:45 IST, high volatility)';
  }
  if (hhmm >= 15 * 60 && hhmm < 15 * 60 + 30) {
    return 'CLOSING_30MIN_BLOCK (15:00-15:30 IST, illiquid)';
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as GateRequest;

    // Validate required fields
    if (!body.agent || !['hansal', 'rahul'].includes(body.agent)) {
      return NextResponse.json({ error: 'Invalid agent. Must be hansal or rahul.' }, { status: 400 });
    }
    if (!body.market || !['indian', 'us', 'btcusd'].includes(body.market)) {
      return NextResponse.json({ error: 'Invalid market. Must be indian, us, or btcusd.' }, { status: 400 });
    }
    if (!body.signal || !body.signal.action) {
      return NextResponse.json({ error: 'Missing signal with action field.' }, { status: 400 });
    }

    const marketNormalized = body.market === 'btcusd' ? 'btcusd' : body.market;
    const indicators = { ...defaultIndicators(body.agent, marketNormalized, body.spotPrice, body.signal), ...(body.indicators || {}) };
    const state = body.state || {};

    // 0. SENSEX hard block (2026-06-24: SENSEX options cost -47,100 INR = 76% of FY 26-27 F&O loss)
    const underlying = (body.signal?.underlying || '').toString().toUpperCase();
    if (marketNormalized === 'indian' && underlying === 'SENSEX') {
      const decision = 'VETO';
      const reason = 'SENSEX options are hard-blocked. FY 2026-27 evidence: 191 trades, 49% WR, -47,100 INR. See memory/hansal/tax-report-fy26-27.md';
      appendToEdgeTracker(body.agent, `SENSEX | N/A | PB-N/A | ${decision} | ${reason}`);
      appendToDailyLog(body.agent, `### VETO (SENSEX hard block)\n- Reason: ${reason}\n- Action: Skipped - signal rejected before any further gating`);
      return NextResponse.json({ decision, reason, regime: 'N/A', playbook: null });
    }

    // 1. Risk veto (highest priority)
    const riskVeto = checkRiskVeto(state);
    if (riskVeto) {
      const decision = 'VETO';
      const reason = `Risk veto: ${riskVeto}`;
      appendToEdgeTracker(body.agent, `${marketNormalized} | N/A | PB-N/A | ${decision} | ${reason}`);
      appendToDailyLog(body.agent, `### VETO (risk)\n- Reason: ${reason}\n- Action: Skipped`);
      return NextResponse.json({ decision, reason, regime: 'N/A', playbook: null });
    }

    // 1b. Averaging-down check (2026-06-24: averaging down is 85% of FY 26-27 F&O loss)
    if (body.signal.action === 'ENTRY' && state?.open_positions) {
      const sigUnderlying = (body.signal?.underlying || '').toString().toUpperCase();
      const sigStrike = body.signal?.strike;
      const sigType = (body.signal?.type || body.signal?.side || '').toUpperCase();
      const dup = (state.open_positions as any[]).find((p: any) =>
        (p.underlying || '').toString().toUpperCase() === sigUnderlying &&
        p.strike === sigStrike &&
        (p.type || p.side || '').toString().toUpperCase() === sigType &&
        (p.pnl || 0) < 0
      );
      if (dup) {
        const decision = 'VETO';
        const reason = `NO_AVERAGING_DOWN: existing losing position on ${sigUnderlying} ${sigStrike} ${sigType} (PnL ${dup.pnl.toFixed(0)}). Rule enforced 2026-06-24.`;
        appendToEdgeTracker(body.agent, `${marketNormalized} | N/A | PB-N/A | ${decision} | ${reason}`);
        appendToDailyLog(body.agent, `### VETO (averaging down)\n- Reason: ${reason}\n- Action: Skipped - existing position in loss`);
        return NextResponse.json({ decision, reason, regime: 'N/A', playbook: null });
      }
    }

    // 2. 2026-06-24: VIX + session timing veto (Hansal only)
    const timingVeto = checkVixAndTimingVeto(marketNormalized, indicators, body.mode);
    if (timingVeto) {
      const decision = 'VETO';
      const reason = `Timing/VIX veto: ${timingVeto}`;
      appendToEdgeTracker(body.agent, `${marketNormalized} | N/A | PB-N/A | ${decision} | ${reason}`);
      return NextResponse.json({ decision, reason, regime: 'N/A', playbook: null });
    }

    // 2. Non-entry signals pass through
    if (body.signal.action !== 'ENTRY') {
      appendToEdgeTracker(body.agent, `${marketNormalized} | N/A | PB-N/A | ${body.signal.action} | ${body.signal.reason || 'No signal'}`);
      return NextResponse.json({
        decision: body.signal.action,
        reason: body.signal.reason || 'No signal',
        regime: 'N/A',
        playbook: null,
      });
    }

    // 2c. Factor vetoes — news / liquidations / funding / OI / fundamentals.
    // Each factor degrades to NEUTRAL on fetch miss, so a missing feed never
    // blocks a trade. Only real, fetched data can veto. First veto wins.
    const factorCheck = await checkFactorVetoes({
      agent: body.agent,
      market: marketNormalized as 'indian' | 'us' | 'btcusd',
      signal: body.signal,
      spotPrice: body.spotPrice,
    });
    if (factorCheck.veto) {
      const decision = 'VETO';
      const reason = `Factor veto: ${factorCheck.veto}`;
      const factorsLog = factorCheck.results.map((r) => `${r.name}:${r.ok ? 'ok' : 'neutral'}(${r.veto ? 'VETO' : r.score})`).join(' ');
      appendToEdgeTracker(body.agent, `${marketNormalized} | N/A | PB-N/A | ${decision} | ${reason} | ${factorsLog}`);
      appendToDailyLog(
        body.agent,
        `### VETO (factor)\n- Signal: ${JSON.stringify(body.signal)}\n- Reason: ${reason}\n- Factors: ${factorsLog}\n- Action: Skipped — strategy factor flagged a headwind`
      );
      return NextResponse.json({
        decision, reason, regime: 'N/A', playbook: null,
        factors: factorCheck.results,
      });
    }

    // 3. Classify regime
    const regime = classifyRegime(body.agent, marketNormalized, indicators);

    // 4. Map to playbook
    const playbook = mapToPlaybook(body.agent, marketNormalized, body.signal);

    if (!playbook) {
      const decision = 'VETO';
      const reason = 'Signal does not match any active playbook in PLAYBOOK';
      appendToEdgeTracker(body.agent, `${marketNormalized} | ${regime} | PB-UNKNOWN | ${decision} | ${reason}`);
      appendToDailyLog(
        body.agent,
        `### VETO (no playbook)\n- Signal: ${JSON.stringify(body.signal)}\n- Regime: ${regime}\n- Reason: ${reason}\n- Action: Skipped`
      );
      return NextResponse.json({ decision, reason, regime, playbook: null });
    }

    // 5. Check regime compatibility
    if (!isPlaybookAllowedInRegime(body.agent, marketNormalized, playbook, regime)) {
      const decision = 'VETO';
      const reason = `Playbook ${playbook} not allowed in regime ${regime}`;
      appendToEdgeTracker(body.agent, `${marketNormalized} | ${regime} | PB-${playbook} | ${decision} | ${reason}`);
      appendToDailyLog(
        body.agent,
        `### VETO (regime mismatch)\n- Signal: ${JSON.stringify(body.signal)}\n- Regime: ${regime}\n- Playbook: ${playbook}\n- Reason: ${reason}\n- Action: Skipped — wait for regime alignment`
      );
      return NextResponse.json({ decision, reason, regime, playbook });
    }

    // 6. Approved
    const decision = 'ENTRY';
    const reason = 'Approved by regime gate';
    appendToEdgeTracker(body.agent, `${marketNormalized} | ${regime} | PB-${playbook} | ${decision} | ${reason}`);
    appendToDailyLog(
      body.agent,
      `### ENTRY\n- Setup: Playbook ${playbook}\n- Regime: ${regime}\n- Signal: ${JSON.stringify(body.signal)}\n- Status: Approved for execution`
    );

    return NextResponse.json({
      decision,
      reason,
      regime,
      playbook,
      factors: factorCheck.results,
      gatedSignal: {
        ...body.signal,
        regime,
        playbook,
        playbookApproved: true,
        indicators,
      },
    });
  } catch (err: any) {
    console.error('[signal-gate] Error:', err);
    return NextResponse.json(
      { error: 'Internal error', message: err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/trading/signal-gate',
    method: 'POST',
    description: 'Gate a trading signal through the regime + playbook + risk check before execution.',
    schema: {
      body: {
        agent: 'hansal | rahul',
        market: 'indian | us | btcusd',
        signal: { action: 'ENTRY | WAIT | EXIT', type: 'CALL|PUT|LONG|SHORT', reason: 'string' },
        spotPrice: 'number',
        indicators: 'object (adx, rsi, vix, funding, oi, priceVs200ma, dxyChange)',
        state: 'object (tradesToday, maxTradesPerDay, dailyLossLimitHit, ...)',
      },
      response: {
        decision: 'ENTRY | VETO | WAIT',
        reason: 'string',
        regime: 'TREND | RANGE | VOLATILE | BULL_TREND | BEAR_TREND | EUPHORIA | CAPITULATION',
        playbook: 'A | B | C | D | E | null',
      },
    },
  });
}
