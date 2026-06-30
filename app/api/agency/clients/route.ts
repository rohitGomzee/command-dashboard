/**
 * /api/agency/clients
 *   GET  -> all clients
 *   POST -> add a client {name, company, contactEmail, status, servicesTaken, totalContractValue, accountOwner, health}
 */

import { NextResponse } from 'next/server';
import { readClients, writeAll, genId, type Client } from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const clients = readClients().sort((a, b) => (b.onboardedAt || '').localeCompare(a.onboardedAt || ''));
  return NextResponse.json({ clients });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.name || !body?.company) {
      return NextResponse.json({ error: 'name and company are required' }, { status: 400 });
    }
    const clients = readClients();
    const client: Client = {
      id: genId('client'),
      name: body.name,
      company: body.company,
      contactEmail: body.contactEmail || '',
      onboardedAt: body.onboardedAt || new Date().toISOString().slice(0, 10),
      status: body.status || 'prospect',
      servicesTaken: Array.isArray(body.servicesTaken) ? body.servicesTaken : [],
      totalContractValue: Number(body.totalContractValue) || 0,
      accountOwner: body.accountOwner || 'Ananya',
      health: body.health || 'green',
    };
    clients.push(client);
    writeAll('clients', clients);
    return NextResponse.json({ client });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}