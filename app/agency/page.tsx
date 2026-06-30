"use client";

/**
 * Agency CRM (/agency)
 *
 * Main hub for the SMB-agency business. Agents (Ananya onboarding, Vivek
 * delivery, Sara CRO, Nikhil qualify, Maya enrich, Elena outreach) feed
 * this page via /api/agency/*. Rohit reads pipeline, clients, payments,
 * and the Saturday call board from here — no other source of truth.
 *
 * Data: data/agency/{leads,clients,services,payments,calls}.json
 */

import { useEffect, useState, useCallback } from "react";
import { Briefcase, Users, Handshake, Wallet, IndianRupee, Phone, AlertTriangle, ArrowRight, TrendingUp, RefreshCw } from "lucide-react";
import { HomeButton } from "@/components/home-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { KPI } from "@/components/ui/KPI";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useModal } from "@/components/modal-provider";
import { cn } from "@/lib/utils";

// ---- Types (mirror src/lib/agency/store.ts; the page is a client component) ----
interface Lead {
  id: string; name: string; company: string; source: string; channel: string;
  score: number; stage: string; serviceInterest: string; estimatedValue: number;
  notes: string; nextAction: string; createdAt: string;
}
interface Client {
  id: string; name: string; company: string; contactEmail: string; onboardedAt: string;
  status: string; servicesTaken: string[]; totalContractValue: number; accountOwner: string; health: string;
}
interface Payment {
  id: string; clientId: string; clientName: string; serviceCode: string;
  agreedAmount: number; paidAmount: number; status: string; dueDate: string;
  paidDate?: string; method?: string; invoiceNo: string;
}
interface Call {
  id: string; title: string; type: string; with: { name: string; company: string };
  scheduledAt: string; status: string; outcome?: string;
  linkedLeadId?: string; linkedClientId?: string;
}
interface Overview {
  kpis: { probableLeads: number; clientsOnboarded: number; servicesTaken: number; paymentAgreed: number; paymentPaid: number; pipelineValue: number; realized: number };
  target: { monthlyTarget: number; realizedVsTargetPct: number };
  verdict: { conversionRatio: number; paidAgreedPct: number; bottleneck: string; nextAction: string; note: string };
  breakdowns: { leadsByStage: Record<string, number>; clientsByHealth: Record<string, number>; callsByStatus: Record<string, number> };
  services: { code: string; name: string; defaultPrice: number }[];
}

const inr = (n: number) => `₹${(n || 0).toLocaleString("en-IN")}`;

// Map agency-domain states onto the StatusBadge palette (online/offline/warning/configured/pending).
const stageStatus = (stage: string) =>
  stage === "warm" ? "online" : stage === "contacted" ? "configured" : stage === "qualified" ? "warning" : "pending";
const healthStatus = (h: string) => (h === "green" ? "online" : h === "amber" ? "warning" : "offline");
const payStatus = (s: string) =>
  s === "paid" ? "online" : s === "overdue" ? "offline" : s === "partial" ? "warning" : s === "invoiced" ? "configured" : "pending";
const callStatus = (s: string) => (s === "done" ? "online" : s === "missed" ? "offline" : "configured");

export default function AgencyPage() {
  const modal = useModal();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, ld, cl, pm, ca] = await Promise.all([
        fetch("/api/agency/overview").then((r) => r.json()),
        fetch("/api/agency/leads").then((r) => r.json()),
        fetch("/api/agency/clients").then((r) => r.json()),
        fetch("/api/agency/payments").then((r) => r.json()),
        fetch("/api/agency/calls").then((r) => r.json()),
      ]);
      setOverview(ov);
      setLeads(ld.leads || []);
      setClients(cl.clients || []);
      setPayments(pm.payments || []);
      setCalls(ca.calls || []);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const serviceMap = Object.fromEntries((overview?.services || []).map((s) => [s.code, s.name]));

  return (
    <div className="min-h-screen bg-background text-foreground p-6 space-y-6">
      <main id="main-content" aria-label="Agency CRM">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <HomeButton />
            <div>
              <h1 className="text-3xl font-bold flex items-center gap-2">
                <Briefcase className="h-7 w-7 text-[#00E5FF]" />
                Agency CRM
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Pune SMB agency — agents manage leads, clients, payments &amp; weekend calls
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {overview && (
              <Badge variant="outline" className="font-mono">
                Pipeline {inr(overview.kpis.pipelineValue)} · Realized {inr(overview.kpis.realized)}
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              {loading ? "Loading…" : "Refresh"}
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Failed to load agency data: {error}
          </div>
        )}

        {/* KPI row */}
        {overview && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <KPI label="Probable Leads" value={overview.kpis.probableLeads} icon={<Users className="h-4 w-4" />} />
            <KPI label="Clients Onboarded" value={overview.kpis.clientsOnboarded} icon={<Handshake className="h-4 w-4" />} />
            <KPI label="Services Taken" value={overview.kpis.servicesTaken} icon={<TrendingUp className="h-4 w-4" />} />
            <KPI label="Payment Agreed" value={inr(overview.kpis.paymentAgreed)} icon={<Wallet className="h-4 w-4" />} />
            <KPI label="Payment Paid" value={inr(overview.kpis.paymentPaid)} icon={<IndianRupee className="h-4 w-4" />} />
          </div>
        )}

        {/* Sara CRO verdict */}
        {overview && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Sara&apos;s Verdict — CRO note
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Conversion ratio</p>
                  <p className="mt-1 text-xl font-semibold">{(overview.verdict.conversionRatio * 100).toFixed(0)}%</p>
                  <p className="text-[10px] text-muted-foreground">clients / probable leads</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Paid / Agreed</p>
                  <p className="mt-1 text-xl font-semibold">{overview.verdict.paidAgreedPct.toFixed(0)}%</p>
                  <p className="text-[10px] text-muted-foreground">collections health</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Realized vs target</p>
                  <p className="mt-1 text-xl font-semibold">{overview.target.realizedVsTargetPct.toFixed(0)}%</p>
                  <Progress className="mt-2" value={Math.min(100, overview.target.realizedVsTargetPct)} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">Bottleneck</p>
                  <p className="mt-1 text-xs text-foreground">{overview.verdict.bottleneck}</p>
                </div>
                <div className="rounded-lg border border-primary/30 bg-primary/10 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-primary">Next action</p>
                  <p className="mt-1 text-xs text-foreground">{overview.verdict.nextAction}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{overview.verdict.note}</p>
            </CardContent>
          </Card>
        )}

        {/* Tabs */}
        <Tabs defaultValue="leads">
          <TabsList className="bg-muted">
            <TabsTrigger value="leads">Leads ({leads.length})</TabsTrigger>
            <TabsTrigger value="clients">Clients ({clients.length})</TabsTrigger>
            <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
            <TabsTrigger value="calls">Weekend Calls ({calls.length})</TabsTrigger>
          </TabsList>

          {/* LEADS */}
          <TabsContent value="leads" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Probable Leads — Pune SMB</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Company</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Score</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead className="text-right">Est. Value</TableHead>
                      <TableHead>Next Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leads.map((l) => (
                      <TableRow
                        key={l.id}
                        className="cursor-pointer"
                        onClick={() => modal.show({ kind: "lead", data: l })}
                      >
                        <TableCell className="font-medium">{l.name}</TableCell>
                        <TableCell>{l.company}</TableCell>
                        <TableCell className="text-muted-foreground">{l.source}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 w-28">
                            <Progress value={l.score} className="flex-1" />
                            <span className="font-mono text-[10px] text-muted-foreground">{l.score}</span>
                          </div>
                        </TableCell>
                        <TableCell><StatusBadge status={stageStatus(l.stage) as any} label={l.stage} size="sm" /></TableCell>
                        <TableCell className="text-right font-mono">{inr(l.estimatedValue)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[220px] truncate">{l.nextAction}</TableCell>
                      </TableRow>
                    ))}
                    {leads.length === 0 && (
                      <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No leads yet.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* CLIENTS */}
          <TabsContent value="clients" className="mt-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {clients.map((c) => (
                <Card
                  key={c.id}
                  className="cursor-pointer transition-colors hover:border-primary/40"
                  onClick={() => modal.show({ kind: "client", data: c })}
                >
                  <CardContent className="pt-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <Avatar size="sm"><AvatarFallback>{c.name.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                        <div>
                          <p className="text-sm font-medium">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.company}</p>
                        </div>
                      </div>
                      <StatusBadge status={healthStatus(c.health) as any} label={c.health} size="sm" />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.servicesTaken.map((s) => (
                        <span key={s} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-foreground">
                          {serviceMap[s] || s}
                        </span>
                      ))}
                      {c.servicesTaken.length === 0 && (
                        <span className="text-[10px] text-muted-foreground">no services</span>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
                        <span>Contract value</span>
                        <span className="font-mono">{inr(c.totalContractValue)}</span>
                      </div>
                      <Progress value={Math.min(100, (c.totalContractValue / 20000) * 100)} />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>Owner: {c.accountOwner}</span>
                      <span>{c.status}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
              {clients.length === 0 && (
                <Card><CardContent className="py-8 text-center text-muted-foreground text-sm">No clients yet.</CardContent></Card>
              )}
            </div>
          </TabsContent>

          {/* PAYMENTS */}
          <TabsContent value="payments" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Payments &amp; Collections</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>Service</TableHead>
                      <TableHead>Invoice</TableHead>
                      <TableHead className="text-right">Agreed</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => {
                      const balance = p.agreedAmount - p.paidAmount;
                      return (
                        <TableRow
                          key={p.id}
                          className="cursor-pointer"
                          onClick={() => modal.show({ kind: "payment", data: p })}
                        >
                          <TableCell className="font-medium">{p.clientName}</TableCell>
                          <TableCell className="text-muted-foreground">{serviceMap[p.serviceCode] || p.serviceCode}</TableCell>
                          <TableCell className="font-mono text-[10px] text-muted-foreground">{p.invoiceNo}</TableCell>
                          <TableCell className="text-right font-mono">{inr(p.agreedAmount)}</TableCell>
                          <TableCell className="text-right font-mono">{inr(p.paidAmount)}</TableCell>
                          <TableCell className={cn("text-right font-mono", balance > 0 && "text-negative")}>{inr(balance)}</TableCell>
                          <TableCell><StatusBadge status={payStatus(p.status) as any} label={p.status} size="sm" /></TableCell>
                          <TableCell className={cn("text-xs", p.status === "overdue" && "text-negative")}>{p.dueDate}</TableCell>
                        </TableRow>
                      );
                    })}
                    {payments.length === 0 && (
                      <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No payments yet.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* WEEKEND CALLS */}
          <TabsContent value="calls" className="mt-4">
            <WeekendCallBoard calls={calls} onOpen={(c) => modal.show({ kind: "call", data: c })} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

/* Weekend call Kanban — Scheduled / Done / Missed / Outcome pending. */

function WeekendCallBoard({ calls, onOpen }: { calls: Call[]; onOpen: (c: Call) => void }) {
  const cols: { key: string; title: string; tone: string }[] = [
    { key: "scheduled", title: "Scheduled", tone: "text-primary" },
    { key: "done", title: "Done", tone: "text-positive" },
    { key: "missed", title: "Missed", tone: "text-destructive" },
    { key: "pending", title: "Outcome pending", tone: "text-amber-400" },
  ];

  const bucket = (c: Call) =>
    c.status === "scheduled" ? "scheduled"
      : c.status === "missed" ? "missed"
        : c.status === "done" && !c.outcome ? "pending"
          : "done";

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {cols.map((col) => {
        const items = calls.filter((c) => bucket(c) === col.key);
        return (
          <Card key={col.key}>
            <CardHeader className="pb-2">
              <CardTitle className={cn("text-sm flex items-center gap-2", col.tone)}>
                <Phone className="h-3.5 w-3.5" />
                {col.title}
                <Badge variant="outline" className="ml-auto font-mono">{items.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {items.map((c) => (
                <div
                  key={c.id}
                  className="cursor-pointer rounded-lg border border-border bg-muted/30 p-3 transition-colors hover:border-primary/40"
                  onClick={() => onOpen(c)}
                >
                  <p className="text-xs font-medium">{c.title}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{c.with.name} · {c.with.company}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {new Date(c.scheduledAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" })}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">{c.type}</span>
                    {c.outcome && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
                    {c.outcome && <span className="text-[10px] text-muted-foreground truncate">{c.outcome}</span>}
                  </div>
                </div>
              ))}
              {items.length === 0 && <p className="text-[11px] text-muted-foreground py-3 text-center">—</p>}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}