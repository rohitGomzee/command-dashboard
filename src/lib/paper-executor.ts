/**
 * Paper Trading Executor
 *
 * Single source of truth for paper-trade lifecycle:
 *   1. Receive gated signal (from /api/trading/signal-gate)
 *   2. Check if we're already in a position (don't double-stack)
 *   3. Check dedup window (don't re-fire same signal within N min)
 *   4. Place paper trade
 *   5. Track position in state.json
 *   6. On next tick: check SL/TP against current price, exit if hit
 *   7. Log closed trade to EDGE-TRACKER + daily log
 *
 * Called by:
 *   - /api/trading/execute (cron every 5 min during market hours)
 *   - Manual POST with a gated signal
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, renameSync } from 'fs';
import { join } from 'path';

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || 'C:\\Users\\Rohit\\.openclaw\\workspace';
const TRADING_DIR = join(WORKSPACE_ROOT, 'trading');
const MEMORY_DIR = join(WORKSPACE_ROOT, 'memory', 'agents');

const VALID_AGENTS = ['nifty', 'banknifty', 'btcusd'] as const;
type Agent = typeof VALID_AGENTS[number];

// Dedup window: don't re-execute same direction signal for same instrument within N minutes
const DEDUP_WINDOW_MIN = 15;

// Position management constants
const OPTION_LOT_SIZES: Record<string, number> = {
  nifty: 75,        // NIFTY options lot
  banknifty: 30,    // BANKNIFTY options lot (updated 2024)
  btcusd: 1,        // BTC perpetual qty (set by config)
};

const BROKERAGE_PER_ORDER = 20; // Rs

// Rohit's hard rules (2026-06-20, updated 2026-06-24 00:28)
const MAX_TRADES_PER_SESSION = 3;
const MAX_LOSSES_PER_SESSION = 2;
const HARD_CLOSE_IST_HOUR = 15; // 3:15 PM IST -> close everything
const HARD_CLOSE_IST_MIN = 15;
const NO_NEW_ENTRY_AFTER_IST_HOUR = 15; // 3:00 PM IST -> no new entries
const NO_NEW_ENTRY_AFTER_IST_MIN = 0;
const TARGET_PROFIT_PCT = 0.50; // min 50% profit on every trade
const MAX_POSITION_AGE_HOURS = 6; // force close overnight positions

// ===== 2026-06-24: Hard rules pushed by Rohit =====
// Position sizing
const MAX_LOTS = 3;                    // max 3 lots per trade
const MAX_CAPITAL_PER_TRADE = 12000;   // max ₹12K deployed per trade (80% of ₹15K)
const MIN_PROFIT_TARGET_PCT = 0.50;    // min 50% of amount invested
const TRAILING_TARGET_THRESHOLD = 0.70; // when profit > 70%, target trails up

// Safety: daily loss circuit breaker
const DAILY_LOSS_CAP_RUPEES = 2000;    // stop trading at -₹2,000 daily
const DAILY_LOSS_RESET_IST_HOUR = 15;  // reset at 3:30 PM IST
const DAILY_LOSS_RESET_IST_MIN = 30;

// SENSEX hard block (76% of FY 2026-27 loss, 0% WR on 196 trades)
const BLOCKED_UNDERLIERS = ['SENSEX', 'BSE', 'SENSEX50', 'BSX'];

// Anti-averaging-down: max entries per contract per session
const MAX_ENTRIES_PER_CONTRACT = 2;    // 3rd entry = blocked

// Auto-exit before expiry: close if expiry within 1 day
const AUTO_EXIT_DAYS_BEFORE_EXPIRY = 1;

function getIstHourMin(): { hour: number; min: number } {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return { hour: ist.getHours(), min: ist.getMinutes() };
}

function isPastHardClose(): boolean {
  const { hour, min } = getIstHourMin();
  if (hour > HARD_CLOSE_IST_HOUR) return true;
  if (hour === HARD_CLOSE_IST_HOUR && min >= HARD_CLOSE_IST_MIN) return true;
  return false;
}

function isPastEntryCutoff(): boolean {
  const { hour, min } = getIstHourMin();
  if (hour > NO_NEW_ENTRY_AFTER_IST_HOUR) return true;
  if (hour === NO_NEW_ENTRY_AFTER_IST_HOUR && min >= NO_NEW_ENTRY_AFTER_IST_MIN) return true;
  return false;
}

function countTodayLosses(state: State): number {
  return (state.today_trades || []).filter((t: any) => t.pnl < 0).length;
}

// ===== 2026-06-24: New helper functions for safety blocks =====
function isBlockedUnderlier(underlying: string): boolean {
  if (!underlying) return false;
  const up = underlying.toUpperCase().trim();
  return BLOCKED_UNDERLIERS.some(b => up === b || up.includes(b));
}

/**
 * Compute contract key for averaging-down detection.
 * Same contract = same underlying + same strike + same expiry + same type.
 */
function contractKey(agent: Agent, signal: any): string {
  const ul = (signal.underlying || signal.symbol || agent).toUpperCase();
  const strike = signal.strike || 'SPOT';
  const expiry = signal.expiry || signal.expiryDate || 'WEEKLY';
  const type = (signal.type || signal.side || 'CALL').toUpperCase();
  return `${ul}|${strike}|${expiry}|${type}`;
}

/**
 * Count how many times today's trades have entered the same contract.
 * Returns: open count + closed count for the day.
 */
function countContractEntries(state: State, key: string): number {
  const all = [
    ...(state.positions || []),
    ...(state.today_trades || []),
  ];
  return all.filter(t => t.contract_key === key).length;
}

/**
 * Compute dynamic trailing profit target.
 * If unrealized profit > 70% of invested, trail up: new target = current profit %.
 */
function computeTrailingTarget(entryPrice: number, currentPrice: number, side: string): { stopLoss: number; takeProfit: number; trailing: boolean } {
  let profitPct: number;
  if (side === 'CALL' || side === 'LONG') {
    profitPct = (currentPrice - entryPrice) / entryPrice;
  } else {
    profitPct = (entryPrice - currentPrice) / entryPrice;
  }
  // Base target: 50% profit. If we hit 70%, trail up to current profit level.
  let targetPct = MIN_PROFIT_TARGET_PCT;
  let trailing = false;
  if (profitPct >= TRAILING_TARGET_THRESHOLD) {
    targetPct = profitPct; // trail up
    trailing = true;
  }
  let takeProfit: number, stopLoss: number;
  if (side === 'CALL' || side === 'LONG') {
    takeProfit = entryPrice * (1 + targetPct);
    stopLoss = entryPrice * (1 - 0.30); // 30% hard stop loss
  } else {
    takeProfit = entryPrice * (1 - targetPct);
    stopLoss = entryPrice * (1 + 0.30);
  }
  return { stopLoss, takeProfit, trailing };
}

/**
 * Compute max lots allowed given premium and capital limit.
 * lots = min(MAX_LOTS, floor(MAX_CAPITAL_PER_TRADE / (premium * lot_size)))
 */
function computeMaxLots(premium: number, lotSize: number): number {
  if (premium <= 0 || lotSize <= 0) return 1;
  const lotsAffordable = Math.floor(MAX_CAPITAL_PER_TRADE / (premium * lotSize));
  return Math.max(1, Math.min(MAX_LOTS, lotsAffordable));
}

/**
 * Check if daily loss cap has been hit.
 */
function isDailyLossCapHit(state: State): boolean {
  return state.capital.pnl <= -DAILY_LOSS_CAP_RUPEES;
}

interface Position {
  id: string;
  timestamp: string;
  agent: Agent;
  instrument: string;
  side: 'CALL' | 'PUT' | 'LONG' | 'SHORT';
  strike?: number;
  entry_price: number;       // premium paid (for options) or spot at entry
  spot_at_entry: number;     // spot at entry
  stop_loss: number;         // premium SL (options) or spot SL
  take_profit: number;       // premium TP (options) or spot TP
  stop_loss_pct: number;     // for reporting
  take_profit_pct: number;
  quantity: number;          // lot * lot_size
  lot_count: number;
  regime: string;
  playbook: string;
  status: 'OPEN' | 'CLOSED';
  pnl: number;
  contract_key?: string;    // 2026-06-24: anti-averaging-down key
  trailing_target?: boolean; // 2026-06-24: was target trailed up?
  exit_price?: number;
  exit_time?: string;
  exit_reason?: string;
  signal_reason: string;
  confidence: number;
}

interface State {
  status: string;
  started_at: string;
  capital: { initial: number; current: number; pnl: number; pnl_percent: number };
  positions: Position[];
  today_trades: Position[];
  today_date: string;
  total_trades: number;
  wins: number;
  losses: number;
  win_rate: number;
  last_signal_time: string | null;
  last_execution_time: string | null;
  market_status: string;
  dedup_log: Record<string, string>; // signal fingerprint -> ISO timestamp
}

function readState(agent: Agent): State {
  const dir = join(TRADING_DIR, `${agent}-paper-trader`);
  const path = join(dir, 'state.json');
  if (existsSync(path)) {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf-8'));
      // Shape sanity — a partial/garbage write must not be trusted as a State.
      if (!parsed || typeof parsed !== 'object' || !parsed.capital) {
        throw new Error('state missing required `capital` field');
      }
      return parsed as State;
    } catch (err) {
      // Corrupt state: quarantine it so the trader keeps running instead of
      // throwing on every subsequent cycle (which would block all trades until
      // a manual fix). We reset to defaultState — capital is unfortunate
      // collateral, but a running trader beats a dead one.
      console.error(`[executor] ${agent} state.json corrupt — quarantining:`, err);
      try {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const backup = join(dir, `state.json.corrupt-${ts}`);
        renameSync(path, backup);
        appendFileSync(join(dir, 'corrupt-state.log'),
          `[${new Date().toISOString()}] quarantined -> ${backup} | err=${(err as Error).message}\n`, 'utf-8');
      } catch (qErr) {
        console.error(`[executor] ${agent} quarantine failed:`, qErr);
      }
      return defaultState(agent);
    }
  }
  return defaultState(agent);
}

function writeState(agent: Agent, state: State) {
  const dir = join(TRADING_DIR, `${agent}-paper-trader`);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const final = join(dir, 'state.json');
  const tmp = join(dir, 'state.json.tmp');
  // Atomic write: serialize to .tmp then rename. A crash mid-write leaves
  // state.json intact (rename is atomic on the same filesystem) instead of a
  // truncated/partial JSON that would corrupt the next readState.
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
  renameSync(tmp, final);
}

function readConfig(agent: Agent): any {
  const path = join(TRADING_DIR, `${agent}-paper-trader`, 'config.json');
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf-8'));
  return null;
}

function defaultState(agent: Agent): State {
  return {
    status: 'starting',
    started_at: new Date().toISOString(),
    capital: { initial: 15000, current: 15000, pnl: 0, pnl_percent: 0 },
    positions: [],
    today_trades: [],
    today_date: new Date().toISOString().slice(0, 10),
    total_trades: 0,
    wins: 0,
    losses: 0,
    win_rate: 0,
    last_signal_time: null,
    last_execution_time: null,
    market_status: 'open',
    dedup_log: {},
  };
}

function todayIst() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
}

function nowIstIso() {
  return new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
}

/**
 * Fingerprint a signal for dedup purposes.
 * Two signals are "the same" if they have the same agent+side+strike+reason within 15 min.
 */
function signalFingerprint(agent: Agent, signal: any): string {
  return `${agent}|${signal.type || signal.side}|${signal.strike || 'spot'}|${(signal.reason || '').slice(0, 40)}`;
}

function isDedupHit(agent: Agent, fingerprint: string, now: number): boolean {
  const state = readState(agent);
  const last = state.dedup_log?.[fingerprint];
  if (!last) return false;
  const lastMs = new Date(last).getTime();
  return (now - lastMs) < DEDUP_WINDOW_MIN * 60 * 1000;
}

function logDedup(agent: Agent, fingerprint: string) {
  const state = readState(agent);
  if (!state.dedup_log) state.dedup_log = {};
  state.dedup_log[fingerprint] = new Date().toISOString();
  // Cap dedup log at 50 entries
  const keys = Object.keys(state.dedup_log);
  if (keys.length > 50) {
    for (const k of keys.slice(0, keys.length - 50)) delete state.dedup_log[k];
  }
  writeState(agent, state);
}

/**
 * Log to Hansal/Rahul edge-tracker and daily log.
 * Use the agent name from config (hansal/rahul) not the instrument (nifty/banknifty/btcusd).
 */
function logTradeEvent(agentName: 'hansal' | 'rahul', event: string) {
  try {
    const dir = join(MEMORY_DIR, agentName);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const edgeFile = join(dir, 'EDGE-TRACKER.md');
    appendFileSync(edgeFile, `\n- [${timeStr}] ${event}`, 'utf8');
    const dailyFile = join(dir, `${todayIst()}.md`);
    if (!existsSync(dailyFile)) {
      writeFileSync(dailyFile, `# ${agentName.toUpperCase()} - ${todayIst()}\n\nDaily log.\n`, 'utf8');
    }
    appendFileSync(dailyFile, `\n\n## ${timeStr} IST\n\n${event}\n`, 'utf8');
  } catch (err) {
    console.error('[executor] logTradeEvent failed:', err);
  }
}

/**
 * Place a paper trade from a gated signal.
 * Returns: { placed: true, trade } | { placed: false, reason }
 */
export function placePaperTrade(opts: {
  agent: Agent;
  signal: any;          // original raw signal
  gated: any;           // { decision, regime, playbook, gatedSignal, ... }
  spotPrice: number;
}): { placed: boolean; reason?: string; trade?: Position } {
  const { agent, signal, gated, spotPrice } = opts;
  const state = readState(agent);
  const config = readConfig(agent);

  // Daily reset
  const today = todayIst();
  if (state.today_date !== today) {
    state.today_date = today;
    state.today_trades = [];
    state.wins = 0;
    state.losses = 0;
  }

  // HARD RULE: no new entries after 3:00 PM IST
  if (isPastEntryCutoff()) {
    return { placed: false, reason: `No new entries after ${NO_NEW_ENTRY_AFTER_IST_HOUR}:${String(NO_NEW_ENTRY_AFTER_IST_MIN).padStart(2, '0')} IST` };
  }

  // HARD RULE: max 2 losses per session -> stop
  if (countTodayLosses(state) >= MAX_LOSSES_PER_SESSION) {
    return { placed: false, reason: `${MAX_LOSSES_PER_SESSION} losses hit today, stopping` };
  }

  // Position limit check
  const maxPositions = config?.risk_management?.max_positions || 1;
  const openCount = (state.positions || []).filter(p => p.status === 'OPEN').length;
  if (openCount >= maxPositions) {
    return { placed: false, reason: `Position limit reached (${openCount}/${maxPositions} open)` };
  }

  // Daily trade limit
  const todayCount = (state.today_trades || []).filter(t => t.status === 'OPEN' || t.status === 'CLOSED').length;
  if (todayCount >= MAX_TRADES_PER_SESSION) {
    return { placed: false, reason: `Max ${MAX_TRADES_PER_SESSION} trades per session reached (${todayCount}/${MAX_TRADES_PER_SESSION})` };
  }

  // Dedup check
  const fp = signalFingerprint(agent, signal);
  if (isDedupHit(agent, fp, Date.now())) {
    return { placed: false, reason: `Duplicate signal within ${DEDUP_WINDOW_MIN}min window` };
  }

  // Daily loss check
  if (state.capital.pnl_percent <= -(config?.risk_management?.daily_stoploss || 0.05) * 100) {
    return { placed: false, reason: 'Daily stop-loss hit, no new trades' };
  }

  // ===== 2026-06-24: NEW SAFETY BLOCKS =====
  // Block 1: SENSEX hard denylist (76% of FY 2026-27 loss)
  const underlying = signal.underlying || signal.symbol || (config?.instrument || agent);
  if (isBlockedUnderlier(underlying)) {
    return { placed: false, reason: `SENSEX/BSE blocked by Rohit's hard rule (2026-06-24). Underlying=${underlying}` };
  }
  // Also block if signal name contains SENSEX (e.g. "SENSEX 18 JUN 77600 CALL")
  if (isBlockedUnderlier(signal.signal_reason || '') || isBlockedUnderlier(signal.reason || '')) {
    return { placed: false, reason: `SENSEX/BSE signal name blocked by Rohit's hard rule` };
  }

  // Block 2: Anti-averaging-down — 3rd entry on same contract blocked
  const cKey = contractKey(agent, signal);
  const existingEntries = countContractEntries(state, cKey);
  if (existingEntries >= MAX_ENTRIES_PER_CONTRACT) {
    return { placed: false, reason: `Anti-averaging-down: ${existingEntries} entries already on ${cKey} today, max ${MAX_ENTRIES_PER_CONTRACT}. Close existing position first.` };
  }

  // Block 3: Daily loss cap -₹2,000 (circuit breaker)
  if (isDailyLossCapHit(state)) {
    return { placed: false, reason: `Daily loss cap hit (₹${DAILY_LOSS_CAP_RUPEES}). P&L today: ₹${state.capital.pnl.toFixed(0)}. Resets at 3:30 PM IST.` };
  }

  // Build position
  const side = (signal.type || signal.side || 'CALL').toUpperCase();
  const isOption = agent !== 'btcusd';
  const lotSize = OPTION_LOT_SIZES[agent] || 1;

  let entryPrice: number, stopLoss: number, takeProfit: number;
  const slPct = signal.stopLossPct || config?.strategy?.indicators?.stoploss || 0.30;
  const tpPct = signal.targetPct || config?.strategy?.indicators?.target || MIN_PROFIT_TARGET_PCT;

  if (isOption) {
    // For options: estimate entry premium as 0.5% of spot (rough ATM proxy)
    // Real implementation would fetch live option chain; for paper we use a heuristic
    const estPremium = spotPrice * 0.005; // ~0.5% of spot for ATM
    entryPrice = estPremium;
    if (side === 'CALL' || side === 'LONG') {
      stopLoss = entryPrice * (1 - slPct);
      takeProfit = entryPrice * (1 + tpPct);
    } else {
      stopLoss = entryPrice * (1 + slPct);
      takeProfit = entryPrice * (1 - tpPct);
    }
  } else {
    // Crypto perp: entry = spot, SL/TP around spot
    entryPrice = spotPrice;
    if (side === 'LONG' || side === 'CALL') {
      stopLoss = entryPrice * (1 - slPct);
      takeProfit = entryPrice * (1 + tpPct);
    } else {
      stopLoss = entryPrice * (1 + slPct);
      takeProfit = entryPrice * (1 - tpPct);
    }
  }

  // 2026-06-24: Compute lots based on capital limit (max 3 lots, max ₹12K deployed)
  const lotCount = computeMaxLots(entryPrice, lotSize);
  const quantity = lotSize * lotCount;

  const position: Position = {
    id: `${agent}-${Date.now()}`,
    timestamp: new Date().toISOString(),
    agent,
    instrument: config?.instrument || agent.toUpperCase(),
    side: side as any,
    strike: signal.strike,
    entry_price: entryPrice,
    spot_at_entry: spotPrice,
    stop_loss: stopLoss,
    take_profit: takeProfit,
    stop_loss_pct: slPct,
    take_profit_pct: tpPct,
    quantity,
    lot_count: lotCount,
    regime: gated.regime,
    playbook: gated.playbook,
    status: 'OPEN',
    pnl: 0,
    signal_reason: signal.reason || 'unknown',
    confidence: signal.confidence || 0,
    contract_key: cKey,  // 2026-06-24: anti-averaging-down key
    trailing_target: false,  // 2026-06-24: trailing target flag
  };

  if (!state.positions) state.positions = [];
  if (!state.today_trades) state.today_trades = [];
  state.positions.push(position);
  state.today_trades.push(position);
  state.total_trades = (state.total_trades || 0) + 1;
  state.last_signal_time = position.timestamp;
  state.last_execution_time = position.timestamp;
  state.status = 'active';

  // Dedup: record fingerprint
  if (!state.dedup_log) state.dedup_log = {};
  state.dedup_log[fp] = position.timestamp;
  // Cap
  const keys = Object.keys(state.dedup_log);
  if (keys.length > 50) {
    for (const k of keys.slice(0, keys.length - 50)) delete state.dedup_log[k];
  }

  writeState(agent, state);

  // Log to memory
  const agentName = config?.agent || (agent === 'btcusd' ? 'rahul' : 'hansal');
  logTradeEvent(agentName as any,
    `${agent} | ${gated.regime} | PB-${gated.playbook} | ENTRY | ${position.side} @ spot ${spotPrice.toFixed(2)} | est premium Rs ${entryPrice.toFixed(2)} | SL ${stopLoss.toFixed(2)} / TP ${takeProfit.toFixed(2)} | qty ${quantity} | ${signal.reason || ''}`
  );

  return { placed: true, trade: position };
}

/**
 * Check open positions against current price, close if SL/TP hit.
 * Returns: { closed: number, pnl: number }
 */
export function tickPositions(agent: Agent, currentSpot: number, currentOptionPremium?: number): { closed: number; pnl: number; details: any[] } {
  const state = readState(agent);
  const config = readConfig(agent);
  const isOption = agent !== 'btcusd';
  const details: any[] = [];
  let totalPnl = 0;
  let closedCount = 0;

  for (const pos of (state.positions || [])) {
    if (pos.status !== 'OPEN') continue;

    // For options, use provided current premium. For crypto, use spot.
    const currentPrice = isOption ? (currentOptionPremium ?? pos.entry_price) : currentSpot;

    let exitPrice: number | null = null;
    let exitReason: string | null = null;

    // 2026-06-24: Trailing profit target — if unrealized > 70%, target trails up
    if (pos.entry_price && pos.entry_price > 0) {
      const trailed = computeTrailingTarget(pos.entry_price, currentPrice, pos.side);
      if (trailed.trailing && !pos.trailing_target) {
        pos.trailing_target = true;
        pos.take_profit = trailed.takeProfit;
        // Note: log this elsewhere
      }
    }

    if (pos.side === 'CALL' || pos.side === 'LONG') {
      if (currentPrice <= pos.stop_loss) { exitPrice = pos.stop_loss; exitReason = 'stop_loss'; }
      else if (currentPrice >= pos.take_profit) { exitPrice = pos.take_profit; exitReason = pos.trailing_target ? 'trailing_take_profit' : 'take_profit'; }
    } else {
      if (currentPrice >= pos.stop_loss) { exitPrice = pos.stop_loss; exitReason = 'stop_loss'; }
      else if (currentPrice <= pos.take_profit) { exitPrice = pos.take_profit; exitReason = pos.trailing_target ? 'trailing_take_profit' : 'take_profit'; }
    }

    // 2026-06-24: Auto-exit before expiry (if expiry date known)
    if (!exitPrice && (pos as any).expiry_date) {
      const expiryDate = new Date((pos as any).expiry_date);
      const daysToExpiry = (expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
      if (daysToExpiry <= AUTO_EXIT_DAYS_BEFORE_EXPIRY) {
        exitPrice = currentPrice;
        exitReason = 'pre_expiry_auto_exit';
      }
    }

    // Time-based exit: close at end of day if still open
    const ageMs = Date.now() - new Date(pos.timestamp).getTime();
    const ageHours = ageMs / (1000 * 60 * 60);
    if (!exitPrice && ageHours > MAX_POSITION_AGE_HOURS) {
      exitPrice = currentPrice;
      exitReason = 'time_exit';
    }
    // Legacy positions (missing SL/TP fields): close at current price if > 24h old
    if (!exitPrice && (pos.stop_loss === undefined || pos.take_profit === undefined) && ageHours > 24) {
      exitPrice = pos.entry_price ?? currentPrice; // breakeven if no entry price
      exitReason = 'legacy_close';
    }
    // Legacy positions with no entry_price: close at current price with pnl=0
    if (!exitPrice && (pos.entry_price === undefined || pos.stop_loss === undefined)) {
      // No fields to evaluate - mark as legacy close at current price
      exitPrice = currentPrice;
      exitReason = 'legacy_close_no_fields';
    }

    if (exitPrice !== null && exitReason) {
      const priceDiff = (pos.entry_price !== undefined)
        ? (pos.side === 'CALL' || pos.side === 'LONG' ? exitPrice - pos.entry_price : pos.entry_price - exitPrice)
        : 0; // legacy position with no entry_price -> pnl = 0
      const grossPnl = priceDiff * (pos.quantity || 1);
      const cost = BROKERAGE_PER_ORDER * 2; // entry + exit
      const pnl = grossPnl - cost;

      pos.exit_price = exitPrice;
      pos.exit_time = new Date().toISOString();
      pos.exit_reason = exitReason;
      pos.pnl = pnl;
      pos.status = 'CLOSED';

      state.capital.pnl += pnl;
      state.capital.current += pnl;
      state.capital.pnl_percent = (state.capital.pnl / state.capital.initial) * 100;

      if (pnl > 0) state.wins = (state.wins || 0) + 1;
      else if (pnl < 0) state.losses = (state.losses || 0) + 1;
      const closed = (state.wins || 0) + (state.losses || 0);
      state.win_rate = closed > 0 ? (state.wins / closed) * 100 : 0;

      // Update today_trades entry
      const todayEntry = (state.today_trades || []).find((t: any) => t.id === pos.id);
      if (todayEntry) {
        todayEntry.exit_price = exitPrice;
        todayEntry.exit_time = pos.exit_time;
        todayEntry.exit_reason = exitReason;
        todayEntry.pnl = pnl;
        todayEntry.status = 'CLOSED';
      }

      totalPnl += pnl;
      closedCount++;
      details.push({
        id: pos.id,
        side: pos.side,
        entry: pos.entry_price,
        exit: exitPrice,
        pnl,
        reason: exitReason,
        regime: pos.regime,
        playbook: pos.playbook,
      });

      // Log closed trade to memory
      const agentName = config?.agent || (agent === 'btcusd' ? 'rahul' : 'hansal');
      const entryStr = pos.entry_price !== undefined ? pos.entry_price.toFixed(2) : 'N/A';
      logTradeEvent(agentName as any,
        `${agent} | ${pos.regime} | PB-${pos.playbook} | EXIT (${exitReason}) | ${pos.side || '?'} | entry ${entryStr} -> exit ${exitPrice.toFixed(2)} | P&L: ${pnl >= 0 ? '+' : ''}Rs ${pnl.toFixed(0)} | qty ${pos.quantity || 1}`
      );
    } else {
      // Mark-to-market P&L
      const priceDiff = pos.side === 'CALL' || pos.side === 'LONG' ? currentPrice - pos.entry_price : pos.entry_price - currentPrice;
      pos.pnl = (priceDiff * pos.quantity) - BROKERAGE_PER_ORDER;
    }
  }

  state.positions = state.positions || [];
  writeState(agent, state);
  return { closed: closedCount, pnl: totalPnl, details };
}

export function getExecutorState(agent: Agent) {
  return readState(agent);
}