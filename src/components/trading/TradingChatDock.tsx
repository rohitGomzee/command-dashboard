"use client";

/**
 * TradingChatDock — right-rail chat for the Trading Terminal.
 *
 * Posts questions to /api/trading/ask, renders Hansal's grounded answer,
 * shows the detected intent + the internal data sources that fed it.
 * Collapsible so it doesn't eat screen space when not in use.
 */

import { useState, useRef, useEffect } from "react";
import { MessageSquare, X, Send, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocalStorage } from "@/hooks/useLocalStorage";

interface Msg {
  role: "user" | "assistant";
  text: string;
  intent?: string;
  sources?: string[];
  fallback?: boolean;
  at: number;
}

const QUICK_PROMPTS: { label: string; q: string; intent: string }[] = [
  { label: "Market today", q: "How is the market today? NIFTY/BANKNIFTY snapshot.", intent: "market-overview" },
  { label: "NIFTY strikes", q: "What are the key NIFTY strikes today and current spot?", intent: "index-strike-spot" },
  { label: "Credit spread now", q: "What's the best credit spread signal right now for NIFTY and BANKNIFTY?", intent: "options" },
  { label: "My P&L", q: "What's my paper-trading P&L and open positions across NIFTY, BANKNIFTY, BTCUSD?", intent: "market-overview" },
  { label: "SIP for 5yr", q: "Best SIP approach to grow money over 5 years for a beginner?", intent: "mutual-fund" },
  { label: "Explain calls", q: "Explain call and put options simply with an example.", intent: "options" },
];

export function TradingChatDock() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useLocalStorage<Msg[]>("dashboard:trading-chat", []);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Auto-scroll to the latest message when the dock opens or a new msg lands.
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const userMsg: Msg = { role: "user", text: q, at: Date.now() };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/trading/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const j = await res.json();
      const a: Msg = {
        role: "assistant",
        text: j.answer || j.error || "(no answer)",
        intent: j.intent,
        sources: j.sources,
        fallback: !!j.fallback,
        at: Date.now(),
      };
      setMessages((prev) => [...prev, a]);
    } catch (e: any) {
      setMessages((prev) => [...prev, { role: "assistant", text: `Network error: ${e?.message || e}`, fallback: true, at: Date.now() }]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    ask(input);
  }

  return (
    <>
      {/* Toggle button */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Ask Hansal"
        className={cn(
          "fixed right-4 bottom-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full shadow-lg transition-colors",
          open ? "bg-muted text-foreground" : "bg-primary text-primary-foreground hover:bg-primary/80"
        )}
      >
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>

      {/* Dock panel */}
      {open && (
        <div className="fixed right-4 bottom-20 z-40 flex h-[70vh] w-[min(420px,92vw)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          {/* Header */}
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Sparkles className="h-4 w-4 text-primary" />
            <div className="flex-1">
              <p className="font-mono text-sm font-semibold text-foreground">Ask Hansal</p>
              <p className="text-[10px] text-muted-foreground">Trading assistant · grounded in your live data</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick prompts */}
          <div className="flex flex-wrap gap-1.5 border-b border-border px-3 py-2">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p.label}
                onClick={() => ask(p.q)}
                disabled={busy}
                className="rounded-full border border-border bg-muted/30 px-2 py-0.5 text-[10px] text-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.length === 0 && (
              <div className="mt-6 text-center text-xs text-muted-foreground">
                <MessageSquare className="mx-auto h-8 w-8 text-muted-foreground/40" />
                <p className="mt-2">Ask anything about the market, a stock, NIFTY/BANKNIFTY strikes, options, mutual funds, or investment growth.</p>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg px-3 py-2 text-xs",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : m.fallback
                        ? "border border-amber-500/40 bg-amber-500/10 text-foreground"
                        : "border border-border bg-muted/30 text-foreground"
                  )}
                >
                  <div className="whitespace-pre-wrap break-words">{m.text}</div>
                  {m.role === "assistant" && (m.intent || (m.sources && m.sources.length > 0)) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-border/50 pt-1.5 text-[9px] text-muted-foreground">
                      {m.intent && <span className="rounded bg-muted px-1 py-0.5 font-mono">{m.intent}</span>}
                      {m.sources?.map((s) => (
                        <span key={s} className="rounded bg-muted/50 px-1 py-0.5 font-mono">{s.replace('/api/', '')}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" /> Hansal is thinking…
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-border p-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about market, stock, strikes, options…"
              className="flex-1 rounded border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="inline-flex h-7 w-7 items-center justify-center rounded bg-primary text-primary-foreground disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}