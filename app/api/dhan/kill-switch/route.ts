/**
 * /api/dhan/kill-switch  (P1d)
 *
 * GET   → { engaged, reason, at, by }
 * PATCH → { engaged: boolean, reason?: string, by?: string }
 *
 * Kill-switch defaults to ENGAGED (trading blocked). Disengaging is the
 * explicit act that lets live orders through (alongside LIVE_TRADING_ENABLED).
 * Engaging it again instantly re-blocks. This is the panic button.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readKillSwitch, writeKillSwitch } from '@/lib/dhan/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(readKillSwitch());
}

export async function PATCH(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  if (typeof body?.engaged !== 'boolean') {
    return NextResponse.json({ error: 'engaged (boolean) is required' }, { status: 400 });
  }
  const next = writeKillSwitch(
    body.engaged,
    body.reason != null ? String(body.reason) : null,
    body.by != null ? String(body.by) : 'dashboard',
  );
  return NextResponse.json(next);
}