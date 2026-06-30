/**
 * /api/agency/leads
 *   GET  -> all leads (newest first)
 *   POST -> add a lead {name, company, source, channel, score, stage, serviceInterest, estimatedValue, notes, nextAction}
 */

import { NextResponse } from 'next/server';
import { readLeads, writeAll, genId, type Lead } from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const leads = readLeads().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return NextResponse.json({ leads });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.name || !body?.company) {
      return NextResponse.json({ error: 'name and company are required' }, { status: 400 });
    }
    const leads = readLeads();
    const lead: Lead = {
      id: genId('lead'),
      name: body.name,
      company: body.company,
      source: body.source || 'Manual',
      channel: body.channel || 'Phone',
      score: Number(body.score) || 50,
      stage: body.stage || 'new',
      serviceInterest: body.serviceInterest || '',
      estimatedValue: Number(body.estimatedValue) || 0,
      notes: body.notes || '',
      nextAction: body.nextAction || 'Qualify',
      createdAt: new Date().toISOString(),
    };
    leads.push(lead);
    writeAll('leads', leads);
    return NextResponse.json({ lead });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}