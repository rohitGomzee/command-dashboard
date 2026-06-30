/**
 * /api/agency/calls
 *   GET   -> all calls (upcoming first)
 *   POST  -> add a call {title, type, with:{name,company}, scheduledAt, status, linkedLeadId?, linkedClientId?}
 *   PATCH -> update a call {id, status, outcome}
 */

import { NextResponse } from 'next/server';
import { readCalls, writeAll, genId, type Call } from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const calls = readCalls().sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || ''));
  return NextResponse.json({ calls });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.title || !body?.with) {
      return NextResponse.json({ error: 'title and with are required' }, { status: 400 });
    }
    const calls = readCalls();
    const c: Call = {
      id: genId('call'),
      title: body.title,
      type: body.type || 'discovery',
      with: body.with,
      scheduledAt: body.scheduledAt || new Date().toISOString(),
      status: body.status || 'scheduled',
      outcome: body.outcome,
      linkedLeadId: body.linkedLeadId,
      linkedClientId: body.linkedClientId,
    };
    calls.push(c);
    writeAll('calls', calls);
    return NextResponse.json({ call: c });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    if (!body?.id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const calls = readCalls();
    const idx = calls.findIndex((c) => c.id === body.id);
    if (idx < 0) return NextResponse.json({ error: 'call not found' }, { status: 404 });
    calls[idx] = {
      ...calls[idx],
      ...(body.status ? { status: body.status } : {}),
      ...(body.outcome !== undefined ? { outcome: body.outcome } : {}),
    };
    writeAll('calls', calls);
    return NextResponse.json({ call: calls[idx] });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}