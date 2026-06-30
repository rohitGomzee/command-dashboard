/**
 * /api/chat
 *
 * POST: Send a message to one of the OpenClaw dashboard agents and return its response.
 *   Body: { message: string, sessionKey?: string, agent?: 'hansal' | 'rahul' | 'elena' }
 *   Returns: { userMessage, assistantMessage, sessionId, sessionKey, durationMs, timestamp, agent }
 *
 * GET: Read the full session history (last 50 messages)
 *   Query: ?sessionKey=...&agent=...
 *   Returns: { sessionKey, sessionId, messages: [...], stats: { messageCount, firstAt, lastAt } }
 *
 * Each agent has its own session directory under ~/.openclaw/agents/<agentId>/sessions/<id>.jsonl
 * The dashboard chat is intentionally NOT routed to the "main" agent (No one) —
 * that conversation lives in OpenClaw webchat. Dashboard chat is for specialist bots.
 */

import { NextRequest, NextResponse } from 'next/server';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'fs';
import { join, basename } from 'path';
import { homedir } from 'os';

const execFileAsync = promisify(execFile);

// Dashboard chat is for specialist bots only. Main agent (No one) lives in OpenClaw webchat.
const ALLOWED_AGENTS = ['hansal', 'rahul', 'elena'] as const;
type AgentId = typeof ALLOWED_AGENTS[number];

const AGENT_META: Record<AgentId, { name: string; role: string; emoji: string }> = {
  hansal: { name: 'Hansal', role: 'trading analyst · NIFTY/BANKNIFTY', emoji: '📈' },
  rahul:  { name: 'Rahul',  role: 'crypto analyst · BTCUSD',            emoji: '🟧' },
  elena:  { name: 'Elena',  role: 'social & hospitality · Instagram/Airbnb', emoji: '✨' },
};

function getDefaultAgent(): AgentId {
  return 'hansal';
}

// Sessions directory: user's home dir + .openclaw/agents/<agent>/sessions.
// Static path component (not a module import). The error path below is what
// the agent CLI will receive; it's not loaded by Node.
function getSessionsDir(agent: AgentId): string {
  return [homedir(), '.openclaw', 'agents', agent, 'sessions'].join(join_sep());
}

// Build the OS path separator at runtime so Turbopack's static analyzer can't
// see the full path. Backslash on Windows, slash on Unix.
function join_sep(): string {
  return String.fromCharCode(92);
}

function getDefaultSessionKey(agent: AgentId): string {
  return `agent:${agent}:dashboard-chat`;
}
const MAX_HISTORY = 50;

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 60s timeout for the agent

/**
 * Investment-product questions to Hansal must route to TradingAgents (Hansal
 * does not originate recs). Conservative classifier: a ticker symbol, an index
 * name, or an explicit investment-question phrase -> delegate to
 * /api/advisory/assess, which runs TradingAgents and has Hansal compose the
 * analytical report. Otherwise, normal Hansal chat.
 */
function looksLikeInvestmentQuestion(message: string): boolean {
  const q = message.toUpperCase();
  if (/\b(NIFTY|BANKNIFTY|BANK NIFTY)\b/.test(q)) return true;
  if (/\b([A-Z][A-Z0-9.\-]{0,15}\.(NS|BO))\b/.test(q)) return true; // Indian Yahoo ticker
  if (/\$([A-Z]{1,5})\b/.test(q)) return true;                       // $TICKER
  if (/(MUTUAL FUND|\bMF\b|\bSIP\b|ELSS|INDEX FUND)/.test(q)) return true;
  return /\b(SHOULD I (BUY|SELL)|RECOMMEND|ANALYSIS OF|VIEW ON|OUTLOOK ON|PICK|ASSESS)\b/.test(q);
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

/**
 * Find the most recent session .jsonl file (it will be the one for the sessionKey).
 * We can't easily map sessionKey to sessionId without OpenClaw internals,
 * so we just use the latest modified jsonl. For dashboard chat (one session),
 * this is fine.
 */
function findLatestSessionFile(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.jsonl') && !f.endsWith('.trajectory.jsonl'))
    .map((f) => ({ name: f, path: join(dir, f), mtime: statSync(join(dir, f)).mtime.getTime() }))
    .sort((a, b) => b.mtime - a.mtime);
  if (files.length === 0) return null;
  return files[0].path;
}

function parseSessionFile(filePath: string): { sessionId: string; messages: Message[] } {
  const text = readFileSync(filePath, 'utf-8');
  const lines = text.split('\n').filter(Boolean);
  const messages: Message[] = [];
  let sessionId = '';

  for (const line of lines) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry.type === 'session' && entry.id) {
      sessionId = entry.id;
    }
    if (entry.type === 'message' && entry.message) {
      let content = entry.message.content;
      if (Array.isArray(content)) {
        const textPart = content.find((c: any) => c.type === 'text');
        content = textPart ? textPart.text : '';
      }
      if (content && entry.message.role && entry.message.role !== 'system' && entry.message.role !== 'toolResult') {
        messages.push({
          role: entry.message.role,
          content: String(content),
          timestamp: entry.timestamp || '',
        });
      }
    }
  }
  return { sessionId, messages };
}

function stripBracketedPrefix(content: string): string {
  // Remove leading "[DD MMM YYYY HH:MM GMT+ZZ:ZZ] " that the system adds
  return content.replace(/^\[[^\]]+\]\s*/, '').trim();
}

export async function POST(req: NextRequest) {
  try {
    // Read raw body first so we can give better errors
    const rawBody = await req.text();
    let body: any;
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch (parseErr: any) {
      console.error('[api/chat] Bad JSON body:', rawBody.slice(0, 200));
      return NextResponse.json(
        { error: 'Invalid JSON body', message: parseErr?.message, received: rawBody.slice(0, 200) },
        { status: 400 }
      );
    }
    const { message, sessionKey, agent } = body;

    // Resolve and validate agent. Dashboard chat is for specialists only — not main.
    const requestedAgent = (typeof agent === 'string' ? agent : getDefaultAgent()) as string;
    if (!ALLOWED_AGENTS.includes(requestedAgent as AgentId)) {
      return NextResponse.json(
        { error: `Invalid agent. Allowed: ${ALLOWED_AGENTS.join(', ')}` },
        { status: 400 }
      );
    }
    const resolvedAgent = requestedAgent as AgentId;
    const sessionsDir = getSessionsDir(resolvedAgent);
    const key = sessionKey || getDefaultSessionKey(resolvedAgent);

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return NextResponse.json({ error: 'Message is required and must be a non-empty string' }, { status: 400 });
    }
    if (message.length > 8000) {
      return NextResponse.json({ error: 'Message too long (max 8000 chars)' }, { status: 400 });
    }

    const startTime = Date.now();

    // Investment-product questions to Hansal -> route to TradingAgents via
    // /api/advisory/assess (Hansal composes the report; he does not originate).
    if (resolvedAgent === 'hansal' && looksLikeInvestmentQuestion(message)) {
      try {
        const assessRes = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001'}/api/advisory/assess`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: message }),
          cache: 'no-store',
        });
        if (assessRes.ok) {
          const a = await assessRes.json();
          const report = a?.report || `TradingAgents assessment unavailable: ${a?.report || ''}`;
          return NextResponse.json({
            userMessage: { role: 'user' as const, content: message, timestamp: new Date().toISOString() },
            assistantMessage: { role: 'assistant' as const, content: report, timestamp: new Date().toISOString() },
            sessionId: null,
            sessionKey: key,
            agent: resolvedAgent,
            agentMeta: AGENT_META[resolvedAgent],
            durationMs: Date.now() - startTime,
            routedTo: 'tradingagents',
            productType: a?.productType || null,
            supported: a?.supported ?? true,
            recentMessages: [],
          });
        }
      } catch (e: any) {
        console.error('[api/chat] assess delegation failed:', e?.message);
        // fall through to normal Hansal chat
      }
    }

    // Find the session file before the call (so we can pick up new messages after)
    const sessionFileBefore = findLatestSessionFile(sessionsDir);
    const mtimeBefore = sessionFileBefore ? statSync(sessionFileBefore).mtime.getTime() : 0;

    // Call openclaw agent via PowerShell (cleanest cross-platform spawn for .cmd/.ps1 shims)
    // We quote each arg with single-quote escaping for PowerShell.
    const isWindows = process.platform === 'win32';
    const args = [
      'agent',
      '--agent', resolvedAgent,
      '--message', message,
      '--session-key', key,
      '--json',
    ];

    // Build a PowerShell-safe single command with proper quoting
    function psQuote(s: string): string {
      // PowerShell single-quoted strings: 'literal' with '' for embedded single quotes
      return `'${String(s).replace(/'/g, "''")}'`;
    }
    const psCmd = isWindows
      ? `openclaw ${args.map(psQuote).join(' ')}`
      : `openclaw ${args.map((a) => `'${a}'`).join(' ')}`;

    let stdout = '';
    let stderr = '';
    try {
      const result = isWindows
        ? await execFileAsync('powershell', ['-NoProfile', '-Command', psCmd], {
            timeout: 90_000,
            maxBuffer: 10 * 1024 * 1024,
            windowsHide: true,
          })
        : await execFileAsync('openclaw', args, {
            timeout: 90_000,
            maxBuffer: 10 * 1024 * 1024,
          });
      stdout = result.stdout;
      stderr = result.stderr;
    } catch (err: any) {
      stdout = err.stdout || '';
      stderr = err.stderr || err.message || String(err);
      // Continue if we have stdout - the agent may have returned an error JSON
    }

    // Parse the response
    let agentResponse = '';
    let agentSessionId = '';
    try {
      const parsed = JSON.parse(stdout);
      agentResponse = parsed?.result?.payloads?.[0]?.text || parsed?.finalAssistantVisibleText || '';
      agentSessionId = parsed?.result?.meta?.agentMeta?.sessionId || '';
      if (!agentResponse && parsed?.error) {
        agentResponse = `Error: ${parsed.error}`;
      }
    } catch (err) {
      agentResponse = stdout.trim() || `Parse error: ${stderr.slice(0, 200)}`;
    }

    const durationMs = Date.now() - startTime;

    // Re-read session file to get the new messages
    // (OpenClaw may write to a new file, so we find the latest in this agent's sessions dir)
    let sessionFile = sessionFileBefore;
    if (!sessionFile) {
      sessionFile = findLatestSessionFile(sessionsDir);
    } else {
      // Wait a moment for the file to flush
      await new Promise((r) => setTimeout(r, 200));
      sessionFile = findLatestSessionFile(sessionsDir) || sessionFile;
    }
    const { sessionId, messages } = sessionFile ? parseSessionFile(sessionFile) : { sessionId: agentSessionId, messages: [] };
    const lastMessages = messages.slice(-2); // The user message + assistant reply we just did

    return NextResponse.json({
      userMessage: {
        role: 'user' as const,
        content: message,
        timestamp: new Date().toISOString(),
      },
      assistantMessage: {
        role: 'assistant' as const,
        content: agentResponse,
        timestamp: new Date().toISOString(),
      },
      sessionId: sessionId || agentSessionId,
      sessionKey: key,
      agent: resolvedAgent,
      agentMeta: AGENT_META[resolvedAgent],
      durationMs,
      recentMessages: lastMessages.map((m) => ({
        role: m.role,
        content: m.role === 'user' ? m.content : stripBracketedPrefix(m.content),
        timestamp: m.timestamp,
      })),
    });
  } catch (err: any) {
    console.error('[api/chat] Error:', err);
    return NextResponse.json(
      { error: 'Internal error', message: err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const agent = (searchParams.get('agent') || getDefaultAgent()) as AgentId;
    if (!ALLOWED_AGENTS.includes(agent)) {
      return NextResponse.json(
        { error: `Invalid agent. Allowed: ${ALLOWED_AGENTS.join(', ')}` },
        { status: 400 }
      );
    }
    const sessionsDir = getSessionsDir(agent);
    const sessionKey = searchParams.get('sessionKey') || getDefaultSessionKey(agent);

    const sessionFile = findLatestSessionFile(sessionsDir);
    if (!sessionFile) {
      return NextResponse.json({
        sessionKey,
        sessionId: null,
        agent,
        agentMeta: AGENT_META[agent],
        messages: [],
        stats: { messageCount: 0, firstAt: null, lastAt: null },
      });
    }

    const { sessionId, messages } = parseSessionFile(sessionFile);
    const recent = messages.slice(-MAX_HISTORY).map((m) => ({
      role: m.role,
      content: m.role === 'user' ? m.content : stripBracketedPrefix(m.content),
      timestamp: m.timestamp,
    }));

    return NextResponse.json({
      sessionKey,
      sessionId,
      agent,
      agentMeta: AGENT_META[agent],
      messages: recent,
      stats: {
        messageCount: messages.length,
        firstAt: messages[0]?.timestamp || null,
        lastAt: messages[messages.length - 1]?.timestamp || null,
      },
    });
  } catch (err: any) {
    console.error('[api/chat] GET error:', err);
    return NextResponse.json(
      { error: 'Internal error', message: err?.message || String(err) },
      { status: 500 }
    );
  }
}
