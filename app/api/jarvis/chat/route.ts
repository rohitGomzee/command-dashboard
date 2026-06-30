import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Same REST fallback used by /api/chat (dashboard chat) —
// JARVIS uses this when WebSocket to gateway (18789) is unavailable.
const ALLOWED_AGENTS = ['main', 'hansal', 'khaleesi', 'elena', 'rahul'] as const;
type AgentId = typeof ALLOWED_AGENTS[number];

interface ChatRequest {
  message: string;
  agent: AgentId;
  sessionKey?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body: ChatRequest = await req.json();

    if (!body.message || typeof body.message !== 'string') {
      return NextResponse.json({ error: 'message required' }, { status: 400 });
    }

    if (!ALLOWED_AGENTS.includes(body.agent)) {
      return NextResponse.json(
        { error: `Invalid agent. Allowed: ${ALLOWED_AGENTS.join(', ')}` },
        { status: 400 }
      );
    }

    const sessionKey = body.sessionKey || `jarvis:${body.agent}`;
    const startTime = Date.now();

    // Build PowerShell-safe command with single-quote escaping
    const psQuote = (s: string) => `'${String(s).replace(/'/g, "''")}'`;
    const args = [
      'agent',
      '--agent', body.agent,
      '--message', body.message,
      '--session-key', sessionKey,
      '--json',
    ];
    const psCmd = `openclaw ${args.map(psQuote).join(' ')}`;

    let stdout = '';
    let stderr = '';
    try {
      const result = await execFileAsync(
        'powershell',
        ['-NoProfile', '-Command', psCmd],
        { timeout: 90_000, maxBuffer: 10 * 1024 * 1024, windowsHide: true }
      );
      stdout = result.stdout;
      stderr = result.stderr;
    } catch (err: any) {
      stdout = err.stdout || '';
      stderr = err.stderr || err.message || String(err);
    }

    let agentText = '';
    let agentSessionId = '';
    try {
      const parsed = JSON.parse(stdout);
      agentText = parsed?.result?.payloads?.[0]?.text || parsed?.finalAssistantVisibleText || '';
      agentSessionId = parsed?.result?.meta?.agentMeta?.sessionId || '';
      if (!agentText && parsed?.error) {
        agentText = `Error: ${parsed.error}`;
      }
    } catch {
      agentText = stdout.trim() || `Parse error: ${stderr.slice(0, 200)}`;
    }

    const durationMs = Date.now() - startTime;

    return NextResponse.json({
      assistantMessage: {
        role: 'assistant',
        content: agentText,
        timestamp: new Date().toISOString(),
      },
      agent: body.agent,
      sessionId: agentSessionId,
      sessionKey,
      durationMs,
    });
  } catch (e: any) {
    console.error('[jarvis/chat] error:', e);
    return NextResponse.json({ error: e?.message || 'chat failed' }, { status: 500 });
  }
}
