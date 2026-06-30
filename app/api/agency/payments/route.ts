/**
 * /api/agency/payments
 *   GET   -> all payments (oldest due first)
 *   POST  -> add a payment {clientId, clientName, serviceCode, agreedAmount, paidAmount, status, dueDate, method, invoiceNo}
 *   PATCH -> update a payment {id, status, paidAmount, paidDate, method}
 */

import { NextResponse } from 'next/server';
import { readPayments, writeAll, genId, type Payment } from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const payments = readPayments().sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  return NextResponse.json({ payments });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.clientId || !body?.clientName) {
      return NextResponse.json({ error: 'clientId and clientName are required' }, { status: 400 });
    }
    const payments = readPayments();
    const p: Payment = {
      id: genId('pay'),
      clientId: body.clientId,
      clientName: body.clientName,
      serviceCode: body.serviceCode || '',
      agreedAmount: Number(body.agreedAmount) || 0,
      paidAmount: Number(body.paidAmount) || 0,
      status: body.status || 'agreed',
      dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
      paidDate: body.paidDate,
      method: body.method,
      invoiceNo: body.invoiceNo || `INV-${new Date().getFullYear()}-${String(payments.length + 1).padStart(3, '0')}`,
    };
    payments.push(p);
    writeAll('payments', payments);
    return NextResponse.json({ payment: p });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    if (!body?.id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    const payments = readPayments();
    const idx = payments.findIndex((p) => p.id === body.id);
    if (idx < 0) return NextResponse.json({ error: 'payment not found' }, { status: 404 });
    payments[idx] = {
      ...payments[idx],
      ...(body.status ? { status: body.status } : {}),
      ...(body.paidAmount !== undefined ? { paidAmount: Number(body.paidAmount) } : {}),
      ...(body.paidDate !== undefined ? { paidDate: body.paidDate } : {}),
      ...(body.method ? { method: body.method } : {}),
    };
    writeAll('payments', payments);
    return NextResponse.json({ payment: payments[idx] });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}