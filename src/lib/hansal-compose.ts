/**
 * hansal-compose.ts — shared LLM-composition helpers for the trading chatbot.
 *
 * Pattern (same orchestrator shape as /api/invexy/ask):
 *   1. classify intent (rule-based, no extra LLM hop)
 *   2. pull a grounded data slice from the dashboard's own APIs (localhost)
 *   3. hand the slice + question to the OpenClaw `hansal` agent to COMPOSE
 *      the answer. Hansal frames the reply from the data; it does NOT fetch.
 *
 * Grounding rule: the prompt instructs Hansal to use ONLY the provided data
 * for factual claims and to say "I don't have that live" rather than invent.
 * Educational topics (MF / investment-growth) draw on general knowledge but
 * always carry a "not financial advice" note.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const BASE = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';

export type TradingIntent =
  | 'market-overview'
  | 'stock-specific'
  | 'index-strike-spot'
  | 'options'
  | 'mutual-fund'
  | 'investment-growth'
  | 'free-chat';

// ---------------------------------------------------------------------------
// Shell/ascii safety (the prompt transits PowerShell -> openclaw argv; PS 5.1
// mangles large args containing quotes, so we asciiSanitize + strip quotes).
// ---------------------------------------------------------------------------
export function asciiSanitize(s: string): string {
  if (s == null) return '';
  return String(s)
    .replace(/—|–/g, '-')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/•|◦|‣/g, '*')
    .replace(/₹/g, 'Rs')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');
}
export function shellSafe(s: string): string {
  return asciiSanitize(s).replace(/['"]/g, '');
}
function psQuote(s: string): string {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

// ---------------------------------------------------------------------------
// Agent composition (OpenClaw CLI)
// ---------------------------------------------------------------------------
export async function composeViaAgent(opts: {
  agent: string;
  prompt: string;
  timeoutSec?: number;
  sessionKey?: string;
}): Promise<{ ok: boolean; text: string; latencyMs: number }> {
  const timeoutSec = opts.timeoutSec ?? 90;
  const sessionKey = opts.sessionKey || `${opts.agent}:ask-${Date.now().toString(36)}`;
  const args = [
    'agent', '--agent', opts.agent, '--session-key', sessionKey,
    '--message', opts.prompt, '--json', '--timeout', String(timeoutSec),
  ];
  const psCmd = 'openclaw ' + args.map(psQuote).join(' ');
  const t0 = Date.now();
  let stdout = '';
  try {
    const result = await execFileAsync('powershell', ['-NoProfile', '-Command', psCmd], {
      timeout: (timeoutSec + 45) * 1000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    stdout = result.stdout;
  } catch (err: any) {
    stdout = err?.stdout || '';
  }
  let text = '';
  let ok = false;
  try {
    const parsed = JSON.parse(stdout);
    text = parsed?.result?.payloads?.[0]?.text || parsed?.finalAssistantVisibleText || '';
    ok = !!text;
  } catch {
    text = stdout.trim();
    ok = text.length > 0 && !/error/i.test(text.slice(0, 50));
  }
  return { ok, text: asciiSanitize(text), latencyMs: Date.now() - t0 };
}

// ---------------------------------------------------------------------------
// Intent classification (rule-based)
// ---------------------------------------------------------------------------
const TICKER_RE = /\b([A-Z]{2,5})(?:\s|$|[,?.!])/; // crude ALLCAPS token
const KNOWN_TICKERS = new Set([
  'RELIANCE', 'TCS', 'INFY', 'HDFC', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'ITC', 'WIPRO',
  'BHARTI', 'LT', 'AXISBANK', 'KOTAKBANK', 'MARUTI', 'BAJFINANCE', 'ASIANPAINT',
  'AAPL', 'TSLA', 'NVDA', 'MSFT', 'AMZN', 'GOOGL', 'META', 'NFLX', 'JPM', 'GS',
]);

export function classifyTradingIntent(q: string): TradingIntent {
  const ql = q.toLowerCase();
  if (/\b(mutual fund|mutualfunds|\bsip\b|\bnav\b|\bmf\b|amc|lump ?sum|elss|index fund)\b/.test(ql)) return 'mutual-fund';
  if (/\b(option|call option|put option|\bce\b|\bpe\b|premium|credit spread|\boi\b|open interest|\biv\b|implied vol|delta|theta|gamma|iron condor|straddle|strangle)\b/.test(ql)) return 'options';
  if (/\b(strike|spot|atm|itm|otm|expiry|expire|level|support|resistance|nifty \d|banknifty \d)\b/.test(ql)) return 'index-strike-spot';
  // stock-specific: known ticker, or "share"/"stock" + a name
  if (KNOWN_TICKERS.has((q.match(TICKER_RE)?.[1] || '').toUpperCase())) return 'stock-specific';
  if (/\b(share|stock|equity|company|quote|price of)\b/.test(ql) && !/nifty|banknifty|sensex|index/.test(ql)) return 'stock-specific';
  if (/\b(invest|growth|portfolio|wealth|long term|retire|retirement|compounding|how to grow|build wealth|financial goal)\b/.test(ql)) return 'investment-growth';
  if (/\b(market|overview|how is|today|snapshot|sensex|nifty|banknifty|btc|crypto|gain|los)\b/.test(ql)) return 'market-overview';
  return 'free-chat';
}

// ---------------------------------------------------------------------------
// Data slice fetchers (all via localhost, all tolerant of failure)
// ---------------------------------------------------------------------------
async function jget(path: string, timeoutMs = 6000): Promise<any | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface TradingContext {
  intent: TradingIntent;
  question: string;
  text: string; // the assembled data slice for the prompt
  sources: string[]; // which internal endpoints contributed
  asOf: string;
}

/** Fetch the relevant data slice for the intent and format it for Hansal. */
export async function buildTradingContext(intent: TradingIntent, question: string): Promise<TradingContext> {
  const sources: string[] = [];
  const lines: string[] = [];
  const asOf = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';

  // Core bundle — fetched for most intents (cheap, one round trip via Promise.allSettled)
  const always = ['market-overview', 'index-strike-spot', 'options', 'investment-growth', 'stock-specific'].includes(intent);
  if (always || intent === 'free-chat') {
    const [state, paper, realized, indmoney, delta] = await Promise.all([
      jget('/api/trading/state'),
      jget('/api/trading/paper-trading'),
      jget('/api/trading/realized-pnl'),
      jget('/api/market/indmoney?type=indices'),
      jget('/api/market/delta'),
    ]);
    if (state) {
      sources.push('/api/trading/state');
      lines.push(`=== LIVE ACCOUNT / SPOT ===`);
      lines.push(`NIFTY spot: ${state.niftySpot ?? 'n/a'} (${state.niftyChange ?? 0}%)`);
      lines.push(`BANKNIFTY spot: ${state.bankniftySpot ?? 'n/a'} (${state.bankniftyChange ?? 0}%)`);
      lines.push(`Capital: Rs${state.capital ?? 'n/a'} | openPositions: ${state.openPositions ?? 0} | data: ${state.dataSource ?? 'n/a'}`);
    }
    if (indmoney?.indices) {
      sources.push('/api/market/indmoney');
      const vix = indmoney.vix?.lastPrice ?? (indmoney.indices.find((i: any) => i.symbol === 'INDIAVIX')?.lastPrice);
      lines.push(`India VIX: ${vix ?? 'n/a'}`);
    }
    if (delta) {
      sources.push('/api/market/delta');
      lines.push(`BTCUSD: ${delta.price ?? 'n/a'} (${delta.changePercent ?? 0}%)`);
    }
    if (paper) {
      sources.push('/api/trading/paper-trading');
      for (const k of ['nifty', 'banknifty', 'btcusd']) {
        const a = paper[k];
        if (!a) continue;
        lines.push(`${k.toUpperCase()} paper: capital Rs${a.capital?.current ?? 'n/a'} (pnl Rs${a.capital?.pnl ?? 0}, ${a.capital?.pnl_percent ?? 0}%) | ${a.positions?.length ?? 0} open | tradesToday ${a.today_trades?.length ?? 0} | total ${a.total_trades ?? 0} | winRate ${a.win_rate ?? 0}%`);
      }
    }
    if (realized) {
      sources.push('/api/trading/realized-pnl');
      const r = realized;
      lines.push(`Realized PnL: btcusd Rs${r.btcusd ?? 0} | indian-fno Rs${r['indian-fno'] ?? 0} | indian-stocks Rs${r['indian-stocks'] ?? 0} | us-stocks Rs${r['us-stocks'] ?? 0}`);
    }
  }

  // Intent-specific extras
  if (intent === 'index-strike-spot' || intent === 'options') {
    const [strikes, sigN, sigB] = await Promise.all([
      jget('/api/advisory/tauric/strikes'),
      jget('/api/signals/strategies?strategy=credit-nifty'),
      jget('/api/signals/strategies?strategy=credit-bn'),
    ]);
    if (strikes) {
      sources.push('/api/advisory/tauric/strikes');
      lines.push(`=== INDEX STRIKES ===`);
      lines.push(JSON.stringify(strikes).slice(0, 800));
    }
    if (sigN?.results?.['credit-nifty']) {
      sources.push('/api/signals/strategies?strategy=credit-nifty');
      const s = sigN.results['credit-nifty'];
      lines.push(`NIFTY credit signal: ${s.action} | strike ${s.strike ?? 'n/a'} | spread ${s.spreadType ?? 'n/a'} | credit Rs${s.credit ?? s.netCredit ?? 'n/a'} | conf ${(s.confidence * 100).toFixed(0)}% | reason: ${(s.reason || '').slice(0, 120)}`);
    }
    if (sigB?.results?.['credit-bn']) {
      sources.push('/api/signals/strategies?strategy=credit-bn');
      const s = sigB.results['credit-bn'];
      lines.push(`BANKNIFTY credit signal: ${s.action} | strike ${s.strike ?? 'n/a'} | spread ${s.spreadType ?? 'n/a'} | credit Rs${s.credit ?? s.netCredit ?? 'n/a'} | conf ${(s.confidence * 100).toFixed(0)}% | reason: ${(s.reason || '').slice(0, 120)}`);
    }
  }

  if (intent === 'market-overview' || intent === 'stock-specific') {
    const [movers, global] = await Promise.all([
      jget('/api/market/movers'),
      jget('/api/market/global-indices'),
    ]);
    if (movers) {
      sources.push('/api/market/movers');
      lines.push(`=== MOVERS ===`);
      const top = (movers.gainers || movers.topGainers || []).slice(0, 5).map((m: any) => `${m.symbol || m.name} ${(m.pChange || m.changePercent || 0)}%`).join(', ');
      const bot = (movers.losers || movers.topLosers || []).slice(0, 5).map((m: any) => `${m.symbol || m.name} ${(m.pChange || m.changePercent || 0)}%`).join(', ');
      lines.push(`Top gainers: ${top || 'n/a'}`);
      lines.push(`Top losers: ${bot || 'n/a'}`);
    }
    if (global) {
      sources.push('/api/market/global-indices');
      lines.push(`=== GLOBAL ===`);
      lines.push(JSON.stringify(global).slice(0, 400));
    }
  }

  if (intent === 'investment-growth') {
    const bt = await jget('/api/backtest/results');
    if (bt?.latest) {
      sources.push('/api/backtest/results');
      lines.push(`=== BACKTEST LATEST ===`);
      lines.push(`Run: ${bt.latest.runId} @ ${bt.latest.runAt} | best Sharpe: ${bt.latest.summary?.bestBySharpe ?? 'n/a'} | best PnL: ${bt.latest.summary?.bestByPnl ?? 'n/a'}`);
    }
  }

  return { intent, question, text: lines.join('\n'), sources, asOf };
}

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------
export function buildTradingPrompt(ctx: TradingContext): string {
  const educational = ctx.intent === 'mutual-fund' || ctx.intent === 'investment-growth';
  const ticker = (ctx.question.match(TICKER_RE)?.[1] || '').toUpperCase();
  return [
    `[HANSAL TRADING ASSISTANT - ${ctx.asOf}]`,
    `User question: ${ctx.question}`,
    `Intent: ${ctx.intent}${ticker && ticker !== '' ? ` | detected ticker: ${ticker}` : ''}`,
    '',
    'You are Hansal, Rohit\'s trading analyst bot. Answer in a direct, calm,',
    'no-fluff tone. Use ONLY the live data below for factual claims about prices,',
    'positions, signals, and PnL. If the data below does not cover something the',
    'user asked, say "I do not have that live right now" rather than inventing a',
    'number. You MAY explain general concepts (options mechanics, how mutual',
    'funds work, compounding) from knowledge, but never fabricate a specific',
    'price, strike, or quote.',
    educational ? 'Educational topics must end with: "This is educational, not financial advice."' : '',
    '',
    '=== LIVE DATA ===',
    ctx.text || '(no live data available for this intent)',
    '',
    'Reply with the answer only (markdown ok). Keep it under 200 words unless asked for detail.',
  ].filter(Boolean).join('\n');
}