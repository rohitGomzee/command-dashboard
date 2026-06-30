/**
 * Fundamentals factor — neutral stub.
 *
 * No fundamentals feed is wired yet (earnings, macro prints, FOMC calendar,
 * India CPI/IIP, etc.). Returns neutral so the gate's factor panel reports it
 * explicitly as "not applicable" rather than silently omitting it. When a feed
 * is wired (e.g. FOMC blackout window, earnings-imminent veto), this is the
 * insertion point.
 */

import { FactorInput, FactorResult, NEUTRAL } from './types';

export async function fundamentalsFactor(_input: FactorInput): Promise<FactorResult> {
  return NEUTRAL('fundamentals', 'no fundamentals feed wired (FOMC/earnings/macro TBD)', 'TBD');
}