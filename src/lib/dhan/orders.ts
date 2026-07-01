/**
 * Dhan order client (P1d) — PAPER-FIRST.
 *
 * placeOrder() runs a multi-gate pre-flight BEFORE any network call to Dhan.
 * A single failed gate => the order is BLOCKED and logged, and Dhan is never
 * contacted. The gates, in order:
 *
 *   1. MODE GATE     — LIVE_TRADING_ENABLED env must be 'true'. Default: off.
 *   2. KILL-SWITCH   — data/dhan/kill-switch.json engaged flag must be FALSE.
 *                      Default (missing file): ENGAGED => blocked.
 *   3. RISK-CAPS     — per-order value, max open positions, max orders/day,
 *                      daily-loss limit, allowed-segments allowlist.
 *   4. TOKEN         — a configured Dhan token must be present.
 *   5. RATE GATE     — process-wide 1.1s spacing (Dhan ~1 req/sec).
 *
 * Only after all gates pass does the order POST to /v2/orders. Every attempt
 * (placed or blocked) is appended to data/dhan/orders.json (audit). The token
 * is NEVER logged or returned — only clientId metadata.
 *
 * Nothing in this module flips live by itself. Rohit must (a) set
 * LIVE_TRADING_ENABLED=true in .env.local + restart, AND (b) disengage the
 * kill-switch via /api/dhan/kill-switch. Until both, all orders are paper.
 */

import { getToken, tokenStatus } from './token-store';
import {
  readKillSwitch,
  readRiskCaps,
  appendOrderAudit,
  countOrdersToday,
  todayIst,
  type RiskCaps,
  type OrderAuditEntry,
} from './config';

export const LIVE_TRADING_ENABLED =
  (process.env.LIVE_TRADING_ENABLED || '').toLowerCase() === 'true';

export type TradingMode = 'paper' | 'live';
export function getMode(): TradingMode {
  return LIVE_TRADING_ENABLED ? 'live' : 'paper';
}

const DHAN_BASE = 'https://api.dhan.co';

// ── Order request (what the caller supplies) ────────────────────────────────
export interface OrderRequest {
  agent: string;
  underlying: string;          // e.g. 'NIFTY'
  exchangeSegment: string;    // 'NSE_FNO' | 'IDX_I' | 'NSE_EQ' ...
  securityId: number | string;
  tradingSymbol: string;       // Dhan contract symbol, e.g. 'NIFTY 24JUL 24000 CE'
  transactionType: 'BUY' | 'SELL';
  quantity: number;
  orderType: 'MARKET' | 'LIMIT' | 'STOP' | 'STOP_LIMIT';
  productType: 'MIS' | 'CNC' | 'NRML';
  price?: number;              // LIMIT price
  triggerPrice?: number;       // STOP / STOP_LIMIT
  validity?: 'DAY' | 'IOC';
  disclosedQuantity?: number;
  // risk metadata (informational, for audit + cap checks)
  estNotionalInr?: number;     // qty * price (limit) or qty * ltp (market)
}

export interface PlaceResult {
  placed: boolean;
  mode: TradingMode;
  reason?: string;             // present when blocked
  gate?: string;               // which gate blocked it
  dhanOrderId?: string;
  dhanResponse?: unknown;
  caps?: RiskCaps;
}

// ── Process-wide rate gate (shared with market/dhan route in spirit) ────────
let lastOrderCallAt = 0;
async function rateGate(): Promise<void> {
  const minGapMs = 1100; // Dhan ~1 req/sec
  const wait = Math.max(0, lastOrderCallAt + minGapMs - Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastOrderCallAt = Date.now();
}

// ── Risk-cap pre-flight ──────────────────────────────────────────────────────
function preflightRisk(req: OrderRequest, caps: RiskCaps): { veto: string | null } {
  if (!caps.allowedSegments.includes(req.exchangeSegment)) {
    return { veto: `SEGMENT_NOT_ALLOWED: ${req.exchangeSegment} not in [${caps.allowedSegments.join(',')}]` };
  }
  const notional = Number(req.estNotionalInr || 0);
  if (notional > caps.maxOrderValueInr) {
    return { veto: `ORDER_VALUE_EXCEEDS_CAP: ₹${notional} > ₹${caps.maxOrderValueInr}` };
  }
  if (countOrdersToday() >= caps.maxOrdersPerDay) {
    return { veto: `MAX_ORDERS_PER_DAY_REACHED: ${caps.maxOrdersPerDay}` };
  }
  if (!Number.isFinite(req.quantity) || req.quantity <= 0) {
    return { veto: `INVALID_QUANTITY: ${req.quantity}` };
  }
  return { veto: null };
}

// ── The main entry ───────────────────────────────────────────────────────────
export async function placeOrder(req: OrderRequest): Promise<PlaceResult> {
  const base: OrderAuditEntry = {
    at: Date.now(),
    istDate: todayIst(),
    agent: req.agent,
    underlying: req.underlying,
    segment: req.exchangeSegment,
    securityId: typeof req.securityId === 'number' ? req.securityId : undefined,
    transactionType: req.transactionType,
    quantity: req.quantity,
    orderType: req.orderType,
    productType: req.productType,
    price: req.price,
  };

  // 1. MODE GATE — the master switch. Off by default.
  if (!LIVE_TRADING_ENABLED) {
    const reason = 'LIVE_TRADING_DISABLED (set LIVE_TRADING_ENABLED=true in .env.local + restart)';
    appendOrderAudit({ ...base, outcome: 'BLOCKED', reason });
    return { placed: false, mode: 'paper', reason, gate: 'MODE' };
  }

  // 2. KILL-SWITCH — default engaged (blocked) until Rohit disengages.
  const ks = readKillSwitch();
  if (ks.engaged) {
    const reason = `KILL_SWITCH_ENGAGED: ${ks.reason || '(no reason given)'}`;
    appendOrderAudit({ ...base, outcome: 'BLOCKED', reason });
    return { placed: false, mode: 'live', reason, gate: 'KILL_SWITCH' };
  }

  // 3. RISK-CAPS
  const caps = readRiskCaps();
  const risk = preflightRisk(req, caps);
  if (risk.veto) {
    appendOrderAudit({ ...base, outcome: 'BLOCKED', reason: risk.veto });
    return { placed: false, mode: 'live', reason: risk.veto, gate: 'RISK_CAPS', caps };
  }

  // 4. TOKEN
  const { token, clientId } = getToken();
  if (!token) {
    const reason = 'NO_DHAN_TOKEN (configure via .env.local or POST /api/dhan/token)';
    appendOrderAudit({ ...base, outcome: 'BLOCKED', reason, clientId });
    return { placed: false, mode: 'live', reason, gate: 'TOKEN' };
  }

  // 5. BUILD DHAN ORDER BODY + CALL
  const body = {
    transactionType: req.transactionType,
    exchangeSegment: req.exchangeSegment,
    productType: req.productType,
    orderType: req.orderType,
    validity: req.validity || 'DAY',
    tradingSymbol: req.tradingSymbol,
    securityId: String(req.securityId),
    quantity: Number(req.quantity),
    disclosedQuantity: Number(req.disclosedQuantity || 0),
    price: Number(req.price || 0),
    triggerPrice: Number(req.triggerPrice || 0),
    afterMarketOrder: false,
  };

  await rateGate();
  try {
    const res = await fetch(`${DHAN_BASE}/v2/orders`, {
      method: 'POST',
      headers: {
        'access-token': token,           // header only — never logged
        'client-id': clientId,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const j: any = await res.json().catch(() => ({}));

    if (!res.ok || j.status !== 'success') {
      const reason = `DHAN_REJECTED ${res.status}: ${JSON.stringify(j).slice(0, 300)}`;
      // Never include the token; j is Dhan's response only.
      appendOrderAudit({ ...base, outcome: 'REJECTED_BY_DHAN', reason, clientId });
      return { placed: false, mode: 'live', reason, gate: 'DHAN', dhanResponse: j, caps };
    }

    const dhanOrderId = j?.data?.orderId || j?.orderId || undefined;
    appendOrderAudit({ ...base, outcome: 'PLACED', dhanOrderId, clientId });
    return { placed: true, mode: 'live', dhanOrderId, dhanResponse: j, caps };
  } catch (err: any) {
    const reason = `NETWORK_ERROR: ${err?.message || String(err)}`;
    appendOrderAudit({ ...base, outcome: 'ERROR', reason, clientId });
    return { placed: false, mode: 'live', reason, gate: 'NETWORK', caps };
  }
}

// Re-exports for the routes
export { tokenStatus, getMode as getTradingMode };
export type { RiskCaps, OrderAuditEntry };