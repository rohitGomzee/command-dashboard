import { NextResponse } from 'next/server';
import { readFileSync, readdirSync, existsSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const dir = path.join(process.cwd(), 'data', 'backtest');
    if (!existsSync(dir)) {
      return NextResponse.json({ runs: [], latest: null });
    }
    const files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'latest.json');
    files.sort().reverse();
    const latest = existsSync(path.join(dir, 'latest.json'))
      ? JSON.parse(readFileSync(path.join(dir, 'latest.json'), 'utf-8'))
      : null;
    const runs = files.slice(0, 20).map(f => {
      try { return JSON.parse(readFileSync(path.join(dir, f), 'utf-8')); }
      catch { return null; }
    }).filter(Boolean);
    return NextResponse.json({ latest, runs });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'failed' }, { status: 500 });
  }
}