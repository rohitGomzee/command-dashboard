/**
 * /api/advisory/tauric
 *
 * Spawns the TradingAgents Python advisor (run.py) as a subprocess, caches
 * the result for 5 minutes in-memory, and falls back to a stale cache or
 * an `advisor_unavailable` decision on timeout/error.
 *
 * Contract (POST body):
 *   {
 *     "ticker":  "NVDA" | "BTCUSD",
 *     "refresh": false                    // true to bypass cache
 *   }
 *
 * Response (success):
 *   {
 *     "ok": true,
 *     "ticker": "NVDA",
 *     "decision": "Buy",
 *     "rating_5tier": "Buy",
 *     "direction": "BULLISH",
 *     "confidence": 0.80,
 *     "latencyMs": 62000,
 *     "model": "qwen2.5:7b",
 *     "analysts": ["market", "news"],
 *     "reports": { "market": "...", "news": "...", "bull": "...", ... },
 *     "audit_path": "C:\\...\\data\\advisory\\tauric\\NVDA-2026-06-25.json",
 *     "cached": false,
 *     "cacheAgeMs": 0,
 *     "stale": false
 *   }
 *
 * Response (failure):
 *   {
 *     "ok": true,                          // UI never sees ok:false
 *     "decision": "Hold",
 *     "rating_5tier": "Hold",
 *     "direction": "NEUTRAL",
 *     "confidence": 0.50,
 *     "reports": {},
 *     "error": "advisor_unavailable",      // human-readable
 *     "stale": true | false                // true if we served from stale cache
 *   }
 *
 * v1 scope: observability only. The verdict is shown on /trading but does
 * NOT feed into signal-gate or veto real positions. That's v2.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// ---------- Constants ----------

const VENV_PYTHON = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\tauric-advisor\\.venv\\Scripts\\python.exe';
const RUN_PY       = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\tauric-advisor\\run.py';
const AUDIT_DIR    = 'C:\\Users\\Rohit\\.openclaw\\workspace\\unified-dashboard\\data\\advisory\\tauric';
const OLLAMA_URL   = 'http://localhost:11434/v1';
const DEFAULT_LLM  = 'qwen2.5:7b';
const DEFAULT_ANALYSTS = ['market', 'news'];

const SUBPROCESS_TIMEOUT_MS = 5 * 60 * 1000;   // 5 min hard kill
const CACHE_TTL_MS = 5 * 60 * 1000;            // 5 min in-memory cache
const CACHE_STALE_TTL_MS = 60 * 60 * 1000;     // serve stale for up to 1h

// ---------- Asset type + Yahoo symbol mapping ----------
// Mirrors SYMBOL_OVERRIDES in run.py.  Kept in sync; if you add tickers here,
// update both. Explicit entries get a nice label + known asset type; any other
// Yahoo ticker passes through (run.py forwards unknown tickers unchanged) with
// an auto-detected asset type — this lets /api/advisory/assess deep-dive any
// equity on demand without a whitelist edit.
const ASSET_TYPE_MAP: Record<string, { assetType: 'stock' | 'crypto'; yahoo: string; label: string }> = {
  NVDA:   { assetType: 'stock',  yahoo: 'NVDA',    label: 'NVDA (NASDAQ)' },
  BTCUSD: { assetType: 'crypto', yahoo: 'BTC-USD', label: 'BTCUSD (Yahoo)' },
  ETHUSD: { assetType: 'crypto', yahoo: 'ETH-USD', label: 'ETHUSD (Yahoo)' },
};

/** Resolve a caller ticker to a config, accepting any Yahoo ticker. */
function resolveTicker(ticker: string): { assetType: 'stock' | 'crypto'; yahoo: string; label: string } | null {
  const t = ticker.toUpperCase();
  if (ASSET_TYPE_MAP[t]) return ASSET_TYPE_MAP[t];
  if (!t) return null;
  // Crypto heuristics
  if (t === 'BTC-USD' || t.endsWith('USD') && /BTC|ETH|SOL|XRP|DOGE/.test(t)) {
    return { assetType: 'crypto', yahoo: t, label: `${t} (Yahoo crypto)` };
  }
  // Anything else: treat as a stock. Indian tickers carry .NS/.BO; US is bare.
  return { assetType: 'stock', yahoo: t, label: `${t} (equity)` };
}

// ---------- In-memory cache ----------

interface CacheEntry {
  value: any;
  expiresAt: number;
  staleUntil: number;
}
const cache = new Map<string, CacheEntry>();

function cacheKey(ticker: string): string {
  // The advisory is per-ticker-per-IST-day. We use today's IST date so a
  // verdict from yesterday doesn't bleed into today (advisories are
  // date-stamped by definition - we don't want a stale recommendation to
  // look fresh).
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 3600 * 1000;
  const istDate = new Date(istMs);
  const ymd =
    `${istDate.getUTCFullYear()}-` +
    `${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(istDate.getUTCDate()).padStart(2, '0')}`;
  return `${ticker}:${ymd}`;
}

function getCached(key: string): { hit: boolean; stale: boolean; value: any; ageMs: number } {
  const e = cache.get(key);
  if (!e) return { hit: false, stale: false, value: null, ageMs: 0 };
  const now = Date.now();
  if (now < e.expiresAt) {
    return { hit: true, stale: false, value: e.value, ageMs: now - (e.expiresAt - CACHE_TTL_MS) };
  }
  if (now < e.staleUntil) {
    return { hit: true, stale: true, value: e.value, ageMs: now - (e.expiresAt - CACHE_TTL_MS) };
  }
  return { hit: false, stale: false, value: null, ageMs: 0 };
}

function setCached(key: string, value: any): void {
  const now = Date.now();
  cache.set(key, {
    value,
    expiresAt: now + CACHE_TTL_MS,
    staleUntil: now + CACHE_STALE_TTL_MS,
  });
}

// ---------- Subprocess invocation ----------

async function runAdvisor(
  ticker: string,
  tradeDate: string,
  assetType: 'stock' | 'crypto',
  analysts: string[],
  model: string,
): Promise<{ ok: boolean; data?: any; error?: string; timedOut?: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(
      VENV_PYTHON,
      [RUN_PY],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );

    let stdout = '';
    let stderr = '';
    let killed = false;

    const killTimer = setTimeout(() => {
      killed = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ ok: false, error: `subprocess timeout after ${SUBPROCESS_TIMEOUT_MS}ms`, timedOut: true });
    }, SUBPROCESS_TIMEOUT_MS);

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (err) => {
      clearTimeout(killTimer);
      if (!killed) resolve({ ok: false, error: `spawn error: ${err.message}` });
    });

    child.on('close', (code) => {
      clearTimeout(killTimer);
      if (killed) return; // already resolved by kill timer
      if (code !== 0) {
        // Log stderr server-side but don't expose to UI
        console.error(`[advisory/tauric] subprocess exit ${code} stderr: ${stderr.slice(0, 800)}`);
        resolve({ ok: false, error: `subprocess exited with code ${code}` });
        return;
      }
      // Try to parse stdout as one JSON line
      try {
        const data = JSON.parse(stdout.trim());
        if (data && typeof data === 'object' && 'ok' in data) {
          resolve({ ok: true, data });
        } else {
          resolve({ ok: false, error: 'malformed subprocess output (no `ok` field)' });
        }
      } catch (e: any) {
        console.error(`[advisory/tauric] JSON parse failed: ${e?.message}, raw: ${stdout.slice(0, 500)}`);
        resolve({ ok: false, error: `JSON parse error: ${e?.message}` });
      }
    });

    // Send the request as JSON to stdin and close it
    const payload = JSON.stringify({
      ticker,
      trade_date: tradeDate,
      asset_type: assetType,
      analysts,
      deep_think_llm: model,
      quick_think_llm: model,
      backend_url: OLLAMA_URL,
      audit_dir: AUDIT_DIR,
    });
    child.stdin.write(payload);
    child.stdin.end();
  });
}

// ---------- Unavailable fallback ----------

function unavailable(ticker: string, reason: string, stale?: any): any {
  const base = {
    ok: true,
    ticker,
    decision: 'Hold',
    rating_5tier: 'Hold',
    direction: 'NEUTRAL',
    confidence: 0.5,
    latencyMs: 0,
    model: DEFAULT_LLM,
    analysts: DEFAULT_ANALYSTS,
    reports: {},
    cached: false,
    cacheAgeMs: 0,
    stale: !!stale,
    error: reason,
  };
  if (stale && typeof stale === 'object') {
    return { ...base, ...stale, stale: true, error: reason, cached: true };
  }
  return base;
}

// ---------- Trade date (today IST) ----------

function todayIstDate(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 3600 * 1000;
  const istDate = new Date(istMs);
  return (
    `${istDate.getUTCFullYear()}-` +
    `${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(istDate.getUTCDate()).padStart(2, '0')}`
  );
}

// ---------- Route handler ----------

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const ticker = String(body?.ticker || '').trim().toUpperCase();
  const refresh = body?.refresh === true;
  const analysts = Array.isArray(body?.analysts) && body.analysts.length > 0
    ? body.analysts.filter((a: any) => ['market', 'social', 'news', 'fundamentals'].includes(a))
    : DEFAULT_ANALYSTS;
  const model = typeof body?.model === 'string' ? body.model : DEFAULT_LLM;

  if (!ticker) {
    return NextResponse.json(
      { error: `unsupported ticker: (empty)`, supported: Object.keys(ASSET_TYPE_MAP) },
      { status: 400 },
    );
  }

  const cfg = resolveTicker(ticker);
  if (!cfg) {
    return NextResponse.json(
      { error: `unsupported ticker: ${ticker}`, supported: Object.keys(ASSET_TYPE_MAP) },
      { status: 400 },
    );
  }
  const key = cacheKey(ticker);
  const tradeDate = todayIstDate();

  // Cache hit (non-refresh): serve fresh
  if (!refresh) {
    const c = getCached(key);
    if (c.hit && !c.stale) {
      return NextResponse.json({ ...c.value, cached: true, cacheAgeMs: c.ageMs, stale: false });
    }
  }

  // Spawn the advisor
  const startedAt = Date.now();
  const result = await runAdvisor(ticker, tradeDate, cfg.assetType, analysts, model);

  if (result.ok && result.data && result.data.ok) {
    // Success: cache + return
    const payload = {
      ...result.data,
      ticker,                          // override any ticker drift
      label: cfg.label,
      cached: false,
      cacheAgeMs: 0,
      stale: false,
      fetchedAt: new Date().toISOString(),
      elapsedMs: Date.now() - startedAt,
    };
    setCached(key, payload);
    return NextResponse.json(payload);
  }

  // Failure: try stale cache, otherwise unavailable
  const c = getCached(key);
  if (c.hit && c.stale) {
    return NextResponse.json({
      ...c.value,
      cached: true,
      cacheAgeMs: c.ageMs,
      stale: true,
      error: result.error || 'advisor_unavailable',
    });
  }

  // No cache - return unavailable decision so UI shows "Hold" + reason
  return NextResponse.json(unavailable(ticker, result.error || 'advisor_unavailable'));
}

// Allow GET for easy curl testing
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const ticker = url.searchParams.get('ticker') || '';
  const refresh = url.searchParams.get('refresh') === 'true';
  const req_body = new Request(req.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticker, refresh }),
  });
  return POST(req_body as unknown as NextRequest);
}