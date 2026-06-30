"use client"

import * as React from "react"

import { Checkbox } from "@/components/ui/Checkbox"
import { Dialog } from "@/components/ui/Dialog"
import { useLocalStorage } from "@/hooks/useLocalStorage"
import { agentResumes } from "@/data/agentResumes"

/**
 * Generic payload for the open modal.
 * `kind` lets the consumer render the right body for each card type.
 * `data` is the card's full data, so the modal can show the deep details.
 */
export type ModalPayload =
  | { kind: "agent"; data: { id: string; name: string; role: string; status: string; task?: string; cpu: number; memory: number; uptime: string; lastActive: string } }
  | { kind: "task"; data: { id: string; title: string; status: string; priority: string; assignee?: string; description?: string; createdAt?: string } }
  | { kind: "service"; data: { name: string; status: string; port?: number; details?: string; latencyMs?: number; lastChecked?: string } }
  | { kind: "trade"; data: { id: string; symbol: string; side: string; qty: number; price: number; pnl?: number; openedAt: string; strategy?: string; notes?: string } }
  | { kind: "signal"; data: { id: string; symbol: string; side: string; entry: number; stopLoss: number; target: number; confidence: number; strategy: string; reasoning?: string; generatedAt: string } }
  | { kind: "news"; data: { id: string; title: string; summary: string; source: string; timestamp: string; impact: string; instruments: string[]; url?: string } }
  | { kind: "listing"; data: { id: string; title: string; location: string; price: number; occupancy?: number; rating?: number; description?: string; notes?: string } }
  | { kind: "social"; data: { id: string; title: string; platform: string; engagement: number; reach: number; postedAt: string; caption?: string; notes?: string; handle?: string; status?: string; topic?: string; slug?: string; imageUrl?: string | null } }
  | { kind: "kpi"; data: { id: string; label: string; value: string | number; change?: number; description?: string; history?: number[] } }
  | { kind: "lead"; data: { id: string; name: string; company: string; source: string; channel: string; score: number; stage: string; serviceInterest: string; estimatedValue: number; notes: string; nextAction: string; createdAt: string } }
  | { kind: "client"; data: { id: string; name: string; company: string; contactEmail: string; onboardedAt: string; status: string; servicesTaken: string[]; totalContractValue: number; accountOwner: string; health: string } }
  | { kind: "payment"; data: { id: string; clientId: string; clientName: string; serviceCode: string; agreedAmount: number; paidAmount: number; status: string; dueDate: string; paidDate?: string; method?: string; invoiceNo: string } }
  | { kind: "call"; data: { id: string; title: string; type: string; with: { name: string; company: string }; scheduledAt: string; status: string; outcome?: string; linkedLeadId?: string; linkedClientId?: string } }
  | { kind: "custom"; data: unknown; title: string; description?: string }

type ModalContextType = {
  open: ModalPayload | null
  show: (payload: ModalPayload) => void
  close: () => void
}

const ModalContext = React.createContext<ModalContextType | null>(null)

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState<ModalPayload | null>(null)

  const show = React.useCallback((payload: ModalPayload) => setOpen(payload), [])
  const close = React.useCallback(() => setOpen(null), [])

  return (
    <ModalContext.Provider value={{ open, show, close }}>
      {children}
      <DashboardModal open={open} onClose={close} />
    </ModalContext.Provider>
  )
}

export function useModal() {
  const ctx = React.useContext(ModalContext)
  if (!ctx) {
    // Fallback: return a no-op so single-page usage doesn't crash
    return {
      open: null,
      show: () => {},
      close: () => {},
    } as ModalContextType
  }
  return ctx
}

/**
 * The single global dialog. It lives once in the layout and renders
 * the right body for whatever payload is set. This way every page's
 * cards share one modal, and we don't have to wire 6 separate dialogs.
 */
function DashboardModal({
  open,
  onClose,
}: {
  open: ModalPayload | null
  onClose: () => void
}) {
  return (
    <Dialog.Root
      open={open !== null}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup>
            {open ? <ModalBody payload={open} /> : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ModalBody({ payload }: { payload: ModalPayload }) {
  switch (payload.kind) {
    case "agent":
      return <AgentModalBody data={payload.data} />
    case "task":
      return <TaskModalBody data={payload.data} />
    case "service":
      return <ServiceModalBody data={payload.data} />
    case "trade":
      return <TradeModalBody data={payload.data} />
    case "signal":
      return <SignalModalBody data={payload.data} />
    case "news":
      return <NewsModalBody data={payload.data} />
    case "listing":
      return <ListingModalBody data={payload.data} />
    case "social":
      return <SocialModalBody data={payload.data} />
    case "kpi":
      return <KPIModalBody data={payload.data} />
    case "lead":
      return <LeadModalBody data={payload.data} />
    case "client":
      return <ClientModalBody data={payload.data} />
    case "payment":
      return <PaymentModalBody data={payload.data} />
    case "call":
      return <CallModalBody data={payload.data} />
    case "custom":
      return (
        <>
          <Dialog.Header>
            <Dialog.Title>{(payload as any).title}</Dialog.Title>
            {(payload as any).description && (
              <Dialog.Description>{(payload as any).description}</Dialog.Description>
            )}
          </Dialog.Header>
          <Dialog.Body>
            <pre className="overflow-auto rounded bg-muted p-3 text-xs">
              {JSON.stringify((payload as any).data, null, 2)}
            </pre>
          </Dialog.Body>
        </>
      )
    default:
      return null
  }
}

/* ------------------------------------------------------------------ */
/* Individual modal bodies — one per kind. Each one is self-contained. */
/* ------------------------------------------------------------------ */

function AgentModalBody({ data }: { data: Extract<ModalPayload, { kind: "agent" }>["data"] }) {
  const resume = agentResumes[data.id]
  const status = data.status.toUpperCase()
  const availability =
    data.status === "idle" || data.status === "active" ? "On-demand" : data.status

  return (
    <>
      <Dialog.Header>
        <Dialog.Title>
          {resume ? `${resume.emoji} ${data.name}` : data.name}
        </Dialog.Title>
        <Dialog.Description>
          {data.role}
          {resume ? ` · ${resume.tagline}` : ""}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        {resume ? (
          <>
            <p className="text-xs leading-relaxed text-foreground">{resume.summary}</p>

            {resume.perspective && (
              <Field label="Perspective" value={resume.perspective} fullWidth />
            )}

            <ResumeSection title="Core Expertise">
              <BulletList items={resume.expertise} />
            </ResumeSection>

            <ResumeSection title="Skills">
              <Chips items={resume.skills} />
            </ResumeSection>

            <ResumeSection title="How I Work">
              <BulletList items={resume.methodology} />
            </ResumeSection>

            <ResumeSection title="Deliverables">
              <BulletList items={resume.deliverables} />
            </ResumeSection>

            {resume.tools && resume.tools.length > 0 && (
              <ResumeSection title="Tools / Stack">
                <Chips items={resume.tools} />
              </ResumeSection>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Status" value={status} />
              <Field label="Availability" value={availability} />
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Status" value={status} />
            <Field label="Uptime" value={data.uptime} />
            <Field label="CPU" value={`${data.cpu}%`} />
            <Field label="Memory" value={`${(data.memory / 1024).toFixed(2)} MB`} />
            <Field label="Last Active" value={data.lastActive} fullWidth />
            {data.task && <Field label="Current Task" value={data.task} fullWidth />}
          </div>
        )}
      </Dialog.Body>
      <Dialog.Footer>
        <button className="rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground transition-colors motion-reduce:transition-none hover:bg-muted">
          View logs
        </button>
        <button className="rounded-lg bg-primary px-3 py-1.5 font-mono text-xs text-primary-foreground transition-colors motion-reduce:transition-none hover:bg-primary/80">
          {data.status === "offline" || data.status === "idle" ? "Start" : "Pause"}
        </button>
      </Dialog.Footer>
    </>
  )
}

/* Resume popup helpers (used by AgentModalBody) */

function ResumeSection({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <div className="mt-2">{children}</div>
    </div>
  )
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-[11px] text-foreground">
          <span className="mt-[2px] text-primary">•</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span
          key={item}
          className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-foreground"
        >
          {item}
        </span>
      ))}
    </div>
  )
}

function TaskModalBody({ data }: { data: Extract<ModalPayload, { kind: "task" }>["data"] }) {
  const [tasks, setTasks] = useLocalStorage<Record<string, boolean>>(
    "dashboard:tasks:done",
    {}
  )
  const isDone = !!tasks[data.id]

  const toggle = () =>
    setTasks((prev) => ({ ...prev, [data.id]: !prev[data.id] }))

  return (
    <>
      <Dialog.Header>
        <Dialog.Title>Task: {data.title}</Dialog.Title>
        <Dialog.Description>
          Priority {data.priority} · Status {data.status}
          {data.assignee ? ` · @${data.assignee}` : ""}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" value={data.status} />
          <Field label="Priority" value={data.priority} />
          <Field label="Assignee" value={data.assignee || "Unassigned"} />
          {data.createdAt && <Field label="Created" value={data.createdAt} />}
        </div>
        {data.description && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Description
            </p>
            <p className="mt-1 text-xs text-foreground">{data.description}</p>
          </div>
        )}
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <label className="flex cursor-pointer items-center gap-3">
            <Checkbox.Root checked={isDone} onCheckedChange={toggle} />
            <span className="text-xs text-foreground">
              {isDone ? "Marked as complete" : "Mark this task as complete"}
            </span>
          </label>
          <p className="mt-2 text-[10px] text-muted-foreground">
            State is saved locally on this device.
          </p>
        </div>
      </Dialog.Body>
    </>
  )
}

function ServiceModalBody({ data }: { data: Extract<ModalPayload, { kind: "service" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.name}</Dialog.Title>
        <Dialog.Description>Service health detail</Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" value={data.status.toUpperCase()} />
          {data.port !== undefined && <Field label="Port" value={String(data.port)} />}
          {data.latencyMs !== undefined && (
            <Field label="Latency" value={`${data.latencyMs} ms`} />
          )}
          {data.lastChecked && <Field label="Last Checked" value={data.lastChecked} fullWidth />}
        </div>
        {data.details && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Details
            </p>
            <p className="mt-1 text-xs text-foreground">{data.details}</p>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

function TradeModalBody({ data }: { data: Extract<ModalPayload, { kind: "trade" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>
          {data.side} {data.symbol}
        </Dialog.Title>
        <Dialog.Description>
          {data.strategy ? `${data.strategy} · ` : ""}opened {data.openedAt}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity" value={String(data.qty)} />
          <Field label="Entry" value={String(data.price)} />
          {data.pnl !== undefined && (
            <Field
              label="P&L"
              value={`${data.pnl >= 0 ? "+" : ""}${data.pnl}`}
            />
          )}
          <Field label="Strategy" value={data.strategy || "—"} />
        </div>
        {data.notes && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Notes
            </p>
            <p className="mt-1 text-xs text-foreground">{data.notes}</p>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

function SignalModalBody({ data }: { data: Extract<ModalPayload, { kind: "signal" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>
          {data.side} {data.symbol}
        </Dialog.Title>
        <Dialog.Description>
          {data.strategy} · confidence {Math.round(data.confidence * 100)}%
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Entry" value={String(data.entry)} />
          <Field label="Stop Loss" value={String(data.stopLoss)} />
          <Field label="Target" value={String(data.target)} />
          <Field label="Generated" value={data.generatedAt} fullWidth />
        </div>
        {data.reasoning && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Reasoning
            </p>
            <p className="mt-1 text-xs text-foreground">{data.reasoning}</p>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

function NewsModalBody({ data }: { data: Extract<ModalPayload, { kind: "news" }>["data"] }) {
  const [read, setRead] = useLocalStorage<Record<string, boolean>>(
    "dashboard:news:read",
    {}
  )
  const isRead = !!read[data.id]
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.title}</Dialog.Title>
        <Dialog.Description>
          {data.source} · {data.timestamp}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <p className="text-sm text-foreground">{data.summary}</p>
        {data.instruments.length > 0 && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Instruments
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.instruments.map((sym) => (
                <span
                  key={sym}
                  className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-foreground"
                >
                  {sym}
                </span>
              ))}
            </div>
          </div>
        )}
        {data.url && (
          <a
            href={data.url}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-xs text-primary underline-offset-4 hover:underline"
          >
            Open original source →
          </a>
        )}
        <label className="mt-2 flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
          <Checkbox.Root checked={isRead} onCheckedChange={() => setRead((p) => ({ ...p, [data.id]: !p[data.id] }))} />
          <span className="text-xs text-foreground">
            {isRead ? "Marked as read" : "Mark as read"}
          </span>
        </label>
      </Dialog.Body>
    </>
  )
}

function ListingModalBody({ data }: { data: Extract<ModalPayload, { kind: "listing" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.title}</Dialog.Title>
        <Dialog.Description>{data.location}</Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price/Night" value={`₹${data.price}`} />
          {data.occupancy !== undefined && (
            <Field label="Occupancy" value={`${data.occupancy}%`} />
          )}
          {data.rating !== undefined && (
            <Field label="Rating" value={`${data.rating} ★`} />
          )}
        </div>
        {data.description && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Description
            </p>
            <p className="mt-1 text-xs text-foreground">{data.description}</p>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

function SocialModalBody({ data }: { data: Extract<ModalPayload, { kind: "social" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.title}</Dialog.Title>
        <Dialog.Description>
          {data.platform} · {data.postedAt}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Reach" value={data.reach.toLocaleString()} />
          <Field label="Engagement" value={data.engagement.toLocaleString()} />
        </div>
        {data.caption && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Caption
            </p>
            <p className="mt-1 text-xs text-foreground">{data.caption}</p>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

function KPIModalBody({ data }: { data: Extract<ModalPayload, { kind: "kpi" }>["data"] }) {
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.label}</Dialog.Title>
        <Dialog.Description>{data.description || "Key performance indicator"}</Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <p className="font-mono text-3xl font-semibold text-foreground">{data.value}</p>
          {data.change !== undefined && (
            <p
              className={
                data.change >= 0
                  ? "mt-1 text-xs text-positive"
                  : "mt-1 text-xs text-negative"
              }
            >
              {data.change >= 0 ? "+" : ""}
              {data.change.toFixed(2)}% vs. last period
            </p>
          )}
        </div>
        {data.history && data.history.length > 0 && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Recent trend
            </p>
            <div className="mt-2 flex h-16 items-end gap-1">
              {data.history.slice(-20).map((v, i) => {
                const max = Math.max(...data.history!)
                const min = Math.min(...data.history!)
                const range = max - min || 1
                const h = ((v - min) / range) * 100
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-t bg-primary/70"
                    style={{ height: `${Math.max(8, h)}%` }}
                    title={`${v}`}
                  />
                )
              })}
            </div>
          </div>
        )}
      </Dialog.Body>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Agency CRM modal bodies — lead / client / payment / call.          */
/* ------------------------------------------------------------------ */

function LeadModalBody({ data }: { data: Extract<ModalPayload, { kind: "lead" }>["data"] }) {
  const stageTone =
    data.stage === "warm"
      ? "text-positive"
      : data.stage === "contacted"
        ? "text-primary"
        : data.stage === "qualified"
          ? "text-amber-400"
          : "text-muted-foreground"
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.name}</Dialog.Title>
        <Dialog.Description>
          {data.company} · {data.source} via {data.channel}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lead Score" value={`${data.score}/100`} />
          <Field label="Stage" value={data.stage} />
          <Field label="Service Interest" value={data.serviceInterest || "—"} />
          <Field label="Est. Value" value={`₹${data.estimatedValue.toLocaleString("en-IN")}`} />
          <Field label="Created" value={data.createdAt} />
          <Field label="Next Action" value={data.nextAction || "—"} fullWidth />
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Notes</p>
          <p className="mt-1 text-xs text-foreground">{data.notes || "—"}</p>
          <p className={`mt-3 font-mono text-[10px] uppercase tracking-wider ${stageTone}`}>
            Stage: {data.stage}
          </p>
        </div>
      </Dialog.Body>
    </>
  )
}

function ClientModalBody({ data }: { data: Extract<ModalPayload, { kind: "client" }>["data"] }) {
  const healthTone =
    data.health === "green"
      ? "text-positive"
      : data.health === "amber"
        ? "text-amber-400"
        : "text-destructive"
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.name}</Dialog.Title>
        <Dialog.Description>
          {data.company} · onboarded {data.onboardedAt}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status" value={data.status} />
          <Field label="Account Owner" value={data.accountOwner} />
          <Field label="Contact" value={data.contactEmail || "—"} />
          <Field label="Contract Value" value={`₹${data.totalContractValue.toLocaleString("en-IN")}`} />
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Services Taken
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {data.servicesTaken.length > 0 ? (
              data.servicesTaken.map((s) => (
                <span
                  key={s}
                  className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-foreground"
                >
                  {s}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>
          <p className={`mt-3 font-mono text-[10px] uppercase tracking-wider ${healthTone}`}>
            Health: {data.health}
          </p>
        </div>
      </Dialog.Body>
    </>
  )
}

function PaymentModalBody({ data }: { data: Extract<ModalPayload, { kind: "payment" }>["data"] }) {
  const balance = data.agreedAmount - data.paidAmount
  const statusTone =
    data.status === "paid"
      ? "text-positive"
      : data.status === "overdue"
        ? "text-destructive"
        : data.status === "partial"
          ? "text-amber-400"
          : "text-muted-foreground"
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.clientName}</Dialog.Title>
        <Dialog.Description>
          {data.serviceCode} · Invoice {data.invoiceNo}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Agreed" value={`₹${data.agreedAmount.toLocaleString("en-IN")}`} />
          <Field label="Paid" value={`₹${data.paidAmount.toLocaleString("en-IN")}`} />
          <Field label="Balance" value={`₹${balance.toLocaleString("en-IN")}`} />
          <Field label="Due Date" value={data.dueDate} />
          {data.paidDate && <Field label="Paid Date" value={data.paidDate} />}
          {data.method && <Field label="Method" value={data.method} />}
        </div>
        <p className={`font-mono text-[10px] uppercase tracking-wider ${statusTone}`}>
          Status: {data.status}
        </p>
      </Dialog.Body>
    </>
  )
}

function CallModalBody({ data }: { data: Extract<ModalPayload, { kind: "call" }>["data"] }) {
  const statusTone =
    data.status === "done"
      ? "text-positive"
      : data.status === "missed"
        ? "text-destructive"
        : "text-primary"
  return (
    <>
      <Dialog.Header>
        <Dialog.Title>{data.title}</Dialog.Title>
        <Dialog.Description>
          {data.with.name} · {data.with.company}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Body className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" value={data.type} />
          <Field label="Scheduled" value={new Date(data.scheduledAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} fullWidth />
        </div>
        {data.outcome && (
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Outcome</p>
            <p className="mt-1 text-xs text-foreground">{data.outcome}</p>
          </div>
        )}
        <p className={`font-mono text-[10px] uppercase tracking-wider ${statusTone}`}>
          Status: {data.status}
        </p>
      </Dialog.Body>
    </>
  )
}

function Field({
  label,
  value,
  fullWidth,
}: {
  label: string
  value: string
  fullWidth?: boolean
}) {
  return (
    <div className={fullWidth ? "col-span-2" : ""}>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-xs text-foreground">{value}</p>
    </div>
  )
}
