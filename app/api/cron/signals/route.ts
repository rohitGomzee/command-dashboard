import { spawn } from 'child_process';
import { NextResponse } from 'next/server';
import path from 'path';

/**
 * /api/cron/signals?strategy=credit-nifty[&strategy=credit-banknifty]
 * Runs signals-cron.js for each strategy and returns the parsed result.
 * Used as the webhook target for the OpenClaw cron jobs so they don't
 * depend on a slow LLM in the loop.
 */

const SIGNAL_DIR = 'C:\\Users\\Rohit\\.openclaw\\workspace\\trading\\live-signals';
const VALID_STRATEGIES = new Set(['smc-bos-btc', 'fib-btc', 'credit-nifty', 'credit-banknifty', 'credit-bn']);

function runOne(strategy) {
  return new Promise((resolve) => {
    const alias = strategy === 'credit-banknifty' ? 'credit-bn' : strategy;
    const args = [path.join(SIGNAL_DIR, 'signals-cron.js'), alias, '--quiet'];
    const child = spawn(process.execPath, args, {
      env: { ...process.env, WHATSAPP_TARGET: '+918180941413' },
      timeout: 20000,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', c => stdout += c);
    child.stderr.on('data', c => stderr += c);
    child.on('close', (code) => {
      resolve({ strategy, exit: code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.on('error', (e) => resolve({ strategy, exit: -1, error: e.message }));
  });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const strategies = (searchParams.getAll('strategy') || []).filter(s => VALID_STRATEGIES.has(s));
  if (strategies.length === 0) {
    return NextResponse.json(
      { error: 'No valid strategies provided. Use ?strategy=credit-nifty&strategy=credit-banknifty' },
      { status: 400 }
    );
  }
  const t0 = Date.now();
  const results = await Promise.all(strategies.map(runOne));
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  // Build a one-line summary if any ENTRY was found
  const entries = results.filter(r => r.stdout && r.stdout.includes('ENTRY'));
  const summary = entries.length > 0
    ? entries.map(r => r.stdout).join('\n')
    : `[${strategies.join('+')}] no entry | ${elapsed}s`;
  return NextResponse.json({ summary, results, elapsed, ts: new Date().toISOString() });
}

export async function POST(request) {
  return GET(request);
}
