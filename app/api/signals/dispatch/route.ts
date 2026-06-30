import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';
import https from 'https';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';
export const maxDuration = 90;

const GATEWAY_HOST = '127.0.0.1';
const GATEWAY_PORT = 18789;

interface SignalEvent {
  source: 'mover' | 'watchlist' | 'global-index';
  symbol: string;
  name?: string;
  region: 'IN' | 'US';
  securityId?: number;        // Dhan NSE_EQ securityId for IN movers
  changePercent: number;
  price: number;
  previousClose?: number;
  observedAt: string;
}

interface DispatchRequest {
  events: SignalEvent[];
  threshold?: number;         // |changePercent| >= threshold considered actionable (default 3.0)
  dryRun?: boolean;
}

/**
 * POST /api/signals/dispatch
 *
 * Bridge: dashboard signals → Hansal agent via OpenClaw CLI.
 * - Filters events by |changePercent| threshold (default 3%)
 * - For each actionable event, sends a structured prompt to Hansal
 *   asking him to evaluate, gate, and (if valid) place a paper trade.
 * - Idempotent: same event within 60s window is dropped (cooldown).
 * - Returns: { dispatched: number, skipped: number, results: [...] }
 *
 * Why this exists:
 * The trading page surfaces movers + watchlist with clickable charts.
 * When something notable moves (big gainer/loser), this endpoint wakes
 * Hansal to evaluate — regime-aware, paper-trade-safe by default.
 */

const cooldown = new Map<string, number>(); // eventKey → expiresAt
const COOLDOWN_MS = 60_000;

function eventKey(e: SignalEvent): string {
  return `${e.region}:${e.symbol}:${e.changePercent > 0 ? 'up' : 'down'}`;
}

function psQuote(s: string): string {
  return `'${String(s).replace(/'/g, "''")}'`;
}

async function dispatchToHansal(event: SignalEvent): Promise<{ ok: boolean; text: string; durationMs: number }> {
  const start = Date.now();

  const direction = event.changePercent > 0 ? 'GAINER' : 'LOSER';
  const moveAbs = Math.abs(event.changePercent).toFixed(2);

  const prompt = `[SIGNAL ${direction}] ${event.symbol} (${event.name || '—'}) moved ${moveAbs}% today at ₹${event.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}.

ACTION REQUIRED:
1. Check current NIFTY regime (use /api/trading/signals for trend + range + vol)
2. Check PCR + IV if available
3. Decide if this is a tradable setup (mean-reversion, momentum-continuation, or no-trade)
4. If trade setup:
   a. POST /api/trading/signal-gate with ENTRY signal (returns regime + playbook)
   b. If gate approves, POST /api/trading/paper-trading with ENTRY signal + regime + playbook
5. Reply with: regime classification, decision (TRADE / SKIP), and why (one paragraph)

Do not actually place live trades. Paper only. Keep response under 200 words.`;

  const args = [
    'agent',
    '--agent', 'hansal',
    '--message', prompt,
    '--session-key', 'jarvis:signals',
    '--json',
  ];

  const psCmd = `openclaw ${args.map(psQuote).join(' ')}`;

  try {
    const result = await execFileAsync(
      'powershell',
      ['-NoProfile', '-Command', psCmd],
      { timeout: 60_000, maxBuffer: 5 * 1024 * 1024, windowsHide: true }
    );
    let text = '';
    try {
      const parsed = JSON.parse(result.stdout);
      text = parsed?.result?.payloads?.[0]?.text || parsed?.finalAssistantVisibleText || '';
    } catch {
      text = result.stdout.trim().slice(0, 500);
    }
    return { ok: true, text, durationMs: Date.now() - start };
  } catch (err: any) {
    return { ok: false, text: err.message || String(err), durationMs: Date.now() - start };
  }
}

export async function POST(req: NextRequest) {
  try {
    const body: DispatchRequest = await req.json();
    const events = body.events || [];
    const threshold = body.threshold ?? 3.0;
    const dryRun = body.dryRun ?? false;

    const now = Date.now();
    const actionable: SignalEvent[] = [];
    const skipped: { event: SignalEvent; reason: string }[] = [];

    for (const e of events) {
      if (!e.symbol) {
        skipped.push({ event: e, reason: 'no_symbol' });
        continue;
      }
      if (typeof e.changePercent !== 'number') {
        skipped.push({ event: e, reason: 'no_changePercent' });
        continue;
      }
      if (Math.abs(e.changePercent) < threshold) {
        skipped.push({ event: e, reason: `below_threshold_${threshold}%` });
        continue;
      }
      const key = eventKey(e);
      const expiresAt = cooldown.get(key) || 0;
      if (expiresAt > now) {
        skipped.push({ event: e, reason: 'cooldown' });
        continue;
      }
      cooldown.set(key, now + COOLDOWN_MS);
      actionable.push(e);
    }

    if (dryRun) {
      return NextResponse.json({
        dryRun: true,
        threshold,
        total: events.length,
        actionable: actionable.length,
        skipped: skipped.length,
        skipped_reasons: skipped,
        events: actionable,
      });
    }

    // Dispatch in parallel (cap at 3 concurrent to avoid hammering gateway)
    const results: any[] = [];
    const queue = [...actionable];
    const concurrency = 3;
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length > 0) {
        const e = queue.shift();
        if (!e) break;
        const r = await dispatchToHansal(e);
        results.push({
          event: e,
          ok: r.ok,
          hansal_response: r.text.slice(0, 300),
          duration_ms: r.durationMs,
        });
      }
    });
    await Promise.all(workers);

    return NextResponse.json({
      dryRun: false,
      threshold,
      total: events.length,
      dispatched: results.length,
      skipped: skipped.length,
      skipped_reasons: skipped,
      results,
      timestamp: new Date().toISOString(),
    });
  } catch (e: any) {
    console.error('[signals/dispatch] error:', e);
    return NextResponse.json({ error: e?.message || 'dispatch failed' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/signals/dispatch',
    description: 'Bridge dashboard movers/watchlist → Hansal agent for paper-trading evaluation',
    cooldown_active: Array.from(cooldown.entries())
      .filter(([_, exp]) => exp > Date.now())
      .map(([k, exp]) => ({ event: k, expiresInMs: exp - Date.now() })),
    example: {
      method: 'POST',
      body: {
        events: [
          {
            source: 'mover',
            symbol: 'RELIANCE',
            name: 'Reliance Industries',
            region: 'IN',
            securityId: 2885,
            changePercent: 4.2,
            price: 1280,
            observedAt: new Date().toISOString(),
          },
        ],
        threshold: 3.0,
        dryRun: false,
      },
    },
  });
}
