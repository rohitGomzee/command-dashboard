import { NextResponse } from 'next/server';
import { clearCache, cacheStats } from '@/lib/cache';

export const dynamic = 'force-dynamic';

// Clears the in-memory cache shared across all API routes.
// Useful when an upstream source (Dhan/IndMoney/Delta) returns stale data
// or 805/808 rate-limit errors that got cached.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const pattern = url.searchParams.get('pattern'); // optional substring filter

  if (pattern) {
    const { getCached } = await import('@/lib/cache');
    // We don't expose a "delete by pattern" helper, so fall back to full clear
    // when a pattern is given (keeps the API simple — single source of truth).
    clearCache();
    return NextResponse.json({ ok: true, cleared: 'all', pattern, stats: cacheStats() });
  }

  clearCache();
  return NextResponse.json({ ok: true, cleared: 'all', stats: cacheStats() });
}

export async function GET() {
  return NextResponse.json({ stats: cacheStats() });
}