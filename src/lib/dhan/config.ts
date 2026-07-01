/**
 * Dhan live-trading config: kill-switch + risk-caps + order audit log.
 *
 * PAPER-FIRST invariants:
 *   - Kill-switch defaults to ENGAGED (trading blocked) until Rohit explicitly
 *     disengages it. A missing file = engaged.
 *   - Risk-caps default conservative. A missing file = defaults.
 *   - The order audit log records every live attempt (placed OR blocked)
 *     with its outcome reason — never the token.
 *
 * All files live under data/dhan/ (token.json + orders.json are gitignored;
 * kill-switch.json + risk-caps.json are config and may be committed).
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, appendFileSync } from 'fs';
import { join } from 'path';

const DATA_DIR = join(process.cwd(), 'data', 'dhan');
const KILL_FILE = join(DATA_DIR, 'kill-switch.json');
const CAPS_FILE = join(DATA_DIR, 'risk-caps.json');
const ORDERS_FILE = join(DATA_DIR, 'orders.json');

export interface KillSwitch {
  engaged: boolean;       // true = trading BLOCKED
  reason: string | null;
  at: number;            // ms timestamp of last change
  by: string | null;      // who changed it (manual / system)
}

// Default: ENGAGED. Live trading is off until Rohit explicitly disengages.
const DEFAULT_KILL: KillSwitch = {
  engaged: true,
  reason: 'default — live trading not yet authorized',
  at: 0,
  by: null,
};

export interface RiskCaps {
  maxOrderValueInr: number;       // per-order notional cap
  maxOpenPositions: number;      // concurrent live positions
  maxOrdersPerDay: number;       // live orders in a calendar day (IST)
  dailyLossLimitInr: number;     // stop live trading after this realized loss
  allowedSegments: string[];    // e.g. ['NSE_FNO','IDX_I'] — block anything else
}

const DEFAULT_CAPS: RiskCaps = {
  maxOrderValueInr: 25000,
  maxOpenPositions: 3,
  maxOrdersPerDay: 5,
  dailyLossLimitInr: 5000,
  allowedSegments: ['NSE_FNO', 'IDX_I', 'NSE_EQ'],
};

function todayIst(): string {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
}

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!existsSync(file)) return fallback;
    const raw = readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return { ...fallback, ...parsed } as T;
    return fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file: string, obj: unknown): void {
  ensureDir();
  const tmp = file + '.tmp';
  writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  renameSync(tmp, file);
}

// ── Kill-switch ──────────────────────────────────────────────────────────────
export function readKillSwitch(): KillSwitch {
  return readJson<KillSwitch>(KILL_FILE, DEFAULT_KILL);
}

export function writeKillSwitch(engaged: boolean, reason: string | null, by: string | null): KillSwitch {
  const next: KillSwitch = { engaged, reason, at: Date.now(), by };
  writeJsonAtomic(KILL_FILE, next);
  return next;
}

// ── Risk-caps ───────────────────────────────────────────────────────────────
export function readRiskCaps(): RiskCaps {
  const c = readJson<RiskCaps>(CAPS_FILE, DEFAULT_CAPS);
  // defensive: ensure arrays + numbers
  return {
    maxOrderValueInr: Number(c.maxOrderValueInr) || DEFAULT_CAPS.maxOrderValueInr,
    maxOpenPositions: Number(c.maxOpenPositions) || DEFAULT_CAPS.maxOpenPositions,
    maxOrdersPerDay: Number(c.maxOrdersPerDay) || DEFAULT_CAPS.maxOrdersPerDay,
    dailyLossLimitInr: Number(c.dailyLossLimitInr) || DEFAULT_CAPS.dailyLossLimitInr,
    allowedSegments: Array.isArray(c.allowedSegments) && c.allowedSegments.length > 0
      ? c.allowedSegments
      : DEFAULT_CAPS.allowedSegments,
  };
}

export function writeRiskCaps(partial: Partial<RiskCaps>): RiskCaps {
  const next = { ...readRiskCaps(), ...partial } as RiskCaps;
  writeJsonAtomic(CAPS_FILE, next);
  return next;
}

// ── Order audit log ──────────────────────────────────────────────────────────
export interface OrderAuditEntry {
  at: number;
  istDate: string;
  outcome: 'PLACED' | 'BLOCKED' | 'REJECTED_BY_DHAN' | 'ERROR';
  reason?: string;
  agent?: string;
  underlying?: string;
  segment?: string;
  securityId?: number;
  transactionType?: string;
  quantity?: number;
  orderType?: string;
  productType?: string;
  price?: number;
  dhanOrderId?: string;
  clientId?: string;
}

export function appendOrderAudit(entry: OrderAuditEntry): void {
  ensureDir();
  const line = JSON.stringify(entry) + '\n';
  appendFileSync(ORDERS_FILE, line, 'utf8');
}

/** Count of live orders placed today (IST) — for the per-day cap. */
export function countOrdersToday(): number {
  try {
    if (!existsSync(ORDERS_FILE)) return 0;
    const raw = readFileSync(ORDERS_FILE, 'utf8');
    const today = todayIst();
    let n = 0;
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line) as OrderAuditEntry;
        if (e.istDate === today && e.outcome === 'PLACED') n++;
      } catch { /* skip malformed */ }
    }
    return n;
  } catch {
    return 0;
  }
}

/** Sum of realized P&L logged today (best-effort; real P&L comes from Dhan book). */
export function recentOrders(limit = 100): OrderAuditEntry[] {
  try {
    if (!existsSync(ORDERS_FILE)) return [];
    const raw = readFileSync(ORDERS_FILE, 'utf8');
    return raw.split('\n').filter((l) => l.trim()).slice(-limit).map((l) => {
      try { return JSON.parse(l) as OrderAuditEntry; } catch { return null as any; }
    }).filter(Boolean);
  } catch {
    return [];
  }
}

export { todayIst };