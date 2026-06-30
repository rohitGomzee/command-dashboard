/**
 * /api/advisory/assess  (POST)
 *
 * The Hansal -> TradingAgents front-door. Hansal does NOT originate
 * investment recommendations; he routes such requests to TradingAgents and
 * returns their analytical report (with his regime/playbook/risk overlay).
 *
 * Body:
 *   { question: string, ticker?: string, productType?: 'equity'|'index'|'mf'|'other' }
 *
 * Flow:
 *   1. Classify the question (equity / index / mf / other) if not given.
 *   2. TradingAgents assessment:
 *      - equity  -> spawn run.py (single ticker, analysts market+news+fundamentals)
 *      - index   -> load today's brief from index-strikes-latest.json (fast path);
 *                   if none for today, spawn index-brief.py (slow). Then
 *                   POST the brief to /api/advisory/tauric/strikes/compute for
 *                   deterministic strikes + advisory gate veto.
 *      - mf/other -> TradingAgents models equities/indices only; return an
 *                   honest "not supported yet" (no fabricated rec).
 *   3. Hansal COMPOSES the analytical report from the assessment (+ strikes +
 *      gate for index) via `openclaw agent --agent hansal`. He does not invent
 *      a thesis or strikes.
 *   4. Return { productType, supported, assessment, strikes?, gate?, report }.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const VENV_PYTHON = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\tauric-advisor\\.venv\\Scripts\\python.exe';
const RUN_PY = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\tauric-advisor\\run.py';
const INDEX_BRIEF = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\tauric-advisor\\index-brief.py';
const AUDIT_DIR = 'C:\\Users\\Rohit\\.openclaw\\workspace\\unified-dashboard\\data\\advisory\\tauric';
const STRIKES_LATEST = join(AUDIT_DIR, 'index-strikes-latest.json');
const OLLAMA_URL = 'http://localhost:11434/v1';
const DEFAULT_LLM = 'gemma4:31b-cloud';
const BASE = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';

const RUN_PY_TIMEOUT_MS = 7 * 60 * 1000;     // single-ticker deep-dive
const INDEX_BRIEF_TIMEOUT_MS = 16 * 60 * 1000; // both indices (matches index-strikes.mjs)
const HANSAL_TIMEOUT_MS = 6 * 60 * 1000;

// --------------------------------------------------------------------------- helpers

function todayIstDate(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 3600 * 1000;
  const istDate = new Date(istMs);
  return (
    `${istDate.getUTCFullYear()}-` +
    `${String(istDate.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(istDate.getUTCDate()).padStart(2, '0')}`
  );
}

function psQuote(s: string): string {
  return `'${String(s).replace(/'/g, "''")}'`;
}

/** Extract a likely Yahoo ticker from a free-text question. */
function extractTicker(question: string): string | null {
  const q = question.toUpperCase();
  // Explicit Yahoo suffix.
  const m = q.match(/\b([A-Z][A-Z0-9.\-]{0,15}\.(NS|BO))\b/);
  if (m) return m[1];
  // Common Indian names -> Yahoo ticker.
  const nameMap: Record<string, string> = {
    RELIANCE: 'RELIANCE.NS', HDFC: 'HDFCBANK.NS', 'HDFC BANK': 'HDFCBANK.NS', HDFCBANK: 'HDFCBANK.NS',
    INFY: 'INFY.NS', INFOSYS: 'INFY.NS', TCS: 'TCS.NS', ICICI: 'ICICIBANK.NS', 'ICICI BANK': 'ICICIBANK.NS',
    SBI: 'SBIN.NS', AXIS: 'AXISBANK.NS', 'AXIS BANK': 'AXISBANK.NS', ITC: 'ITC.NS',
    BAJAJ: 'BAJFINANCE.NS', 'TATA MOTORS': 'TATAMOTORS.NS', TATAMOTORS: 'TATAMOTORS.NS',
    WIPRO: 'WIPRO.NS', HCL: 'HCLTECH.NS', 'ADANI': 'ADANIENT.NS',
  };
  for (const k of Object.keys(nameMap)) {
    if (q.includes(k)) return nameMap[k];
  }
  // US tickers: bare 1-5 upper letter token preceded by $ or "ticker X".
  const us = q.match(/\b\$([A-Z]{1,5})\b/) || q.match(/TICKER\s+([A-Z]{1,5})\b/);
  if (us) return us[1];
  return null;
}

function classify(question: string, ticker?: string, productType?: string): { type: 'equity' | 'index' | 'mf' | 'other'; ticker: string | null } {
  if (productType && ['equity', 'index', 'mf', 'other'].includes(productType)) {
    if (productType === 'index') return { type: 'index', ticker: null };
    if (productType === 'mf') return { type: 'mf', ticker: null };
    if (productType === 'other') return { type: 'other', ticker: null };
  }
  const q = question.toUpperCase();
  if (q.includes('NIFTY') || q.includes('BANKNIFTY') || q.includes('BANK NIFTY') || q.includes('INDEX')) {
    return { type: 'index', ticker: null };
  }
  if (/(mutual fund|\bMF\b|\bSIP\b|ELSS|index fund)/.test(q)) {
    return { type: 'mf', ticker: null };
  }
  const t = (ticker && ticker.trim()) ? ticker.trim().toUpperCase() : extractTicker(question);
  if (t) return { type: 'equity', ticker: t };
  // Crypto?
  if (q.includes('BTC') || q.includes('BITCOIN') || q.includes('ETH') || q.includes('ETHEREUM')) {
    return { type: 'equity', ticker: q.includes('ETH') ? 'ETHUSD' : 'BTCUSD' };
  }
  return { type: 'other', ticker: null };
}

// --------------------------------------------------------------------------- TradingAgents: equity (run.py)

function runAdvisor(ticker: string): Promise<any> {
  return new Promise((resolve) => {
    const assetType = ticker === 'BTCUSD' || ticker === 'ETHUSD' ? 'crypto' : 'stock';
    const yhTicker = ticker === 'BTCUSD' ? 'BTC-USD' : ticker === 'ETHUSD' ? 'ETH-USD' : ticker;
    const child = spawn(VENV_PYTHON, [RUN_PY], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let killed = false;
    const killTimer = setTimeout(() => {
      killed = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ ok: false, error: `run.py timeout after ${RUN_PY_TIMEOUT_MS}ms` });
    }, RUN_PY_TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => { clearTimeout(killTimer); if (!killed) resolve({ ok: false, error: err.message }); });
    child.on('close', (code) => {
      clearTimeout(killTimer);
      if (killed) return;
      if (code !== 0) {
        console.error(`[assess] run.py exit ${code} stderr: ${stderr.slice(0, 600)}`);
        resolve({ ok: false, error: `run.py exited ${code}` });
        return;
      }
      try {
        const data = JSON.parse(stdout.trim().split('\n')[0]);
        resolve({ ok: !!data?.ok, data });
      } catch (e: any) {
        resolve({ ok: false, error: `run.py JSON parse: ${e?.message}` });
      }
    });
    child.stdin.write(JSON.stringify({
      ticker: yhTicker,
      trade_date: todayIstDate(),
      asset_type: assetType,
      analysts: ['market', 'news', 'fundamentals'],
      deep_think_llm: DEFAULT_LLM,
      quick_think_llm: DEFAULT_LLM,
      backend_url: OLLAMA_URL,
      audit_dir: AUDIT_DIR,
    }));
    child.stdin.end();
  });
}

// --------------------------------------------------------------------------- TradingAgents: index (index-brief.py)

function runIndexBrief(): Promise<any> {
  return new Promise((resolve) => {
    const child = spawn(VENV_PYTHON, ['-u', INDEX_BRIEF], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let killed = false;
    const killTimer = setTimeout(() => {
      killed = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ ok: false, error: `index-brief timeout after ${INDEX_BRIEF_TIMEOUT_MS}ms` });
    }, INDEX_BRIEF_TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => { clearTimeout(killTimer); if (!killed) resolve({ ok: false, error: err.message }); });
    child.on('close', (code) => {
      clearTimeout(killTimer);
      if (killed) return;
      if (code !== 0) {
        console.error(`[assess] index-brief exit ${code} stderr: ${stderr.slice(0, 600)}`);
        resolve({ ok: false, error: `index-brief exited ${code}` });
        return;
      }
      for (const line of stdout.split('\n')) {
        const t = line.trim();
        if (t.startsWith('{')) {
          try { resolve({ ok: true, data: JSON.parse(t) }); return; } catch {}
        }
      }
      resolve({ ok: false, error: 'index-brief: no JSON line on stdout' });
    });
    child.stdin.end();
  });
}

/** Load today's brief from index-strikes-latest.json (fast path). */
function loadTodayBrief(): any | null {
  try {
    if (!existsSync(STRIKES_LATEST)) return null;
    const j = JSON.parse(readFileSync(STRIKES_LATEST, 'utf8'));
    if (j && j.date === todayIstDate() && j.slots && j.slots.length) {
      const slot = j.slots[j.slots.length - 1];
      if (slot.ok && slot.indices) return { ok: true, data: { indices: slot.indices, trade_date: j.date, model: j.model } };
    }
  } catch {}
  return null;
}

/** POST the brief to the deterministic strikes/compute route. */
async function computeStrikesFromBrief(briefIndices: any, slot: string | null): Promise<any> {
  try {
    const res = await fetch(`${BASE}/api/advisory/tauric/strikes/compute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brief: briefIndices, slot }),
      cache: 'no-store',
    });
    if (res.ok) return await res.json();
  } catch (err) {
    console.error('[assess] strikes/compute failed:', err);
  }
  return null;
}

// --------------------------------------------------------------------------- Hansal composes the report

async function hansalCompose(prompt: string): Promise<{ ok: boolean; text: string; latencyMs: number }> {
  const sessionKey = `advisory:assess-${todayIstDate()}-${Date.now().toString(36)}`;
  const args = ['agent', '--agent', 'hansal', '--session-key', sessionKey, '--message', prompt, '--json', '--timeout', String(Math.floor(HANSAL_TIMEOUT_MS / 1000))];
  const psCmd = `openclaw ${args.map(psQuote).join(' ')}`;
  const t0 = Date.now();
  let stdout = '';
  try {
    const result = await execFileAsync('powershell', ['-NoProfile', '-Command', psCmd], {
      timeout: HANSAL_TIMEOUT_MS + 30_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    stdout = result.stdout;
  } catch (err: any) {
    stdout = err.stdout || '';
  }
  let text = '';
  try {
    const parsed = JSON.parse(stdout);
    text = parsed?.result?.payloads?.[0]?.text || parsed?.finalAssistantVisibleText || '';
  } catch {
    text = stdout.trim();
  }
  // ASCII sanitize (the report may transit cmd argv downstream)
  text = text.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '');
  return { ok: text.length > 0, text, latencyMs: Date.now() - t0 };
}

// --------------------------------------------------------------------------- prompt builders

function buildEquityPrompt(question: string, ticker: string, assessment: any): string {
  const a = assessment || {};
  const tp = a.trade_plan || {};
  return [
    `[EQUITY ASSESSMENT REQUEST]`,
    `Question: ${question}`,
    `Ticker: ${ticker}`,
    '',
    'Below is TradingAgents\' multi-agent assessment (market + news + fundamentals analysts,',
    'bull/bear debate, trader, portfolio manager). COMPOSE the analytical report for Rohit.',
    'Restate TradingAgents\' thesis, rating, entry/SL/target, and the key factor. Add your',
    'regime/risk overlay as a caveat (position sizing, hard risk rules). Do NOT add a new',
    'buy/sell call beyond TradingAgents\' rating. Do NOT call external tools.',
    '',
    `=== TRADINGAGENTS ASSESSMENT ===`,
    `Rating: ${a.rating_5tier || a.decision || '-'}`,
    `Direction: ${a.direction || '-'} (conf ${a.confidence ?? '-'})`,
    `Trade plan: entry ${tp.entry ?? '-'} / SL ${tp.stop_loss ?? '-'} / target ${tp.target ?? '-'} / tf ${tp.timeframe ?? '-'}`,
    `Key factors: ${(tp.factors || []).slice(0, 4).join('; ') || '-'}`,
    `PM decision: ${(a.reports?.pm_decision || '').slice(0, 1200)}`,
    '',
    'Reply with the analytical report only. Paper-only advisory.',
  ].join('\n');
}

function buildIndexPrompt(question: string, brief: any, computed: any): string {
  const idx = (brief && brief.indices) || {};
  const comp = (computed && computed.indices) || {};
  const fmt = (label: string) => {
    const b = idx[label];
    const c = comp[label];
    const g = c?.gate || {};
    const s = c?.strikes;
    const lines = [`  ${label}:`];
    if (b && b.ok) {
      lines.push(`    thesis: ${b.direction} (${b.rating}, conf ${b.confidence}); entry ${b.entry} / SL ${b.stop_loss} / target ${b.target}`);
    } else {
      lines.push(`    thesis: unavailable`);
    }
    if (g.decision === 'ENTRY' && s) {
      lines.push(`    ENTRY (regime ${g.regime}, PB ${g.playbook}): ${s.spreadType} ${s.shortStrike}/${s.longStrike} exp ${s.expiryDate}; credit Rs${s.netCredit} / max loss Rs${s.maxLoss} / ${s.lotCount} lot`);
    } else {
      lines.push(`    VETO: ${g.reason || 'no setup'}`);
    }
    return lines.join('\n');
  };
  return [
    `[INDEX ASSESSMENT REQUEST]`,
    `Question: ${question}`,
    '',
    'Below are TradingAgents\' directional theses + the computed 0.45-delta credit-spread',
    'strikes + the signal-gate decision. COMPOSE the analytical report for Rohit. Restate',
    'TradingAgents\' thesis per index; if ENTRY, report the computed strikes as given and',
    'add one line on risk (max loss, invalidating level); if VETO, state the reason. Do NOT',
    'invent or alter strikes; do NOT add a buy/sell call beyond TradingAgents\' direction.',
    'Do NOT call external tools.',
    '',
    `=== TRADINGAGENTS THESIS + COMPUTED STRIKES + GATE ===`,
    fmt('NIFTY'),
    '',
    fmt('BANKNIFTY'),
    '',
    'Reply with the analytical report only. Paper-only advisory.',
  ].join('\n');
}

// --------------------------------------------------------------------------- route

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const question = String(body?.question || '').trim();
  if (!question) return NextResponse.json({ error: 'question is required' }, { status: 400 });

  const { type, ticker } = classify(question, body?.ticker, body?.productType);

  // MF / other: TradingAgents doesn't model these. Honest no-op.
  if (type === 'mf' || type === 'other') {
    const report = `TradingAgents models equities and indices only. I cannot assess ${type === 'mf' ? 'mutual funds' : 'this product category'} yet — routing you an honest "not supported" rather than a fabricated recommendation. (Hansal, per the delegation rule: no origination.)`;
    return NextResponse.json({ productType: type, supported: false, assessment: null, report });
  }

  if (type === 'equity') {
    const tk = ticker || '';
    if (!tk) return NextResponse.json({ productType: 'equity', supported: false, assessment: null, report: 'No ticker could be resolved from the question.' });
    const result = await runAdvisor(tk);
    if (!result.ok || !result.data?.ok) {
      return NextResponse.json({ productType: 'equity', supported: true, assessment: null, report: `TradingAgents assessment failed: ${result.error || result.data?.error || 'unknown'}` });
    }
    const assessment = result.data;
    const { ok, text, latencyMs } = await hansalCompose(buildEquityPrompt(question, tk, assessment));
    return NextResponse.json({ productType: 'equity', supported: true, ticker: tk, assessment, report: text, hansal_ok: ok, hansal_latency_ms: latencyMs });
  }

  // index
  let brief = loadTodayBrief();
  let briefSource = 'cache';
  if (!brief) {
    brief = await runIndexBrief();
    briefSource = 'index-brief.py';
  }
  if (!brief || !brief.ok) {
    return NextResponse.json({ productType: 'index', supported: true, assessment: null, report: `TradingAgents index brief failed: ${brief?.error || 'unknown'}` });
  }
  const computed = await computeStrikesFromBrief(brief.data.indices, null);
  const { ok, text, latencyMs } = await hansalCompose(buildIndexPrompt(question, brief.data, computed));
  return NextResponse.json({
    productType: 'index',
    supported: true,
    briefSource,
    assessment: brief.data,
    strikes: (computed && computed.indices) || null,
    report: text,
    hansal_ok: ok,
    hansal_latency_ms: latencyMs,
  });
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/advisory/assess',
    method: 'POST',
    description: 'Hansal -> TradingAgents delegation front-door. TradingAgents assesses; Hansal composes the analytical report.',
    schema: { body: { question: 'string', ticker: 'string (optional)', productType: 'equity|index|mf|other (optional)' } },
  });
}