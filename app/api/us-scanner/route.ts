/**
 * /api/us-scanner — Run the US stock scanner
 *
 * POST: run scan, return signals
 * GET: return last cached scan results
 *
 * 2026-06-24: Built for Rohit's US swing trading book.
 *
 * Uses Yahoo Finance v8 chart API (free, no key) for daily closes.
 */

import { NextRequest, NextResponse } from 'next/server';
import { US_WATCHLIST, analyzeSymbol, saveScanResult, type ScannerSignal } from '@/lib/us-stock-scanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function fetchYahooCloses(symbol: string, rangeDays: number = 100): Promise<number[]> {
  const range = rangeDays > 200 ? '1y' : '6mo';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, cache: 'no-store' });
    if (!res.ok) return [];
    const j = await res.json();
    const result = j?.chart?.result?.[0];
    const closes: number[] = (result?.indicators?.quote?.[0]?.close || []).filter((c: any) => typeof c === 'number');
    return closes;
  } catch (err) {
    console.error(`[us-scanner] Yahoo fetch failed for ${symbol}:`, err);
    return [];
  }
}

export async function POST(req: NextRequest) {
  const startTs = Date.now();
  try {
    const body = await req.json().catch(() => ({}));
    const symbols: string[] = body.symbols && Array.isArray(body.symbols) && body.symbols.length > 0
      ? body.symbols
      : US_WATCHLIST.map(w => w.symbol);
    // Limit to first 10 to keep latency reasonable
    const top = symbols.slice(0, 10);

    // Fetch all closes in parallel
    const results = await Promise.all(top.map(async sym => {
      const meta = US_WATCHLIST.find(w => w.symbol === sym) || { symbol: sym, name: sym, notes: '' };
      const closes = await fetchYahooCloses(sym, 100);
      if (closes.length < 50) {
        return {
          symbol: sym, name: meta.name, action: 'SKIP' as const,
          reason: `Only ${closes.length} closes available, need 50+`,
          stopLoss: 0, takeProfit: 0, confidence: 0,
          detectedAt: new Date().toISOString(),
        };
      }
      return analyzeSymbol(sym, meta.name, closes);
    }));

    const signals = results;
    const buys = signals.filter(s => s.action === 'BUY');
    const holds = signals.filter(s => s.action === 'HOLD');
    const skips = signals.filter(s => s.action === 'SKIP');

    // Persist
    const savedFile = saveScanResult(signals);

    return NextResponse.json({
      ok: true,
      durationMs: Date.now() - startTs,
      total: signals.length,
      summary: { buy: buys.length, hold: holds.length, skip: skips.length },
      buys,
      signals,
      savedTo: savedFile,
      scannedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    watchlist: US_WATCHLIST,
    usage: 'POST {} to scan default watchlist, or POST { symbols: ["AAPL","NVDA"] } for custom',
  });
}
