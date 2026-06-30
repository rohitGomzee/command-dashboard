'use client'

/**
 * ChatBox - Floating AI chat widget for the dashboard
 *
 * Routes messages to OpenClaw specialist bots (Hansal / Rahul / Elena).
 * The user picks the agent per-session via a dropdown next to the input.
 * NOT routed to the "main" agent (No one) — that conversation lives in
 * OpenClaw webchat directly.
 *
 * Features:
 * - Agent picker dropdown (Hansal / Rahul / Elena), default Hansal
 * - Per-agent localStorage history (separate conversations per agent)
 * - Per-agent session keys on the backend
 * - Collapsed/expanded toggle (floating button in bottom-right)
 * - Polls /api/chat every 30s to pull in new messages for the active agent
 */

import { useEffect, useRef, useState } from 'react'
import { MessageCircle, X, Send, RefreshCw, AlertCircle, Loader2, Check, CheckCheck, ChevronDown } from 'lucide-react'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  status?: 'sending' | 'sent' | 'error'
  durationMs?: number
}

type AgentId = 'hansal' | 'rahul' | 'elena'

const AGENTS: Record<AgentId, { name: string; role: string; emoji: string }> = {
  hansal: { name: 'Hansal', role: 'trading analyst · NIFTY/BANKNIFTY', emoji: '📈' },
  rahul:  { name: 'Rahul',  role: 'crypto analyst · BTCUSD',            emoji: '🟧' },
  elena:  { name: 'Elena',  role: 'social & hospitality · Instagram/Airbnb', emoji: '✨' },
}

const DEFAULT_AGENT: AgentId = 'hansal'
const STORAGE_KEY_PREFIX = 'dashboard:chat:messages:v1:'
const ACTIVE_AGENT_KEY = 'dashboard:chat:active-agent:v1'

function storageKey(agent: AgentId): string {
  return STORAGE_KEY_PREFIX + agent
}
function sessionKeyFor(agent: AgentId): string {
  return `agent:${agent}:dashboard-chat`
}

export function ChatBox() {
  const [open, setOpen] = useState(false)
  const [activeAgent, setActiveAgent] = useState<AgentId>(DEFAULT_AGENT)
  const [agentPickerOpen, setAgentPickerOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [agentOnline, setAgentOnline] = useState<boolean | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  // Load active agent from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_AGENT_KEY) as AgentId | null
      if (saved && saved in AGENTS) setActiveAgent(saved)
    } catch {}
  }, [])

  // When active agent changes: load that agent's history (or empty)
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_AGENT_KEY, activeAgent)
    } catch {}
    try {
      const stored = localStorage.getItem(storageKey(activeAgent))
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) setMessages(parsed)
        else setMessages([])
      } else {
        setMessages([])
      }
    } catch { setMessages([]) }
  }, [activeAgent])

  // Persist to localStorage on change (per agent)
  useEffect(() => {
    try {
      // Keep last 200 messages to avoid localStorage bloat
      const trimmed = messages.slice(-200)
      localStorage.setItem(storageKey(activeAgent), JSON.stringify(trimmed))
    } catch {}
  }, [messages, activeAgent])

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, open])

  // Poll for new messages from other sessions for the active agent
  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function poll() {
      try {
        const res = await fetch(`/api/chat?agent=${activeAgent}`, { cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          const newMessages: ChatMessage[] = (data.messages || []).map((m: any) => ({
            id: `s-${m.timestamp}-${Math.random().toString(36).slice(2, 8)}`,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp,
            status: 'sent',
          }))
          // Merge: server is source of truth for older messages; keep any local messages with status: 'sending' or 'error'
          setMessages((prev) => {
            const localOnly = prev.filter((m) => m.status === 'sending' || m.status === 'error')
            const merged = [...newMessages, ...localOnly]
            // Dedupe by content + role + timestamp (within 5s)
            const seen = new Set<string>()
            return merged.filter((m) => {
              const key = `${m.role}:${m.content.slice(0, 80)}:${m.timestamp}`
              if (seen.has(key)) return false
              seen.add(key)
              return true
            }).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
          })
          setAgentOnline(true)
        }
      } catch (err) {
        setAgentOnline(false)
      }
    }
    poll()
    const interval = setInterval(poll, 30_000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [open, activeAgent])

  // Also fetch once on open
  useEffect(() => {
    if (open) {
      fetch(`/api/chat?agent=${activeAgent}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (data.messages) {
            const serverMessages: ChatMessage[] = data.messages.map((m: any) => ({
              id: `s-${m.timestamp}-${Math.random().toString(36).slice(2, 8)}`,
              role: m.role,
              content: m.content,
              timestamp: m.timestamp,
              status: 'sent',
            }))
            setMessages((prev) => {
              // Merge: avoid duplicating existing local messages
              const existingKeys = new Set(prev.map((m) => `${m.role}:${m.content.slice(0, 80)}:${m.timestamp}`))
              const newOnly = serverMessages.filter((m) => {
                const key = `${m.role}:${m.content.slice(0, 80)}:${m.timestamp}`
                return !existingKeys.has(key)
              })
              return [...prev, ...newOnly].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
            })
            setAgentOnline(true)
          }
        })
        .catch(() => setAgentOnline(false))
    }
  }, [open, activeAgent])

  async function sendMessage() {
    const trimmed = input.trim()
    if (!trimmed || sending) return

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
      status: 'sending',
    }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setSending(true)
    setError(null)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, sessionKey: sessionKeyFor(activeAgent), agent: activeAgent }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `HTTP ${res.status}`)
      }
      const data = await res.json()
      // Mark user message as sent
      setMessages((prev) => prev.map((m) => m.id === userMessage.id ? { ...m, status: 'sent' } : m))
      // Add assistant reply
      if (data.assistantMessage) {
        setMessages((prev) => [...prev, {
          id: `a-${data.assistantMessage.timestamp}-${Math.random().toString(36).slice(2, 8)}`,
          role: 'assistant',
          content: data.assistantMessage.content,
          timestamp: data.assistantMessage.timestamp,
          status: 'sent',
          durationMs: data.durationMs,
        }])
      }
    } catch (err: any) {
      setMessages((prev) => prev.map((m) => m.id === userMessage.id ? { ...m, status: 'error' } : m))
      setError(err.message || 'Failed to send message')
    } finally {
      setSending(false)
    }
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  function clearChat() {
    if (confirm(`Clear ${AGENTS[activeAgent].name} chat history? (Server-side history in OpenClaw is not affected.)`)) {
      setMessages([])
      try { localStorage.removeItem(storageKey(activeAgent)) } catch {}
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-primary to-purple-600 text-primary-foreground shadow-2xl transition-transform motion-reduce:transition-none hover:scale-110"
        title={`Chat with ${AGENTS[activeAgent].name}`}
        aria-label="Open chat"
      >
        <MessageCircle className="h-6 w-6" />
        {messages.filter((m) => m.status === 'sending').length > 0 && (
          <span className="absolute -top-1 -right-1 flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-yellow-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-yellow-400" />
          </span>
        )}
      </button>
    )
  }

  const activeMeta = AGENTS[activeAgent]

  return (
    <div className="fixed bottom-6 right-6 z-50 flex h-[600px] w-[420px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-border bg-card shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-primary/20 to-purple-600/20 px-4 py-3 rounded-t-2xl">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-primary to-purple-600">
            <span className="text-sm text-white">{activeMeta.emoji}</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">{activeMeta.name}</p>
            <p className="text-[10px] text-muted-foreground flex items-center gap-1">
              {agentOnline === null ? (
                <span>connecting…</span>
              ) : agentOnline ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-positive" />
                  <span>{activeMeta.role} · online</span>
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
                  <span>{activeMeta.role} · offline</span>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {/* Agent picker */}
          <div className="relative">
            <button
              onClick={() => setAgentPickerOpen((v) => !v)}
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground flex items-center"
              title="Switch agent"
              aria-label="Switch agent"
            >
              <ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${agentPickerOpen ? 'rotate-180' : ''}`} />
            </button>
            {agentPickerOpen && (
              <div className="absolute right-0 top-9 z-10 w-60 rounded-lg border border-border bg-card shadow-xl">
                {(Object.keys(AGENTS) as AgentId[]).map((id) => {
                  const meta = AGENTS[id]
                  return (
                    <button
                      key={id}
                      onClick={() => { setActiveAgent(id); setAgentPickerOpen(false) }}
                      className={`w-full px-3 py-2 text-left text-xs hover:bg-muted flex items-start gap-2 ${id === activeAgent ? 'bg-muted/60' : ''}`}
                    >
                      <span className="text-base leading-none mt-0.5">{meta.emoji}</span>
                      <div className="flex-1">
                        <div className="font-semibold text-foreground">{meta.name}</div>
                        <div className="text-muted-foreground text-[10px]">{meta.role}</div>
                      </div>
                    </button>
                  )
                })}
                <div className="border-t border-border px-3 py-2 text-[9px] text-muted-foreground/80">
                  For No one (Ops Head), use OpenClaw webchat instead.
                </div>
              </div>
            )}
          </div>
          <button
            onClick={clearChat}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Clear local chat"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            onClick={() => setOpen(false)}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Minimize"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
            <MessageCircle className="mb-2 h-8 w-8 opacity-40" />
            <p className="text-xs">Start a conversation with {activeMeta.name}.</p>
            <p className="text-[10px] mt-1 max-w-[280px]">
              {activeMeta.role} · per-agent history · synced every 30s
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                m.role === 'user'
                  ? m.status === 'error'
                    ? 'bg-destructive/20 text-destructive border border-destructive/30'
                    : 'bg-primary text-primary-foreground'
                  : 'bg-muted text-foreground'
              }`}
            >
              <p className="whitespace-pre-wrap break-words text-sm">{m.content}</p>
              <div className={`mt-1 flex items-center gap-1 text-[9px] ${m.role === 'user' ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                {new Date(m.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                {m.role === 'user' && m.status === 'sent' && <CheckCheck className="h-2.5 w-2.5" />}
                {m.role === 'user' && m.status === 'sending' && <Loader2 className="h-2.5 w-2.5 animate-spin motion-reduce:animate-none" />}
                {m.role === 'user' && m.status === 'error' && <AlertCircle className="h-2.5 w-2.5" />}
                {m.role === 'assistant' && m.durationMs && (
                  <span>· {(m.durationMs / 1000).toFixed(1)}s</span>
                )}
              </div>
            </div>
          </div>
        ))}
        {error && (
          <div className="flex justify-center">
            <div className="rounded border border-destructive/30 bg-destructive/10 px-3 py-1 text-xs text-destructive">
              {error}
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-border p-3">
        <div className="flex gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder={`Ask ${activeMeta.name} anything…`}
            rows={1}
            disabled={sending}
            className="flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground focus:border-primary focus:outline-none disabled:opacity-50"
            style={{ maxHeight: '120px' }}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || sending}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            title="Send (Enter)"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-1 text-center text-[9px] text-muted-foreground/70">
          Sending to <strong>{activeMeta.name}</strong> ({activeMeta.role}) · Enter to send · Shift+Enter for newline
        </p>
      </div>
    </div>
  )
}
