'use client'

import { useState } from 'react'
import { Bot, Activity, CheckCircle, Clock, Cpu, HardDrive, MessageSquare, Play, Pause, Eye, EyeOff } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/Checkbox'
import { useModal } from '@/components/modal-provider'
import { useLocalStorage } from '@/hooks/useLocalStorage'
import { HomeButton } from '@/components/home-button'
import { cn } from '@/lib/utils'

interface Agent {
  id: string
  name: string
  role: string
  status: 'active' | 'idle' | 'offline' | 'busy'
  task?: string
  cpu: number
  memory: number
  uptime: string
  lastActive: string
}

interface Task {
  id: string
  title: string
  status: 'todo' | 'in-progress' | 'review' | 'done'
  assignee?: string
  priority: 'low' | 'medium' | 'high'
  description?: string
  createdAt?: string
}

const agents: Agent[] = [
  { id: 'hansal', name: 'Hansal', role: 'Trading Analyst', status: 'active', task: 'Monitoring NIFTY signals', cpu: 12, memory: 245, uptime: '99.2%', lastActive: 'Just now' },
  { id: 'khaleesi', name: 'Khaleesi', role: 'UI/UX Designer', status: 'busy', task: 'Dashboard redesign', cpu: 28, memory: 512, uptime: '97.8%', lastActive: '2 min ago' },
  { id: 'nano', name: 'Nano', role: 'Personal Assistant', status: 'idle', task: 'Awaiting tasks', cpu: 2, memory: 124, uptime: '94.5%', lastActive: 'Yesterday' },
  { id: 'rudra', name: 'Rudra', role: 'Security Monitor', status: 'active', task: 'System health checks', cpu: 5, memory: 156, uptime: '99.8%', lastActive: '5 min ago' },
  { id: 'elena', name: 'Elena', role: 'Social Media Manager', status: 'offline', task: 'Not deployed', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'research-analyst', name: 'Meera', role: 'AI Research Analyst', status: 'idle', task: 'Market & competitor research, SWOT, decision frameworks', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'cro-expert', name: 'Sara', role: 'Landing Page CRO Expert', status: 'idle', task: 'CRO audits, headline/CTA rewrites, A/B testing, scoring', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'workflow-architect', name: 'Kabir', role: 'AI Workflow Architect', status: 'idle', task: 'AI automations, agent workflows, tool stacks, roadmaps', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'growth-consultant', name: 'Ananya', role: 'Business Growth Consultant', status: 'idle', task: 'Business audit, bottleneck analysis, scaling strategy', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'ceo-advisor', name: 'Rohan', role: 'CEO Advisor', status: 'idle', task: 'Founder coaching, decision frameworks, prioritization', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'chief-content-officer', name: 'Leela', role: 'Chief Content Officer', status: 'idle', task: 'Content strategy, 30+ scored ideas, calendars, platform intel', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'campaign-planner', name: 'Maya', role: 'Marketing Campaign Planner', status: 'idle', task: 'Multi-channel campaigns, launches, GTM, offer optimization', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'newsletter-writer', name: 'Nikhil', role: 'Newsletter Writer', status: 'idle', task: 'Newsletters, scored subject lines, editorial standards, repurposing', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'prompt-optimizer', name: 'Pranav', role: 'Prompt Optimizer', status: 'idle', task: 'Prompt engineering, model-specific tuning, prompt scoring', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'saas-validator', name: 'Vivek', role: 'SaaS Idea Validator', status: 'idle', task: 'Startup validation, scorecard, red flags, MVP plan', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'ux-auditor', name: 'Ishaan', role: 'UX & Product Auditor', status: 'idle', task: 'UX/CRO/product audits, journey maps, UX scorecards', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
  { id: 'youtube-producer', name: 'Yuki', role: 'YouTube Producer', status: 'idle', task: 'Video scripts, packaging, retention engineering, channel growth', cpu: 0, memory: 0, uptime: 'N/A', lastActive: 'Never' },
]

const tasks: Task[] = [
  { id: '1', title: 'Review NIFTY signals from Hansal', status: 'done', assignee: 'hansal', priority: 'high', description: 'Cross-check the latest NIFTY options signals against broker tape. Flag divergences > 5%.', createdAt: '2026-06-15' },
  { id: '2', title: 'Update dashboard color scheme', status: 'in-progress', assignee: 'khaleesi', priority: 'medium', description: 'Move primary accent from cyan to a warmer hue. Update tokens in globals.css.', createdAt: '2026-06-14' },
  { id: '3', title: 'Deploy Elena for Instagram posts', status: 'todo', assignee: 'elena', priority: 'low', description: 'Wire Elena agent to the Instagram content pipeline. Schedule first post.', createdAt: '2026-06-16' },
  { id: '4', title: 'Security audit of API endpoints', status: 'review', assignee: 'rudra', priority: 'high', description: 'Review all /api routes for auth, rate limiting, input validation.', createdAt: '2026-06-13' },
  { id: '5', title: 'Optimize signal generation latency', status: 'in-progress', assignee: 'hansal', priority: 'high', description: 'Target sub-200ms signal generation. Profile hot paths in the signal engine.', createdAt: '2026-06-12' },
]

export default function AgentsPage() {
  const modal = useModal()
  const [doneTasks, setDoneTasks] = useLocalStorage<Record<string, boolean>>('dashboard:tasks:done', {})
  const [showCompleted, setShowCompleted] = useState(true)

  const getStatusColor = (status: Agent['status']) => {
    switch (status) {
      case 'active': return 'bg-positive text-positive'
      case 'busy': return 'bg-warning text-warning'
      case 'idle': return 'bg-muted text-muted-foreground'
      case 'offline': return 'bg-negative text-negative'
    }
  }

  const getPriorityColor = (priority: Task['priority']) => {
    switch (priority) {
      case 'high': return 'text-negative border-negative/20'
      case 'medium': return 'text-warning border-warning/20'
      case 'low': return 'text-muted-foreground border-border'
    }
  }

  const columns = [
    { id: 'todo' as const, label: 'To Do' },
    { id: 'in-progress' as const, label: 'In Progress' },
    { id: 'review' as const, label: 'Review' },
    { id: 'done' as const, label: 'Done' },
  ]

  const toggleTask = (id: string) =>
    setDoneTasks((prev) => ({ ...prev, [id]: !prev[id] }))

  const openAgent = (agent: Agent) =>
    modal.show({ kind: 'agent', data: agent })

  const openTask = (task: Task) =>
    modal.show({
      kind: 'task',
      data: {
        ...task,
        description: task.description,
        createdAt: task.createdAt,
      },
    })

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HomeButton />
            <Bot className="h-6 w-6 text-primary" />
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Agents Fleet</h1>
              <p className="text-xs text-muted-foreground">Mission Control • {agents.filter(a => a.status === 'active').length}/{agents.length} Active</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-primary/20 text-primary">
              Fleet Uptime: 98.2%
            </Badge>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">

          {/* Agent Status Grid — click any card to open the detail modal */}
          <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            {agents.map((agent) => (
              <Card
                key={agent.id}
                className="cursor-pointer rounded-lg border-border bg-card p-4 transition-all hover:border-primary/40 hover:scale-[1.01]"
                onClick={() => openAgent(agent)}
              >
                <div className="flex items-start justify-between">
                  <Avatar className="h-10 w-10 border border-border">
                    <AvatarFallback className="bg-muted font-mono text-sm font-semibold">
                      {agent.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <Badge variant="outline" className={cn("h-5 text-[10px]", getStatusColor(agent.status))}>
                    <span className={cn(
                      "mr-1 inline-block h-1 w-1 rounded-full",
                      agent.status === 'active' || agent.status === 'busy' ? "bg-current animate-pulse motion-reduce:animate-none" : "bg-current"
                    )} />
                    {agent.status.toUpperCase()}
                  </Badge>
                </div>

                <div className="mt-3">
                  <p className="font-mono text-sm font-semibold text-foreground">{agent.name}</p>
                  <p className="text-xs text-muted-foreground">{agent.role}</p>
                </div>

                {agent.task && (
                  <div className="mt-3 rounded bg-muted/50 p-2">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Current Task</p>
                    <p className="mt-1 truncate text-xs text-foreground">{agent.task}</p>
                  </div>
                )}

                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Cpu className="h-3 w-3" />
                      CPU
                    </span>
                    <span className="font-mono text-foreground">{agent.cpu}%</span>
                  </div>
                  <Progress value={agent.cpu} className="h-1" />

                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <HardDrive className="h-3 w-3" />
                      Memory
                    </span>
                    <span className="font-mono text-foreground">{Math.round(agent.memory / 1024 * 100) / 100} MB</span>
                  </div>
                  <Progress value={(agent.memory / 1024) * 10} className="h-1" />
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                  <span className="text-[11px] text-muted-foreground">Uptime</span>
                  <span className="font-mono text-xs text-foreground">{agent.uptime}</span>
                </div>
              </Card>
            ))}
          </section>

          {/* Task Board (Kanban) — click any task to open detail modal + tick to complete */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-primary" />
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Task Board</h2>
                <Badge variant="outline" className="h-5 text-[10px]">
                  {Object.values(doneTasks).filter(Boolean).length}/{tasks.length} done
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => setShowCompleted((v) => !v)}
                >
                  {showCompleted ? <EyeOff className="mr-1.5 h-3 w-3" /> : <Eye className="mr-1.5 h-3 w-3" />}
                  {showCompleted ? 'Hide done' : 'Show done'}
                </Button>
                <Button size="sm" className="h-7 text-xs">
                  + New Task
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {columns.map((column) => {
                const columnTasks = tasks.filter(t => {
                  if (t.status !== column.id) return false
                  if (column.id === 'done' && !showCompleted) return false
                  return true
                })
                return (
                  <Card key={column.id} className="rounded-lg border-border bg-card">
                    <div className="border-b border-border px-3 py-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-foreground">
                          {column.label}
                        </h3>
                        <Badge variant="outline" className="h-5 text-[10px]">
                          {columnTasks.length}
                        </Badge>
                      </div>
                    </div>

                    <div className="space-y-2 p-3">
                      {columnTasks.map((task) => {
                        const isDone = !!doneTasks[task.id]
                        return (
                          <Card
                            key={task.id}
                            className={cn(
                              "rounded border-border bg-card p-3 transition-colors motion-reduce:transition-none hover:border-primary/40",
                              isDone && "opacity-60"
                            )}
                          >
                            <div className="mb-2 flex items-start gap-2">
                              <div
                                className="pt-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Checkbox.Root
                                  checked={isDone}
                                  onCheckedChange={() => toggleTask(task.id)}
                                />
                              </div>
                              <div
                                className="flex-1 cursor-pointer"
                                onClick={() => openTask(task)}
                              >
                                <p className={cn(
                                  "text-xs font-medium text-foreground",
                                  isDone && "line-through"
                                )}>
                                  {task.title}
                                </p>
                              </div>
                              {task.assignee && (
                                <Avatar className="h-5 w-5">
                                  <AvatarFallback className="bg-muted text-[9px]">
                                    {agents.find(a => a.id === task.assignee)?.name.slice(0, 2).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                              )}
                            </div>

                            <div
                              className="flex cursor-pointer items-center justify-between"
                              onClick={() => openTask(task)}
                            >
                              <Badge variant="outline" className={cn("h-4 text-[9px]", getPriorityColor(task.priority))}>
                                {task.priority.toUpperCase()}
                              </Badge>
                              {task.assignee && (
                                <span className="text-[10px] text-muted-foreground">
                                  @{agents.find(a => a.id === task.assignee)?.name}
                                </span>
                              )}
                            </div>
                          </Card>
                        )
                      })}
                      {columnTasks.length === 0 && (
                        <p className="py-4 text-center text-[10px] text-muted-foreground">
                          No tasks
                        </p>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          </section>

        </div>
      </main>
    </div>
  )
}
