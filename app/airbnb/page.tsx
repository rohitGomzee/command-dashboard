'use client'

import { Home as House, Search, MapPin, Calendar, TrendingUp, AlertCircle, CheckCircle2 } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/Checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useState, useEffect } from 'react'
import { useModal } from '@/components/modal-provider'
import { useLocalStorage } from '@/hooks/useLocalStorage'
import { HomeButton } from '@/components/home-button'
import { cn } from '@/lib/utils'

// Market data from PPT analysis (Varanasi STR Market)
const marketStats = {
  activeListings: 745,
  avgDailyRate: 3900,
  occupancyRate: 29.4,
  medianRevenue: 260000,
  yoyGrowth: 22,
  regulation: 'LOW',
  top10PercentRevenue: 82000,
}

// Property pipeline from PPT (12-15 shortlist → 2 units target)
const propertyPipeline = [
  {
    id: 1,
    name: 'Dashashwamedh Heritage Building',
    location: 'Dashashwamedh, Old Varanasi',
    type: '2 BHK Unfurnished',
    floor: '2nd Floor',
    expectedRent: '₹18,000/month',
    status: 'viewing-scheduled',
    priority: 'high',
    viewingDate: 'Jun 14, 2026',
    notes: 'Near Ganges, wide lane access',
  },
  {
    id: 2,
    name: 'Godowlia Apartment Complex',
    location: 'Godowlia, Varanasi',
    type: '1 BHK Unfurnished',
    floor: 'Ground Floor',
    expectedRent: '₹15,000/month',
    status: 'viewing-scheduled',
    priority: 'medium',
    viewingDate: 'Jun 14, 2026',
    notes: 'Near Kashi Vishwanath, elevator available',
  },
  {
    id: 3,
    name: 'Assi Ghat Riverside Property',
    location: 'Assi Ghat, Varanasi',
    type: '2 BHK Unfurnished',
    floor: '3rd Floor',
    expectedRent: '₹20,000/month',
    status: 'viewing-scheduled',
    priority: 'high',
    viewingDate: 'Jun 15, 2026',
    notes: 'Ghat view, tourist-friendly area',
  },
]

// 7-day sprint tasks
const sprintTasksSeed = [
  { id: 't1', task: 'Finalize design concept (Boho Banaras vs Kashi Heritage)', priority: 'critical', due: 'Jun 17', owner: 'Rohit + Elena' },
  { id: 't2', task: 'Create moodboard for Prince', priority: 'critical', due: 'Jun 18', owner: 'Elena' },
  { id: 't3', task: 'Set up WhatsApp/Notion tracker with Prince', priority: 'critical', due: 'Jun 17', owner: 'Rohit' },
  { id: 't4', task: 'Complete property viewings (12-15 properties)', priority: 'high', due: 'Jun 16', owner: 'Prince' },
  { id: 't5', task: 'Property inspection checklist ready', priority: 'high', due: 'Jun 18', owner: 'Elena ✅' },
  { id: 't6', task: 'Shortlist local vendors (painters, carpenters, electricians)', priority: 'medium', due: 'Jun 19', owner: 'Rohit' },
]

// Design concepts from PPT
const designConcepts = [
  { name: 'Boho Banaras', style: 'Eclectic, artistic', color: '#8B6F47', recommended: true },
  { name: 'Kashi Heritage Revival', style: 'Traditional craftsmanship', color: '#B85042', recommended: true },
  { name: 'Modern Ghat', style: 'Contemporary riverside', color: '#1A8C9E', recommended: false },
  { name: 'Zen Pilgrim', style: 'Minimalist spiritual', color: '#4A7C59', recommended: false },
  { name: 'Silk Route Luxe', style: 'Opulent textile-inspired', color: '#6B3FA0', recommended: false },
  { name: 'Industrial Sacred', style: 'Raw meets divine', color: '#4A4A4A', recommended: false },
  { name: 'Scandi-Kashi', style: 'Nordic + Indian warmth', color: '#4A90A4', recommended: false },
]

export default function AirbnbPage() {
  const modal = useModal()
  const [daysRemaining, setDaysRemaining] = useState(7)
  const [doneSprint, setDoneSprint] = useLocalStorage<Record<string, boolean>>('dashboard:airbnb:sprint', { t5: true })

  useEffect(() => {
    const goLiveDate = new Date('2026-06-22')
    const today = new Date()
    const diff = Math.ceil((goLiveDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    setDaysRemaining(Math.max(0, diff))
  }, [])

  const viewingScheduled = propertyPipeline.filter(p => p.status === 'viewing-scheduled').length
  const tasksCompleted = Object.values(doneSprint).filter(Boolean).length
  const totalTasks = sprintTasksSeed.length

  const openProperty = (property: typeof propertyPipeline[0]) =>
    modal.show({ kind: 'listing', data: { id: String(property.id), title: property.name, location: property.location, price: 4500, description: `${property.type} • ${property.floor}\n\n${property.notes}\n\nExpected rent: ${property.expectedRent}\nViewing: ${property.viewingDate}\nPriority: ${property.priority.toUpperCase()}\nStatus: ${property.status}`, notes: property.notes } })

  const openDesign = (concept: typeof designConcepts[0]) =>
    modal.show({ kind: 'custom', data: concept, title: concept.name, description: concept.style })

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HomeButton />
            <House className="h-6 w-6 text-primary" />
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Airbnb Hustle</h1>
              <p className="text-xs text-muted-foreground">Varanasi Properties • Phase 1: Property Hunting</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-warning/20 text-warning">
              <AlertCircle className="h-3 w-3 mr-1" />
              {daysRemaining} days to Jun 22 launch
            </Badge>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">

          {/* Project Status Overview — each KPI opens modal */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="cursor-pointer rounded-lg border-border bg-card p-4 transition-colors motion-reduce:transition-none hover:border-primary/50"
              onClick={() => modal.show({ kind: 'kpi', data: { id: 'target-properties', label: 'Target Properties', value: '2 Units', description: 'From 12-15 shortlist. Viewings on Jun 14-16.' } })}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Target Properties</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">2 Units</p>
                  <p className="mt-1 text-xs text-muted-foreground">From 12-15 shortlist</p>
                </div>
                <House className="h-5 w-5 text-primary" />
              </div>
              <Progress value={0} className="mt-3 h-1" />
            </Card>

            <Card className="cursor-pointer rounded-lg border-border bg-card p-4 transition-colors motion-reduce:transition-none hover:border-primary/50"
              onClick={() => modal.show({ kind: 'kpi', data: { id: 'viewings-scheduled', label: 'Viewings Scheduled', value: viewingScheduled, description: '3 of 12-15 properties have viewings booked. Viewings on Jun 14-16.' } })}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Viewings Scheduled</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{viewingScheduled}</p>
                  <p className="mt-1 text-xs text-positive">Jun 14-16</p>
                </div>
                <Search className="h-5 w-5 text-positive" />
              </div>
              <Progress value={(viewingScheduled / 15) * 100} className="mt-3 h-1" />
            </Card>

            <Card className="cursor-pointer rounded-lg border-border bg-card p-4 transition-colors motion-reduce:transition-none hover:border-primary/50"
              onClick={() => modal.show({ kind: 'kpi', data: { id: 'sprint-progress', label: 'Sprint Progress', value: `${tasksCompleted}/${totalTasks}`, change: Math.round((tasksCompleted / totalTasks) * 100), description: '7-day sprint (Jun 15-22). Tick tasks below to mark complete — state persists locally.' } })}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">7-Day Sprint Progress</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{tasksCompleted}/{totalTasks}</p>
                  <p className="mt-1 text-xs text-positive">{Math.round((tasksCompleted / totalTasks) * 100)}% complete</p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-positive" />
              </div>
              <Progress value={(tasksCompleted / totalTasks) * 100} className="mt-3 h-1" />
            </Card>

            <Card className="cursor-pointer rounded-lg border-border bg-card p-4 transition-colors motion-reduce:transition-none hover:border-primary/50"
              onClick={() => modal.show({ kind: 'kpi', data: { id: 'market-opportunity', label: 'Market Opportunity', value: '₹82K/mo', change: 22, description: 'Top 10% STR performer in Varanasi. Varanasi YoY growth: 22%. Occupancy avg 29.4%.' } })}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Market Opportunity</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">₹82K/mo</p>
                  <p className="mt-1 text-xs text-positive">Top 10% performer target</p>
                </div>
                <TrendingUp className="h-5 w-5 text-positive" />
              </div>
              <Progress value={0} className="mt-3 h-1" />
            </Card>
          </section>

          {/* Market Intelligence — each tile is clickable for KPI detail */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Varanasi STR Market Intelligence</h2>
              </div>
              <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Active Listings', value: marketStats.activeListings, change: 0 },
                  { label: 'Avg Daily Rate', value: `₹${(marketStats.avgDailyRate / 1000).toFixed(1)}K`, change: 0 },
                  { label: 'Occupancy Rate', value: `${marketStats.occupancyRate}%`, change: 0 },
                  { label: 'YoY Growth', value: `${marketStats.yoyGrowth}%`, change: marketStats.yoyGrowth },
                  { label: 'Regulation Level', value: marketStats.regulation, change: 0 },
                  { label: 'Top 10% Revenue/mo', value: `+${marketStats.top10PercentRevenue / 1000}K`, change: 0 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="cursor-pointer rounded p-2 text-center transition-colors motion-reduce:transition-none hover:bg-muted/30"
                    onClick={() => modal.show({ kind: 'kpi', data: { id: `market-${stat.label}`, label: stat.label, value: stat.value, change: stat.change, description: `Varanasi STR market indicator. Source: PPT market analysis.` } })}
                  >
                    <p className="font-mono text-2xl font-semibold text-foreground">{stat.value}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{stat.label}</p>
                  </div>
                ))}
              </div>
            </Card>
          </section>

          {/* Property Pipeline — each row opens listing modal */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-primary" />
                    <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Property Pipeline</h2>
                  </div>
                  <Badge variant="outline" className="text-xs">{propertyPipeline.length} of 12-15 shortlisted</Badge>
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Property</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Location</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Type</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Expected Rent</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Viewing Date</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Priority</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {propertyPipeline.map((property) => (
                    <TableRow
                      key={property.id}
                      className="cursor-pointer border-border transition-colors motion-reduce:transition-none hover:bg-muted/30"
                      onClick={() => openProperty(property)}
                    >
                      <TableCell>
                        <div>
                          <p className="font-mono text-sm font-medium text-foreground">{property.name}</p>
                          <p className="text-xs text-muted-foreground mt-1">{property.notes}</p>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{property.location}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{property.type} • {property.floor}</TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">{property.expectedRent}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{property.viewingDate}</TableCell>
                      <TableCell>
                        <Badge variant={property.priority === 'high' ? 'default' : 'secondary'} className="h-5 text-[10px]">
                          {property.priority.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="border-warning/20 text-warning h-5 text-[10px]">
                          <Calendar className="h-3 w-3 mr-1" />
                          {property.status.replace('-', ' ').toUpperCase()}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

          {/* Design Concepts & Sprint Tasks */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Design Concepts */}
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Design Concepts (7 Options)</h2>
                  <Badge variant="outline" className="text-xs">Decision by Jun 17</Badge>
                </div>
              </div>
              <div className="divide-y divide-border">
                {designConcepts.map((concept, i) => (
                  <div
                    key={i}
                    className="flex cursor-pointer items-center justify-between p-3 transition-colors motion-reduce:transition-none hover:bg-muted/30"
                    onClick={() => openDesign(concept)}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="h-8 w-8 rounded-full border-2 border-border"
                        style={{ backgroundColor: concept.color }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <p className={cn("text-sm font-medium", concept.recommended ? "text-positive" : "text-foreground")}>
                            {concept.name}
                          </p>
                          {concept.recommended && (
                            <Badge variant="outline" className="border-positive/20 text-positive h-4 text-[9px]">
                              Elena's Pick ✅
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{concept.style}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-border p-3 bg-muted/20">
                <p className="text-xs text-muted-foreground">
                  <strong>Recommendation:</strong> Boho Banaras or Kashi Heritage Revival for best differentiation + cultural authenticity
                </p>
              </div>
            </Card>

            {/* 7-Day Sprint Tasks — clickable checkboxes that persist */}
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">7-Day Sprint (Jun 15-22)</h2>
                  <Badge variant="outline" className="text-xs">
                    {tasksCompleted}/{totalTasks} complete
                  </Badge>
                </div>
              </div>
              <div className="divide-y divide-border">
                {sprintTasksSeed.map((task) => {
                  const done = !!doneSprint[task.id]
                  return (
                    <div key={task.id} className="flex items-start gap-3 p-3 hover:bg-muted/30">
                      <div className="pt-0.5">
                        <Checkbox.Root
                          checked={done}
                          onCheckedChange={() =>
                            setDoneSprint((p) => ({ ...p, [task.id]: !p[task.id] }))
                          }
                        />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className={cn("text-sm", done ? "text-muted-foreground line-through" : "text-foreground")}>
                            {task.task}
                          </p>
                          {task.priority === 'critical' && (
                            <Badge variant="outline" className="border-negative/20 text-negative h-4 text-[9px]">
                              P0
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1">
                          <p className="text-xs text-muted-foreground">Due: {task.due}</p>
                          <p className="text-xs text-muted-foreground">•</p>
                          <p className="text-xs text-muted-foreground">{task.owner}</p>
                        </div>
                      </div>
                      <Badge variant="outline" className={cn(
                        "h-5 text-[10px]",
                        task.priority === 'critical' ? "border-negative/20 text-negative" :
                        task.priority === 'high' ? "border-warning/20 text-warning" :
                        "border-border text-muted-foreground"
                      )}>
                        {task.priority.toUpperCase()}
                      </Badge>
                    </div>
                  )
                })}
              </div>
            </Card>
          </section>

        </div>
      </main>
    </div>
  )
}
