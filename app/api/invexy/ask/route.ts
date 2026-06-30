/**
 * /api/invexy/ask  (POST)
 *
 * Ad-hoc front-door for Invexy -> company Google Drive. Robin asks a question
 * in natural language; this route classifies the intent, pulls the right slice
 * from the Drive via the local Drive Bridge (read-only), and hands the data to
 * the Invexy agent to COMPOSE the answer. Invexy does NOT query Drive itself
 * (same orchestrator pattern as index-strikes / /api/advisory/assess) - this
 * route does the data work, Invexy frames the reply.
 *
 * Body: { question: string }
 *
 * Intents (rule-based, no extra LLM hop):
 *   due-today   -> renewals + follow-ups dated today (Renewals tracker)
 *   due-week    -> renewals + follow-ups dated in next 7 days
 *   snapshot    -> tracker totals + due-this-week count
 *   lookup      -> a client name is detected; search the Renewals NAME column
 *   search      -> fallback: Drive full-text search by keywords
 *
 * Data reality (2026-06-28): only the "Renewals" Google Sheet is populated
 * (853 rows). CRM/Follow-up/Task tabs are empty templates, so intents resolve
 * to the Renewals tracker. As Robin populates the other sheets, extend here.
 *
 * Encoding: the Invexy prompt transits PowerShell -> openclaw.cmd argv, so we
 * shellSafe() it (strip " and ', ascii) before quoting - PS 5.1 mangles large
 * args containing quotes. JSON I/O is UTF-8.
 */

import { NextRequest, NextResponse } from 'next/server';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { readFileSync } from 'fs';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 180;

const BRIDGE_ENV = 'C:\\Users\\Rohit\\.openclaw\\workspace\\invexy\\drive-bridge\\.env';
const INVEXY_TIMEOUT_S = 150;

// ---------------------------------------------------------------------------
// Bridge creds (read the .env manually - the dashboard process doesn't load it)
// ---------------------------------------------------------------------------
let _bridgeCreds: { token: string; port: string } | null = null;
function bridgeCreds() {
  if (_bridgeCreds) return _bridgeCreds;
  const env: Record<string, string> = {};
  try {
    const text = readFileSync(BRIDGE_ENV, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k) env[k] = v;
    }
  } catch (e: any) {
    throw new Error(`bridge .env unreadable: ${e?.message}`);
  }
  _bridgeCreds = { token: env.BRIDGE_TOKEN, port: env.BRIDGE_PORT || '3738' };
  return _bridgeCreds;
}

async function bridgeCall(action: string, params: any): Promise<any> {
  const { token, port } = bridgeCreds();
  const res = await fetch(`http://127.0.0.1:${port}/${action}`, {
    method: 'POST',
    headers: { 'X-Bridge-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {}),
    cache: 'no-store',
  });
  const j: any = await res.json();
  if (j.ok === false) throw new Error(`bridge ${action}: ${j.error}`);
  return j.result;
}

// Bridge self-heal: if /health is down (e.g. after a reboot where the bridge
// isn't running), spawn it detached from the drive-bridge dir and wait. Same
// pattern as invexy-digest.mjs ensureBridge(). Keeps ad-hoc /ask working
// without a persistence task — the bridge starts on first query after boot.
const BRIDGE_DIR = 'C:\\Users\\Rohit\\.openclaw\\workspace\\invexy\\drive-bridge';
async function bridgeHealth(): Promise<boolean> {
  const { port } = bridgeCreds();
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { cache: 'no-store' });
    return r.ok;
  } catch { return false; }
}
async function ensureBridge(): Promise<boolean> {
  if (await bridgeHealth()) return true;
  try {
    const child = spawn('node', ['src/bridge.mjs'], { cwd: BRIDGE_DIR, detached: true, stdio: 'ignore' });
    child.unref();
  } catch { /* fall through to health re-check */ }
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    if (await bridgeHealth()) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// IST + date helpers
// ---------------------------------------------------------------------------
const pad2 = (n: number) => String(n).padStart(2, '0');
function istNow() { return new Date(Date.now() + 330 * 60_000); }
function todayUtc() {
  const d = istNow();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function istDateString() {
  const d = istNow();
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Day-first tolerant date parser: d/m/y or d-m-y, y 2 or 4 digits. */
function parseDate(s: any): Date | null {
  const m = String(s || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2];
  let y = +m[3];
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return isNaN(dt.getTime()) ? null : dt;
}

// ---------------------------------------------------------------------------
// Renewals tracker (the one populated sheet)
//   A S.NO | B NAME | C Mobile | D Insurance | E Amount | F Renewal Date | G Follow Date | H REMARKS
// ---------------------------------------------------------------------------
const RENEWALS_TAB = 'Sheet1';
const RENEWALS_RANGE = `${RENEWALS_TAB}!A1:H1000`;

async function loadRenewals(): Promise<{ id: string; rows: any[][] }> {
  const files: any = await bridgeCall('find-sheet', { name: 'Renewals' });
  if (!files || !files.length) throw new Error('Renewals sheet not found in Drive');
  const id = files[0].id;
  const sheet: any = await bridgeCall('read-sheet', { spreadsheetId: id, range: RENEWALS_RANGE });
  return { id, rows: (sheet && sheet.values) || [] };
}

interface Rec { row: number; name: string; ins: string; amt: string; remarks: string; date: string; kind: string; mobile?: string; }

function sliceRenewals(rows: any[][]) {
  const today = todayUtc();
  const plus7 = new Date(today.getTime() + 7 * 86400000);
  const rec = (r: any[], i: number, ci: number, kind: string): Rec => ({
    row: i + 1, name: String(r[1] || '').trim(), ins: String(r[3] || '').trim(),
    amt: String(r[4] || '').trim(), remarks: String(r[7] || '').trim().slice(0, 80),
    mobile: String(r[2] || '').trim(), date: String(r[ci] || '').trim(), kind,
  });
  const renewalsToday: Rec[] = [], followToday: Rec[] = [], renewalsWeek: Rec[] = [], followWeek: Rec[] = [], overdue: Rec[] = [];
  let populated = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const name = String(r[1] || '').trim();
    if (!name || /^#REF!|#N\/A/i.test(name)) continue;
    populated++;
    const rd = parseDate(r[5]), fd = parseDate(r[6]);
    const remarks = String(r[7] || '');
    if (rd) {
      if (rd.getTime() === today.getTime()) renewalsToday.push(rec(r, i, 5, 'renewal-today'));
      else if (rd > today && rd <= plus7) renewalsWeek.push(rec(r, i, 5, 'renewal-week'));
      else if (rd < today && /not\s*done/i.test(remarks)) overdue.push(rec(r, i, 5, 'overdue-not-done'));
    }
    if (fd) {
      if (fd.getTime() === today.getTime()) followToday.push(rec(r, i, 6, 'follow-today'));
      else if (fd > today && fd <= plus7) followWeek.push(rec(r, i, 6, 'follow-week'));
    }
  }
  return { as_of: istDateString(), tracker_rows: populated, renewalsToday, followToday, renewalsWeek, followWeek, overdue,
    due_7d_total: renewalsToday.length + followToday.length + renewalsWeek.length + followWeek.length };
}

function lookupByName(rows: any[][], name: string): Rec[] {
  const needle = name.toLowerCase().trim();
  const collect = (sub: string): Rec[] => {
    const out: Rec[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      const n = String(r[1] || '').trim();
      if (!n || /^#REF!|#N\/A/i.test(n)) continue;
      if (n.toLowerCase().includes(sub)) {
        out.push({ row: i + 1, name: n, ins: String(r[3] || '').trim(), amt: String(r[4] || '').trim(),
          remarks: String(r[7] || '').trim().slice(0, 120), mobile: String(r[2] || '').trim(),
          date: String(r[5] || '').trim(), kind: 'lookup' });
      }
    }
    return out;
  };
  let res = collect(needle);
  // Recall fallback: if the full name had no hits but it's multi-word, try the
  // surname (last token) alone — handles "rohit chaurasia" when the sheet has a
  // different first name / spelling under the same surname.
  if (res.length === 0) {
    const toks = needle.split(/\s+/).filter(Boolean);
    if (toks.length >= 2) {
      const surname = toks[toks.length - 1];
      if (surname.length >= 3) res = collect(surname);
    }
  }
  return res;
}

// ---------------------------------------------------------------------------
// Intent classification (rule-based)
// ---------------------------------------------------------------------------
const STOPWORDS = new Set(['what', 'whats', 'show', 'tell', 'give', 'me', 'the', 'for', 'of', 'about', 'details', 'detail', 'info', 'information', 'renewal', 'renewals', 'policy', 'policies', 'client', 'customer', 'today', 'this', 'week', 'due', 'upcoming', 'how', 'many', 'status', 'summary', 'snapshot', 'is', 'are', 'was', 'were', 'any', 'all', 'please', 'kindly', 'sir', 'madam', 'list', 'view', 'need', 'want', 'check', 'find', 'lookup', 'search']);

function extractName(q: string): string | null {
  // Strip cue words / filler (case-insensitive), plus possessive 's and
  // punctuation, then take the remaining 1-5 alphabetic non-stopword tokens as
  // the client name. Robust to lowercase typing ("send me rohit chaurasia's
  // investment details" -> "rohit chaurasia") instead of requiring Title Case.
  let s = ' ' + q + ' ';
  s = s.replace(/\b(send|give|show|tell|me|us|the|details|detail|info|information|investment|policy|policies|renewal|renewals|of|for|about|client|customer|lookup|find|search|status|view|list|need|want|check|please|kindly|sir|madam|all|any|his|her|their)\b/gi, ' ');
  s = s.replace(/['’]s\b/gi, ' ').replace(/[^a-zA-Z\s]/g, ' ').trim();
  const toks = s.split(/\s+/).filter((t) => t.length >= 2 && !STOPWORDS.has(t.toLowerCase()));
  if (toks.length >= 1 && toks.length <= 5) return toks.join(' ');
  return null;
}

function classify(q: string): { intent: 'due-today' | 'due-week' | 'snapshot' | 'lookup' | 'search'; name?: string | null } {
  const ql = q.toLowerCase();
  if (/\b(today|due today)\b/.test(ql) && !/\bweek\b/.test(ql)) return { intent: 'due-today' };
  if (/\b(upcoming|next 7|7 day|this week|due this|due next|due\b)/.test(ql)) return { intent: 'due-week' };
  if (/\b(how many|summary|snapshot|overview|totals?|status of|backlog|queue)\b/.test(ql)) return { intent: 'snapshot' };
  const name = extractName(q);
  if (name) return { intent: 'lookup', name };
  return { intent: 'search' };
}

// ---------------------------------------------------------------------------
// Invexy composes the answer
// ---------------------------------------------------------------------------
function asciiSanitize(s: string): string {
  if (s == null) return '';
  return String(s)
    .replace(/—|–/g, '-').replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"')
    .replace(/•|◦|‣/g, '*').replace(/₹/g, 'Rs').replace(/ /g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');
}
function shellSafe(s: string): string { return asciiSanitize(s).replace(/['"]/g, ''); }
function psQuote(s: string): string { return "'" + String(s).replace(/'/g, "''") + "'"; }

function todayIstDate(): string { return istDateString(); }

async function invexyCompose(prompt: string): Promise<{ ok: boolean; text: string; latencyMs: number }> {
  const sessionKey = `invexy:ask-${todayIstDate()}-${Date.now().toString(36)}`;
  const args = ['agent', '--agent', 'invexy', '--session-key', sessionKey, '--message', prompt, '--json', '--timeout', String(INVEXY_TIMEOUT_S)];
  const psCmd = 'openclaw ' + args.map(psQuote).join(' ');
  const t0 = Date.now();
  let stdout = '';
  try {
    const result = await execFileAsync('powershell', ['-NoProfile', '-Command', psCmd], {
      timeout: (INVEXY_TIMEOUT_S + 60) * 1000, maxBuffer: 10 * 1024 * 1024, windowsHide: true,
    });
    stdout = result.stdout;
  } catch (err: any) {
    stdout = err.stdout || '';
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
// Prompt builders
// ---------------------------------------------------------------------------
function fmtList(items: Rec[], limit: number): string {
  return (items || []).slice(0, limit)
    .map((it) => `- ${it.name} | ${it.ins}${it.amt ? ' | Rs' + it.amt : ''} | ${it.date}${it.mobile ? ' | mob ' + it.mobile : ''}`)
    .join('\n');
}

function buildSlicePrompt(q: string, intent: string, s: any): string {
  const today = s.renewalsToday as Rec[], ft = s.followToday as Rec[], rw = s.renewalsWeek as Rec[], fw = s.followWeek as Rec[], ov = s.overdue as Rec[];
  return [
    `[INVEXY AD-HOC QUERY - ${s.as_of} IST]`,
    `Question: ${q}`,
    `Intent: ${intent}`,
    '',
    'You are Invexy. Answer Robin from the Drive Renewals tracker slices below.',
    'Bot tone: direct, no fluff. Use ONLY the data below - do NOT invent. If a',
    'section is empty, say None. Be concise.',
    '',
    intent === 'due-today'
      ? `=== DUE TODAY (${s.as_of}) ===\nRenewals due today (${today.length}):\n${fmtList(today, 20) || 'None'}\nFollow-ups due today (${ft.length}):\n${fmtList(ft, 20) || 'None'}`
      : intent === 'due-week'
        ? `=== NEXT 7 DAYS ===\nRenewals due this week (${rw.length}):\n${fmtList(rw, 25) || 'None'}\nFollow-ups due this week (${fw.length}):\n${fmtList(fw, 25) || 'None'}`
        : `=== SNAPSHOT ===\nRenewals tracker entries: ${s.tracker_rows}\nTotal due in next 7 days: ${s.due_7d_total}\nOverdue + not-done: ${ov.length}\nRenewals due today: ${today.length}\nFollow-ups due today: ${ft.length}`,
    '',
    'Reply with the answer only.',
  ].join('\n');
}

function buildLookupPrompt(q: string, name: string, matches: Rec[]): string {
  return [
    `[INVEXY AD-HOC QUERY - ${istDateString()} IST]`,
    `Question: ${q}`,
    `Detected client name: ${name}`,
    '',
    'You are Invexy. Answer Robin from the Renewals tracker rows matching the',
    'client name below. Bot tone: direct. Report what is in the rows (insurance,',
    'amount, renewal/follow dates, remarks, mobile). Use ONLY the data below.',
    `Matches found: ${matches.length}`,
    '',
    fmtList(matches, 15) || 'None',
    '',
    'Reply with the answer only.',
  ].join('\n');
}

function buildSearchPrompt(q: string, files: any[]): string {
  const list = (files || []).slice(0, 20).map((f: any) => `- ${f.name} [${f.type || 'file'}]`).join('\n');
  return [
    `[INVEXY AD-HOC QUERY - ${istDateString()} IST]`,
    `Question: ${q}`,
    '',
    'You are Invexy. A Drive search returned these files. Tell Robin what was',
    'found (file names + types). Do NOT invent. If empty, say nothing matched.',
    '',
    list || 'None',
    '',
    'Reply with the answer only.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------
export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 });
  }
  const question = String(body?.question || '').trim();
  if (!question) return NextResponse.json({ error: 'question is required' }, { status: 400 });

  const { intent, name } = classify(question);

  try {
    await ensureBridge();
    if (intent === 'search') {
      const kw = question.replace(/[^\w\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase())).slice(0, 3).join(' ');
      const files: any = kw ? await bridgeCall('search', { query: kw, maxResults: 20 }) : [];
      const { ok, text, latencyMs } = await invexyCompose(shellSafe(buildSearchPrompt(question, files)));
      return NextResponse.json({ question, intent, keywords: kw, files, report: text, invexy_ok: ok, invexy_latency_ms: latencyMs });
    }

    // All other intents resolve to the Renewals tracker.
    const { id, rows } = await loadRenewals();

    if (intent === 'lookup') {
      const matches = lookupByName(rows, name as string);
      const { ok, text, latencyMs } = await invexyCompose(shellSafe(buildLookupPrompt(question, name as string, matches)));
      return NextResponse.json({ question, intent, name, renewals_id: id, matches, report: text, invexy_ok: ok, invexy_latency_ms: latencyMs });
    }

    const s = sliceRenewals(rows);
    const { ok, text, latencyMs } = await invexyCompose(shellSafe(buildSlicePrompt(question, intent, s)));
    return NextResponse.json({ question, intent, renewals_id: id, slices: s, report: text, invexy_ok: ok, invexy_latency_ms: latencyMs });
  } catch (err: any) {
    return NextResponse.json({ question, intent, error: err?.message || 'invexy ask failed' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/invexy/ask',
    method: 'POST',
    description: 'Ad-hoc Invexy -> Drive query. Classifies intent, pulls Drive data via the local bridge, Invexy composes the answer.',
    schema: { body: { question: 'string' }, intents: ['due-today', 'due-week', 'snapshot', 'lookup', 'search'] },
  });
}