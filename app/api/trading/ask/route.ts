/**
 * /api/trading/ask  (POST)
 *
 * Trading chatbot front-door. Rohit asks a question about the market, a
 * stock, a NIFTY/BANKNIFTY strike/spot, options, mutual funds, or investment
 * growth. This route:
 *   1. classifies the intent (rule-based)
 *   2. pulls a grounded data slice from the dashboard's own APIs (localhost)
 *   3. hands the slice + question to the `hansal` OpenClaw agent to compose
 *
 * Hansal answers from the data; it does not fetch. If a slice is empty or
 * the agent is unreachable, we return a graceful fallback rather than 500.
 *
 * Body: { question: string }
 * Returns: { question, intent, answer, sources, ok, latencyMs, fallback }
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  classifyTradingIntent,
  buildTradingContext,
  buildTradingPrompt,
  composeViaAgent,
  shellSafe,
  type TradingIntent,
} from '@/lib/hansal-compose';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 120;

const INTENT_HINTS: Record<TradingIntent, string[]> = {
  'market-overview': ['"how is the market today"', '"nifty/banknifty snapshot"'],
  'stock-specific': ['"RELIANCE share price"', '"what moves TSLA?"'],
  'index-strike-spot': ['"nifty strikes today"', '"banknifty spot + ATM strike"'],
  options: ['"best credit spread now"', '"what is a bull put spread?"'],
  'mutual-fund': ['"best SIP for 5 years?"', '"what is an index fund?"'],
  'investment-growth': ['"how to grow 10k to 1L?"', '"compounding explainer"'],
  'free-chat': ['anything else'],
};

export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const question = String(body?.question || '').trim();
  if (!question) return NextResponse.json({ error: 'question is required' }, { status: 400 });

  const intent = classifyTradingIntent(question);

  try {
    const ctx = await buildTradingContext(intent, question);
    const prompt = buildTradingPrompt(ctx);
    const { ok, text, latencyMs } = await composeViaAgent({
      agent: 'hansal',
      prompt: shellSafe(prompt),
      timeoutSec: 90,
    });

    if (ok && text) {
      return NextResponse.json({
        question, intent, answer: text, sources: ctx.sources,
        ok: true, latencyMs, fallback: false,
      });
    }

    // Agent unreachable / empty — graceful fallback so the UI never blanks.
    return NextResponse.json({
      question, intent,
      answer: `I could not reach the Hansal agent right now (latency ${latencyMs}ms). ` +
        `Your question was classified as "${intent}". I have live data from: ${ctx.sources.join(', ') || 'none'}. ` +
        `Try again in a moment — if this persists, check that the openclaw fleet is running.`,
      sources: ctx.sources, ok: false, latencyMs, fallback: true,
    });
  } catch (err: any) {
    return NextResponse.json(
      { question, intent, error: err?.message || 'trading ask failed', ok: false, fallback: true },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/trading/ask',
    method: 'POST',
    description: 'Trading chatbot. Classifies intent, pulls live data, Hansal composes the answer.',
    schema: { body: { question: 'string' } },
    intents: Object.keys(INTENT_HINTS),
    hints: INTENT_HINTS,
  });
}