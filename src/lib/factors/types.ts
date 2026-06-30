/**
 * Strategy factor types.
 *
 * Every factor returns a FactorResult. The gate collects them and vetoes on
 * the first non-null `veto`. Crucially, a factor that cannot fetch its data
 * returns ok:false + veto:null (NEUTRAL) — a missing feed must never block a
 * trade. Only real, fetched data can produce a veto.
 */

export interface FactorInput {
  agent: 'hansal' | 'rahul';
  market: 'indian' | 'us' | 'btcusd';
  signal: {
    type?: string;
    side?: string;
    underlying?: string;
    reason?: string;
    action: string;
  };
  spotPrice?: number;
}

export interface FactorResult {
  name: string;
  ok: boolean; // true if we fetched real data this call
  veto: string | null; // non-null => VETO with this reason
  score: number; // 0-100 informational headwind/heat score
  detail: string;
  source: string;
}

export const NEUTRAL = (name: string, detail: string, source = 'n/a'): FactorResult => ({
  name, ok: false, veto: null, score: 0, detail, source,
});

/** Direction helpers — signals use `type` (CALL/PUT/LONG/SHORT) or `side`. */
export function isBullish(signal: FactorInput['signal']): boolean {
  const t = (signal.type || signal.side || '').toUpperCase();
  return t.includes('CALL') || t.includes('LONG') || t.includes('BUY');
}
export function isBearish(signal: FactorInput['signal']): boolean {
  const t = (signal.type || signal.side || '').toUpperCase();
  return t.includes('PUT') || t.includes('SHORT') || t.includes('SELL');
}

const BASE = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001';

/** Tolerant internal JSON fetch with timeout. */
export async function jget(path: string, timeoutMs = 6000): Promise<any | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Tolerant external JSON fetch with timeout. */
export async function jgetExt(url: string, timeoutMs = 6000, headers: Record<string, string> = {}): Promise<any | null> {
  try {
    const res = await fetch(url, { cache: 'no-store', headers, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}