'use client'

import { useState } from 'react'
import { Server, Activity, CheckCircle, AlertCircle, Clock, Zap, Shield, TrendingUp } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useModal } from '@/components/modal-provider'
import { HomeButton } from '@/components/home-button'
import { cn } from '@/lib/utils'

interface Api {
  id: string
  name: string
  purpose: string
  usedBy: string[]
  status: 'active' | 'pending' | 'warning' | 'configured'
  keyLocation: string
  rateLimit: string
  lastCall: string
  callsToday: number
  avgResponseTime: number
  note?: string
}

const apis: Api[] = [
  {
    id: 'delta',
    name: 'Delta Exchange',
    purpose: 'BTCUSD trading, prices, positions',
    usedBy: ['Hansal Bot', 'Trading Dashboard'],
    status: 'active',
    keyLocation: 'TOOLS.md',
    rateLimit: 'Unlimited',
    lastCall: '2 min ago',
    callsToday: 1247,
    avgResponseTime: 145,
  },
  {
    id: 'dhan',
    name: 'Dhan',
    purpose: 'NIFTY options trading, market data',
    usedBy: ['Hansal Bot (future)'],
    status: 'active',
    keyLocation: 'TOOLS.md',
    rateLimit: '1000/day',
    lastCall: 'Yesterday',
    callsToday: 0,
    avgResponseTime: 230,
  },
  {
    id: 'yahoo',
    name: 'Yahoo Finance',
    purpose: 'NIFTY/BANKNIFTY spot prices',
    usedBy: ['Trading Dashboard', 'Signal Engine'],
    status: 'active',
    keyLocation: 'Public API',
    rateLimit: '~2000/hour',
    lastCall: '30 sec ago',
    callsToday: 892,
    avgResponseTime: 89,
  },
  {
    id: 'alpha-vantage',
    name: 'Alpha Vantage',
    purpose: 'US stocks, forex, crypto data',
    usedBy: ['Trading Dashboard (backup)'],
    status: 'active',
    keyLocation: 'TOOLS.md',
    rateLimit: '5/min, 500/day',
    lastCall: '3 hours ago',
    callsToday: 12,
    avgResponseTime: 312,
  },
  {
    id: 'groq',
    name: 'Groq',
    purpose: 'Whisper audio transcription',
    usedBy: ['Voice Interface', 'Jarvis'],
    status: 'active',
    keyLocation: 'TOOLS.md',
    rateLimit: '30/min',
    lastCall: '2 days ago',
    callsToday: 0,
    avgResponseTime: 1250,
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    purpose: 'Text-to-speech (TTS)',
    usedBy: ['Voice Responses', 'Stories'],
    status: 'configured',
    keyLocation: 'Gateway Config',
    rateLimit: '1000 chars/min',
    lastCall: 'Never',
    callsToday: 0,
    avgResponseTime: 0,
  },
  {
    id: 'instagram-basic',
    name: 'Instagram Basic Display',
    purpose: 'Post metrics, media list',
    usedBy: ['Instagram Dashboard'],
    status: 'pending',
    keyLocation: 'Meta Dev Portal',
    rateLimit: '200/hour',
    lastCall: 'Never',
    callsToday: 0,
    avgResponseTime: 0,
  },
  {
    id: 'meta-graph',
    name: 'Meta Graph API',
    purpose: 'Insights, engagement data',
    usedBy: ['Instagram Dashboard'],
    status: 'pending',
    keyLocation: 'Meta Dev Portal',
    rateLimit: '200/hour',
    lastCall: 'Never',
    callsToday: 0,
    avgResponseTime: 0,
  },
  {
    id: 'openclaw',
    name: 'OpenClaw Gateway',
    purpose: 'Agent management, sessions, cron',
    usedBy: ['All Dashboards (internal)'],
    status: 'active',
    keyLocation: 'localhost:18789',
    rateLimit: 'Unlimited',
    lastCall: 'Just now',
    callsToday: 5420,
    avgResponseTime: 23,
  },
  {
    id: 'pinokio',
    name: 'Pinokio Flux API',
    purpose: 'Image generation (Gradio)',
    usedBy: ['Dashboard Assets', 'Memes'],
    status: 'warning',
    keyLocation: 'localhost:7860',
    rateLimit: 'Unlimited (local GPU)',
    lastCall: 'Yesterday',
    callsToday: 0,
    note: 'Requires manual Pinokio UI start',
    avgResponseTime: 0,
  },
  {
    id: 'ollama',
    name: 'Ollama',
    purpose: 'Local LLM (qwen3.5:cloud)',
    usedBy: ['Chat', 'Analysis', 'Agents'],
    status: 'active',
    keyLocation: 'localhost:11434',
    rateLimit: 'Unlimited (local)',
    lastCall: 'Just now',
    callsToday: 2847,
    avgResponseTime: 890,
  },
]

export default function ApiServicesPage() {
  const modal = useModal()

  const getStatusColor = (status: Api['status']) => {
    switch (status) {
      case 'active': return 'bg-positive text-positive'
      case 'configured': return 'bg-primary text-primary'
      case 'warning': return 'bg-warning text-warning'
      case 'pending': return 'bg-muted text-muted-foreground'
    }
  }

  const summary = {
    total: apis.length,
    active: apis.filter(a => a.status === 'active').length,
    configured: apis.filter(a => a.status === 'configured').length,
    pending: apis.filter(a => a.status === 'pending').length,
    warning: apis.filter(a => a.status === 'warning').length,
    totalCalls: apis.reduce((sum, api) => sum + api.callsToday, 0),
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HomeButton />
            <Server className="h-6 w-6 text-primary" />
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">API Services</h1>
              <p className="text-xs text-muted-foreground">Complete Inventory • {summary.active}/{summary.total} Operational</p>
            </div>
          </div>
          <Badge variant="outline" className="border-primary/20 text-primary">
            {summary.totalCalls.toLocaleString()} calls today
          </Badge>
        </div>
      </header>

      <main id="main-content" className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">
          
          {/* Summary Cards */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Total APIs</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{summary.total}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <Server className="h-3 w-3" />
                <span>All registered services</span>
              </div>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Active</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-positive">{summary.active}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-positive">
                <CheckCircle className="h-3 w-3" />
                <span>Fully operational</span>
              </div>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Configured</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-primary">{summary.configured}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-primary">
                <Shield className="h-3 w-3" />
                <span>Ready to deploy</span>
              </div>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Pending</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-muted-foreground">{summary.pending}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                <span>Awaiting setup</span>
              </div>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Total Calls Today</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{(summary.totalCalls / 1000).toFixed(1)}K</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-positive">
                <TrendingUp className="h-3 w-3" />
                <span>+12% from yesterday</span>
              </div>
            </Card>
          </section>

          {/* API Health Overview */}
          <section>
            <Card className="rounded-lg border-border bg-card p-4">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-primary" />
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Overall API Health</h2>
                </div>
                <Badge variant="outline" className={cn(
                  "border-positive/20 text-positive",
                  summary.active / summary.total >= 0.9 ? "border-positive/20 text-positive" :
                  summary.active / summary.total >= 0.7 ? "border-warning/20 text-warning" : "border-negative/20 text-negative"
                )}>
                  {Math.round(summary.active / summary.total * 100)}% Operational
                </Badge>
              </div>

              <Progress value={(summary.active / summary.total) * 100} className="h-2" />
              
              <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-positive" />
                  <span className="text-xs text-muted-foreground">Active ({summary.active})</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-primary" />
                  <span className="text-xs text-muted-foreground">Configured ({summary.configured})</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-warning" />
                  <span className="text-xs text-muted-foreground">Warning ({summary.warning})</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Pending ({summary.pending})</span>
                </div>
              </div>
            </Card>
          </section>

          {/* API Inventory Table */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">API Inventory</h2>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">API Name</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Purpose</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Status</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Used By</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Rate Limit</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Calls Today</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Avg Response</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {apis.map((api) => (
                    <TableRow
                      key={api.id}
                      className="cursor-pointer border-border transition-colors motion-reduce:transition-none hover:bg-muted/30"
                      onClick={() =>
                        modal.show({
                          kind: "service",
                          data: {
                            name: api.name,
                            status: api.status,
                            port: undefined,
                            latencyMs: api.avgResponseTime || undefined,
                            lastChecked: api.lastCall,
                            details: `${api.purpose}\n\nUsed by: ${api.usedBy.join(", ")}\nKey location: ${api.keyLocation}\nRate limit: ${api.rateLimit}\nCalls today: ${api.callsToday.toLocaleString()}${api.note ? "\n\nNote: " + api.note : ""}`,
                          },
                        })
                      }
                    >
                      <TableCell className="font-mono text-sm font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <div className={cn(
                            "h-2 w-2 rounded-full",
                            api.status === 'active' ? 'bg-positive animate-pulse motion-reduce:animate-none' :
                            api.status === 'configured' ? 'bg-primary' :
                            api.status === 'warning' ? 'bg-warning' : 'bg-muted-foreground'
                          )} />
                          {api.name}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-md text-xs text-muted-foreground">{api.purpose}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("h-5 text-[10px]", getStatusColor(api.status))}>
                          {api.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div className="flex flex-wrap gap-1">
                          {api.usedBy.slice(0, 2).map((user, i) => (
                            <Badge key={i} variant="outline" className="h-4 text-[9px]">
                              {user}
                            </Badge>
                          ))}
                          {api.usedBy.length > 2 && (
                            <span className="text-[9px] text-muted-foreground">+{api.usedBy.length - 2}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-right text-foreground">{api.rateLimit}</TableCell>
                      <TableCell className="font-mono text-xs text-right tabular-nums text-foreground">
                        {api.callsToday > 0 ? api.callsToday.toLocaleString() : '-'}
                      </TableCell>
                      <TableCell className={cn(
                        "font-mono text-xs text-right tabular-nums",
                        api.avgResponseTime < 200 ? "text-positive" :
                        api.avgResponseTime < 500 ? "text-warning" :
                        api.avgResponseTime > 0 ? "text-negative" : "text-muted-foreground"
                      )}>
                        {api.avgResponseTime > 0 ? `${api.avgResponseTime}ms` : 'N/A'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

          {/* API row clicks now open a modal — see useModal() above. */}

        </div>
      </main>
    </div>
  )
}
