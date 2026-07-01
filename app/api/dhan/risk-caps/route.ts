/**
 * /api/dhan/risk-caps  (P1d)
 *
 * GET   → current risk caps (with defaults applied)
 * PATCH → partial update { maxOrderValueInr?, maxOpenPositions?, ... }
 *
 * Caps are checked pre-flight by placeOrder(). Conservative defaults are
 * applied if the file is missing or a field is invalid.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readRiskCaps, writeRiskCaps } from '@/lib/dhan/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(readRiskCaps());
}

export async function PATCH(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  // Only forward numeric/array fields; ignore junk.
  const partial: Record<string, unknown> = {};
  for (const k of ['maxOrderValueInr', 'maxOpenPositions', 'maxOrdersPerDay', 'dailyLossLimitInr']) {
    if (body[k] != null && !isNaN(Number(body[k]))) partial[k] = Number(body[k]);
  }
  if (Array.isArray(body.allowedSegments) && body.allowedSegments.every((s: any) => typeof s === 'string')) {
    partial.allowedSegments = body.allowedSegments;
  }
  if (Object.keys(partial).length === 0) {
    return NextResponse.json({ error: 'no valid cap fields supplied' }, { status: 400 });
  }
  return NextResponse.json(writeRiskCaps(partial));
}