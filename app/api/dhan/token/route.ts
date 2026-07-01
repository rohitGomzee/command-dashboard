/**
 * /api/dhan/token  (P1d)
 *
 * GET  → token STATUS (metadata only: configured, clientId, source, expiry,
 *        needsRefresh). The token string is NEVER returned.
 * POST → refresh the token. Body { token, clientId? }. Writes to the overlay
 *        file (takes effect immediately, no restart). Returns status only —
 *        the posted token is never echoed back.
 * DELETE → clear the overlay file (fall back to env / none).
 *
 * SECURITY: never log, never echo the token. The POST body carries it once;
 * it is persisted to the gitignored overlay file and used only as an
 * Authorization header to Dhan.
 */

import { NextRequest, NextResponse } from 'next/server';
import { tokenStatus, storeToken, clearStoredToken } from '@/lib/dhan/token-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(tokenStatus());
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const token = String(body?.token || '').trim();
  if (!token) {
    return NextResponse.json({ error: 'token is required (and never echoed back)' }, { status: 400 });
  }
  // Basic shape check — Dhan JWTs are three base64url segments.
  if (token.split('.').length < 3) {
    return NextResponse.json({ error: 'token does not look like a Dhan JWT' }, { status: 400 });
  }
  try {
    const status = storeToken(token, body?.clientId ? String(body.clientId) : undefined);
    return NextResponse.json({ ok: true, ...status });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'store failed' }, { status: 500 });
  }
}

export async function DELETE() {
  clearStoredToken();
  return NextResponse.json({ ok: true, ...tokenStatus() });
}