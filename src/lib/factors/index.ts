/**
 * Factor orchestrator — runs all applicable factors in parallel and returns
 * the first veto (by priority) plus the full result set for logging/edge-tracker.
 *
 * Priority order (most decisive → least): liquidations > funding > news > oi.
 * fundamentals is always neutral for now (informational row only).
 *
 * CRITICAL: every factor degrades to NEUTRAL on fetch failure, so a missing
 * feed can NEVER produce a veto and never blocks a trade. This is the contract
 * the gate relies on.
 */

import { FactorInput, FactorResult, NEUTRAL } from './types';
import { newsScoreFactor } from './news-score';
import { liquidationsFactor } from './liquidations';
import { fundingFactor } from './funding';
import { oiFlowFactor } from './oi-flow';
import { fundamentalsFactor } from './fundamentals';

export interface FactorCheck {
  veto: string | null;
  results: FactorResult[];
}

const PRIORITY = ['liquidations', 'funding', 'news', 'oi-flow', 'fundamentals'];

/**
 * Wrap a factor so a throw degrades to NEUTRAL — never rejects the gate.
 * A broken/missing feed must never block a trade (and never 500 the gate).
 */
async function safe(name: string, fn: () => Promise<FactorResult>): Promise<FactorResult> {
  try {
    return await fn();
  } catch (err: any) {
    return NEUTRAL(name, `factor error: ${err?.message || String(err)}`, 'error');
  }
}

export async function checkFactorVetoes(input: FactorInput): Promise<FactorCheck> {
  const results = await Promise.all([
    safe('liquidations', () => liquidationsFactor(input)),
    safe('funding', () => fundingFactor(input)),
    safe('news', () => newsScoreFactor(input)),
    safe('oi-flow', () => oiFlowFactor(input)),
    safe('fundamentals', () => fundamentalsFactor(input)),
  ]);

  // First veto wins, in priority order.
  let veto: string | null = null;
  for (const name of PRIORITY) {
    const r = results.find((x) => x.name === name);
    if (r?.veto) { veto = r.veto; break; }
  }

  return { veto, results };
}

export type { FactorInput, FactorResult } from './types';
export { NEUTRAL } from './types';