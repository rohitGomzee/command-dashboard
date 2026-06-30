/**
 * /api/advisory/tauric/strikes
 *
 * Serves the intraday index-strikes file produced by
 * workspace/scripts/index-strikes.mjs (the 3x/day pipeline: 09:00 / 11:30 /
 * 14:00 IST, Mon-Fri). That script runs index-brief.py (Tauric multi-agent
 * directional analytics on NIFTY + BANKNIFTY), hands the brief to the Hansal
 * agent (who vets it vs regime + playbooks + risk rules and returns concrete
 * credit-spread STRIKE recs for the remaining market window), then writes
 * data/advisory/tauric/index-strikes-latest.json and pushes to WhatsApp.
 *
 * This route just reads the pre-computed JSON off disk - instant, no
 * subprocess. The heavy work happens in the scheduled task, not on the
 * request path.
 *
 * Response (file present):
 *   {
 *     "ok": true, "date": "2026-06-26", "updated_at": "...",
 *     "model": "gemma4:31b-cloud", "whatsapp_to": "+918180941313",
 *     "slots": [ { slot, window, label, generated_at, ok, indices: {NIFTY,BANKNIFTY},
 *                 hansal_ok, hansal_text, whatsapp_sent, latency_ms }, ... ]
 *   }
 *
 * Response (file absent - pipeline hasn't fired yet today):
 *   { "ok": true, "slots": [], "empty": true, "error": "no_strikes_yet" }
 *
 * v1 scope: advisory only - paper recs, does NOT gate or place live trades.
 */

import { NextResponse } from 'next/server';
import { readFileSync, statSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DATA_DIR = 'C:\\Users\\Rohit\\.openclaw\\workspace\\unified-dashboard\\data\\advisory\\tauric';
const LATEST = path.join(DATA_DIR, 'index-strikes-latest.json');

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
        slots: [],
        empty: true,
        error: 'no_strikes_yet',
        message: 'The intraday index-strikes pipeline has not fired yet. It runs at 09:00 / 11:30 / 14:00 IST on trading days.',
      });
    }
    return NextResponse.json(
      { ok: false, slots: [], error: `read_failed: ${e?.message || String(e)}` },
      { status: 500 },
    );
  }
}