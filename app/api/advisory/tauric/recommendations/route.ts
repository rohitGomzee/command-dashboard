/**
 * /api/advisory/tauric/recommendations
 *
 * Serves the daily stock-recommendation file produced by the Tauric
 * orchestrator (workspace/trading/tauric-advisor/orchestrator.py), which
 * screens NIFTY 50 + NASDAQ, deep-dives the top candidates through
 * TradingAgents on the cloud model, and writes 5-6 region/timeframe-balanced
 * picks to data/advisory/tauric/recommendations-latest.json.
 *
 * Unlike the sibling /api/advisory/tauric route (which spawns a 2-3 min
 * subprocess), this route just reads a pre-computed JSON file off disk —
 * instant, no timeout risk. The heavy work happens once daily in a
 * background scheduled task, not on the request path.
 *
 * Response (success, file present):
 *   {
 *     "ok": true,
 *     "runAt": "2026-06-26T05:12:00+05:30",
 *     "date": "2026-06-26",
 *     "model": "gemma4:31b-cloud",
 *     "universeScreened": 80,
 *     "candidatesDeepDived": 8,
 *     "picks": [ { symbol, name, region, rating, direction, confidence,
 *                  entry, stop_loss, target, timeframe, timeframe_bucket,
 *                  factors[], screen_score, last_price, analysts, model,
 *                  latencyMs, audit_path, reports }, ... ]
 *   }
 *
 * Response (file absent — orchestrator hasn't run yet today):
 *   { "ok": true, "picks": [], "empty": true, "error": "no_recommendations_yet" }
 *
 * v1 scope: observability only — does NOT feed signal-gate or veto positions.
 */

import { NextResponse } from 'next/server';
import { readFileSync, statSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DATA_DIR = 'C:\\Users\\Rohit\\.openclaw\\workspace\\unified-dashboard\\data\\advisory\\tauric';
const LATEST = path.join(DATA_DIR, 'recommendations-latest.json');

// Short in-memory mtime cache so the page's 60s poll doesn't re-read the
// same file bytes every hit. Re-reads only when the file mtime advances.
let cachedPayload: any = null;
let cachedMtime = 0;

export async function GET() {
  try {
    const mtime = statSync(LATEST).mtimeMs;
    if (cachedPayload && mtime === cachedMtime) {
      return NextResponse.json({ ...cachedPayload, ok: true, cached: true });
    }
    const raw = readFileSync(LATEST, 'utf-8');
    const payload = JSON.parse(raw);
    cachedPayload = payload;
    cachedMtime = mtime;
    return NextResponse.json({ ...payload, ok: true, cached: false });
  } catch (e: any) {
    if (e?.code === 'ENOENT') {
      return NextResponse.json({
        ok: true,
        picks: [],
        empty: true,
        error: 'no_recommendations_yet',
        message: 'The daily orchestrator has not produced a recommendations file yet. It runs after both markets close.',
      });
    }
    return NextResponse.json(
      { ok: false, picks: [], error: `read_failed: ${e?.message || String(e)}` },
      { status: 500 },
    );
  }
}