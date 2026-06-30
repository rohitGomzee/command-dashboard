import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

export const dynamic = 'force-dynamic';

const RULES_PATH = join(process.cwd(), 'data', 'strategy-rules.json');

export async function GET(req: NextRequest) {
  try {
    if (!existsSync(RULES_PATH)) {
      return NextResponse.json({ error: 'Strategy rules file not found' }, { status: 404 });
    }
    const rules = JSON.parse(readFileSync(RULES_PATH, 'utf-8'));
    return NextResponse.json(rules);
  } catch (e: any) {
    return NextResponse.json({ error: 'Failed to read rules', message: e?.message }, { status: 500 });
  }
}

/**
 * Check if a hypothetical trade violates any hard block.
 * POST body: { agent, market, signal: { action, type, strike?, underlying? } }
 * Returns: { allowed: boolean, violated_rules: string[], warnings: string[] }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { agent, market, signal, underlying, strike } = body;

    if (!existsSync(RULES_PATH)) {
      return NextResponse.json({ error: 'Strategy rules not found' }, { status: 404 });
    }

    const rules = JSON.parse(readFileSync(RULES_PATH, 'utf-8'));
    const violated: string[] = [];
    const warnings: string[] = [];

    for (const rule of rules.hard_blocks || []) {
      switch (rule.rule_id) {
        case 'NO_SENSEX_OPTIONS':
          if (market === 'indian' && (underlying === 'SENSEX' || signal?.underlying === 'SENSEX')) {
            violated.push(`${rule.rule_id}: ${rule.name}`);
          }
          break;
        case 'MAX_1_LOT_PER_TRADE':
          if (signal?.quantity && rule.max_lots) {
            const lots = signal.quantity / (rule.lot_size || 65);
            if (lots > rule.max_lots) {
              violated.push(`${rule.rule_id}: requested ${lots} lots, max ${rule.max_lots}`);
            }
          }
          break;
        case 'STOP_LOSS_BEFORE_ENTRY':
          if (signal?.action === 'ENTRY' && !signal?.stop_loss_pct && !signal?.stopLossPct && !signal?.stop_loss_price) {
            violated.push(`${rule.rule_id}: no stop loss defined`);
          }
          break;
      }
    }

    return NextResponse.json({
      allowed: violated.length === 0,
      violated_rules: violated,
      warnings,
      checked_at: new Date().toISOString(),
    });
  } catch (e: any) {
    return NextResponse.json({ error: 'Check failed', message: e?.message }, { status: 500 });
  }
}
