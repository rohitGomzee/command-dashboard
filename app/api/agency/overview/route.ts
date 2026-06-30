/**
 * /api/agency/overview
 *
 * Aggregated KPIs + Sara's verdict for the Agency CRM page header.
 * Pulls from all five collections and computes pipeline / realized /
 * conversion / paid-agreed ratios so the page renders in one fetch.
 */

import { NextResponse } from 'next/server';
import {
  readLeads,
  readClients,
  readPayments,
  readCalls,
  readServices,
  type Lead,
  type Payment,
} from '@/lib/agency/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const leads = readLeads();
  const clients = readClients();
  const payments = readPayments();
  const calls = readCalls();
  const services = readServices();

  // ---- KPIs ----
  const probableLeads = leads.length;
  const clientsOnboarded = clients.filter((c) => c.status === 'onboarded' || c.status === 'active').length;
  const servicesTaken = clients.reduce((n, c) => n + (c.servicesTaken?.length || 0), 0);
  const paymentAgreed = payments.reduce((s: number, p: Payment) => s + (p.agreedAmount || 0), 0);
  const paymentPaid = payments.reduce((s: number, p: Payment) => s + (p.paidAmount || 0), 0);
  const pipelineValue = leads.reduce((s: number, l: Lead) => s + (l.estimatedValue || 0), 0);
  const realized = paymentPaid;

  // ---- Verdict (Sara CRO note) ----
  const onboardedFromLeads = clients.length;
  const conversionRatio = probableLeads > 0 ? onboardedFromLeads / probableLeads : 0;
  const paidAgreedPct = paymentAgreed > 0 ? (paymentPaid / paymentAgreed) * 100 : 0;
  const overdue = payments.filter((p) => p.status === 'overdue');
  const partial = payments.filter((p) => p.status === 'partial');

  // Bottleneck: the worst-converting stage in the lead funnel.
  const stageCounts: Record<string, number> = {};
  for (const l of leads) stageCounts[l.stage] = (stageCounts[l.stage] || 0) + 1;
  const bottleneckStage = Object.entries(stageCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  let bottleneck: string;
  let nextAction: string;
  if (overdue.length > 0) {
    bottleneck = `${overdue.length} overdue payment${overdue.length > 1 ? 's' : ''} (${overdue.map((p) => p.clientName).join(', ')})`;
    nextAction = 'Chase overdue invoices this week before any new outreach.';
  } else if (paidAgreedPct < 70) {
    bottleneck = `Collections lag — only ${paidAgreedPct.toFixed(0)}% of agreed revenue collected.`;
    nextAction = 'Send payment reminders on partial/invoiced rows; close the cash gap first.';
  } else if ((stageCounts['new'] || 0) > probableLeads * 0.4) {
    bottleneck = `${stageCounts['new'] || 0} leads stuck at "new" — not being qualified.`;
    nextAction = 'Nikhil to qualify the new bucket before Saturday calls.';
  } else {
    bottleneck = `Funnel thinning at "${bottleneckStage}" — top of pipeline needs more leads.`;
    nextAction = 'Run a fresh Google Places discovery sweep on Pune gyms + tutors.';
  }

  // ---- Breakdowns for the page ----
  const leadsByStage = stageCounts;
  const clientsByHealth = {
    green: clients.filter((c) => c.health === 'green').length,
    amber: clients.filter((c) => c.health === 'amber').length,
    red: clients.filter((c) => c.health === 'red').length,
  };
  const callsByStatus = {
    scheduled: calls.filter((c) => c.status === 'scheduled').length,
    done: calls.filter((c) => c.status === 'done').length,
    missed: calls.filter((c) => c.status === 'missed').length,
  };

  // Monthly target math (from the business model): 3×T1 + 3×T2 + 0.5×T3 ≈ ₹34,250
  const monthlyTarget = 34250;

  return NextResponse.json({
    kpis: {
      probableLeads,
      clientsOnboarded,
      servicesTaken,
      paymentAgreed,
      paymentPaid,
      pipelineValue,
      realized,
    },
    target: { monthlyTarget, realizedVsTargetPct: monthlyTarget > 0 ? (realized / monthlyTarget) * 100 : 0 },
    verdict: {
      conversionRatio,
      paidAgreedPct,
      bottleneck,
      nextAction,
      note: `Realized ₹${realized.toLocaleString('en-IN')} / target ₹${monthlyTarget.toLocaleString('en-IN')} this month. Sara CRO.`,
    },
    breakdowns: { leadsByStage, clientsByHealth, callsByStatus },
    services,
    counts: { leads: probableLeads, clients: clients.length, payments: payments.length, calls: calls.length },
  });
}