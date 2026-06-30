#!/usr/bin/env node
/**
 * indmoney-tax-ingest.mjs
 *
 * Reads IndMoney F&O tax report data from memory/hansal/ and appends trades to
 * the realized-pnl ledger. Idempotent — safe to rerun.
 *
 * Source files:
 *   - memory/hansal/fy26-27-trades.csv (328 trades, FY 2026-27 Q1, per-trade)
 *   - memory/hansal/tax-report-fy25-26.md (FY 2025-26, aggregate only)
 *   - memory/hansal/tax-report-fy26-27.md (FY 2026-27 Q1, reference)
 *
 * Output: unified-dashboard/data/realized-pnl.json (and root copy)
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const HANSAL_DIR = path.join(ROOT, 'memory', 'hansal');
const LEDGER_PATH = path.join(ROOT, 'unified-dashboard', 'data', 'realized-pnl.json');
const ROOT_LEDGER_PATH = path.join(ROOT, 'data', 'realized-pnl.json');
const USD_INR = Number(process.env.USD_TO_INR || 85);

function emptyLedger() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    note: 'Cumulative realized P&L ledger. Append-only. Now includes Delta (USD) and IndMoney (INR) sources.',
    trades: [],
    totalsByInstrument: {
      NIFTY:     { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      BANKNIFTY: { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      BTCUSD:    { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      SENSEX:    { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
      OTHER:     { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 },
    },
    totals: { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, lastUpdated: new Date().toISOString(), fxUsed: USD_INR, commission: 0, commissionInr: 0, net: 0, netInr: 0, gst: 0, netAfterGstInr: 0 },
  };
}

function loadLedger() {
  // Try root first (where the running node has CWD), then dashboard dir
  const candidates = [LEDGER_PATH, ROOT_LEDGER_PATH];
  for (const p of candidates) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return emptyLedger();
}

function saveLedger(ledger) {
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  fs.mkdirSync(path.dirname(ROOT_LEDGER_PATH), { recursive: true });
  const json = JSON.stringify(ledger, null, 2);
  fs.writeFileSync(LEDGER_PATH, json, 'utf8');
  fs.writeFileSync(ROOT_LEDGER_PATH, json, 'utf8');
}

function parseInstrument(rawName) {
  // Examples: "SENSEX 18 JUN 77600 CALL", "NIFTY 09 JUN 23600 CALL", "BANKNIFTY 12 JUN 48500 PE"
  // CSV may have ₹ embedded in strike: "SENSEX 18 JUN ₹77600 CALL" — strip it (and any other non-ascii)
  const cleaned = String(rawName).replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
  const m = cleaned.match(/^(NIFTY|BANKNIFTY|SENSEX|FTSE100|NIFTYIT|FINNIFTY|BANKEX)\s+(\d{1,2})\s+([A-Z]{3,9})\s+(\d+(?:\.\d+)?)\s+(CE|PE|CALL|PUT)\b/i);
  if (!m) return { instrument: 'OTHER', symbol: rawName.trim() };
  const underlying = m[1].toUpperCase();
  const optType = m[5].toUpperCase();
  const instrument = `${underlying}`;
  return { instrument, symbol: rawName.trim(), underlying, type: optType };
}

function makeTradeId(t) {
  // Deterministic unique ID from cleaned symbol + buyPrice + sellPrice + date
  // Two trades on same strike/side same day will have different prices → different IDs
  const sym = String(t.symbol || t.instrument).replace(/[^a-zA-Z0-9]/g, '_');
  const p1 = String(t.openPrice || 0).replace('.', 'p');
  const p2 = String(t.closePrice || 0).replace('.', 'p');
  return `indmoney-${sym}-${p1}-${p2}-${t.closedAt}`.replace(/__+/g, '_');
}

function parseFy2627Trades() {
  const csvPath = path.join(HANSAL_DIR, 'fy26-27-trades.csv');
  if (!fs.existsSync(csvPath)) {
    console.log(`[skip] ${csvPath} not found`);
    return [];
  }
  const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(l => l.trim());
  const out = [];
  for (const line of lines) {
    // Skip comments and headers
    if (line.startsWith('//') || line.startsWith('#') || line.toLowerCase().includes('format')) continue;
    // Two formats seen: pipe-delimited and comma-delimited
    let parts;
    if (line.includes('|')) {
      parts = line.split('|').map(p => p.trim());
    } else {
      // CSV with quoted fields
      const m = line.match(/^("?)([^,]*?)\1,(\-?\d+\.?\d*),(\-?\d+\.?\d*),(\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\/\d{1,2}),(\-?[\d,]*\.?\d+)$/);
      if (m) {
        parts = [m[2], m[3], m[4], m[5], m[6]];
      } else {
        parts = line.split(',').map(p => p.trim());
      }
    }
    if (parts.length < 5) continue;
    const [name, buyPrice, sellPrice, date, pnlStr] = parts;
    const buyP = parseFloat(String(buyPrice).replace(/[^\d.\-]/g, '')) || 0;
    const sellP = parseFloat(String(sellPrice).replace(/[^\d.\-]/g, '')) || 0;
    const pnlInr = parseFloat(String(pnlStr).replace(/[^\d.\-]/g, '').replace(/,/g, '')) || 0;
    // Date: format "6/18/2026" or "6/18" — assume 2026
    const dateMatch = String(date).match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    let isoDate;
    if (dateMatch) {
      const [, mm, dd, yy] = dateMatch;
      const year = yy ? (yy.length === 2 ? '20' + yy : yy) : '2026';
      isoDate = new Date(`${year}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T15:30:00.000Z`).toISOString();
    } else {
      isoDate = new Date().toISOString();
    }
    const { instrument, symbol, underlying, type } = parseInstrument(name);
    const side = 'LONG'; // IndMoney options are typically held long
    out.push({
      source: 'indmoney',
      instrument,
      symbol,
      underlying,
      type,
      side,
      openPrice: buyP,
      closePrice: sellP,
      pnl: Number((pnlInr / USD_INR).toFixed(4)),
      pnlInr: Number(pnlInr.toFixed(2)),
      commission: 0,
      commissionInr: 0,
      currency: 'INR',
      openedAt: isoDate,
      closedAt: isoDate,
      fy: '2026-27',
    });
  }
  return out;
}

function addFy2526Summary() {
  // FY 25-26 has 162 trades but no per-trade CSV. Use the tax report summary
  // and create 1 aggregate entry to preserve the FY-level P&L.
  return [{
    source: 'indmoney',
    kind: 'summary',  // marks this as a non-trade aggregate (excluded from per-trade stats)
    instrument: 'F&O_SUMMARY',
    symbol: 'F&O FY 2025-26 (Apr 2025 - Mar 2026)',
    side: 'summary',
    openPrice: 0,
    closePrice: 0,
    pnl: Number((-32197 / USD_INR).toFixed(4)),
    pnlInr: -32197,
    commission: 10253,
    commissionInr: 10253,
    currency: 'INR',
    openedAt: '2025-04-01T00:00:00.000Z',
    closedAt: '2026-03-31T00:00:00.000Z',
    fy: '2025-26',
    note: '162 trades, 54.9% WR, NIFTY -₹13,087 / SENSEX -₹8,857 / CALLS -₹23,439 / PUTS +₹1,495. Source: tax-report-fy25-26.md. Expense ₹10,253 (brokerage + GST).',
  }];
}

function recomputeTotals(ledger) {
  const by = ledger.totalsByInstrument;
  for (const k of Object.keys(by)) {
    by[k] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 };
  }
  // Reset bySource to prevent stale entries carrying over
  const usdInr = Number(process.env.USD_TO_INR || 85);
  ledger.totals.fxUsed = usdInr;
  const toInr = (pnl, currency) => (currency || '').toUpperCase() === 'USD' ? pnl * usdInr : pnl;
  let tPnl = 0, tPnlInr = 0, tCount = 0, wins = 0, losses = 0, tComm = 0, tCommInr = 0;
  // By source breakdown
  const bySource = {};
  // Summary aggregates are tracked separately and excluded from the active trading
  // totals (they span multiple FYs). They show up in a `summaries` field for the
  // tax audit view but not in pnlInr / tradeCount.
  const summaries = ledger.trades.filter(t => t.kind === 'summary');
  const activeTrades = ledger.trades.filter(t => t.kind !== 'summary');
  for (const t of activeTrades) {
    const inst = t.instrument || 'OTHER';
    if (!by[inst]) by[inst] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commission: 0, commissionInr: 0, net: 0, netInr: 0 };
    const pnl = t.pnl || 0;
    const pnlInr = t.pnlInr != null ? t.pnlInr : toInr(pnl, t.currency);
    const comm = t.commission || 0;
    const commCurrency = t.commissionCurrency || t.currency || 'USD';
    const commInr = toInr(comm, commCurrency);
    by[inst].pnl += pnl;
    by[inst].pnlInr += pnlInr;
    by[inst].commission += comm;
    by[inst].commissionInr += commInr;
    by[inst].net = (by[inst].pnl || 0) - (by[inst].commission || 0);
    by[inst].netInr = (by[inst].pnlInr || 0) - (by[inst].commissionInr || 0);
    by[inst].tradeCount += 1;
    if (pnl > 0) by[inst].wins += 1;
    else if (pnl < 0) by[inst].losses += 1;
    tPnl += pnl;
    tPnlInr += pnlInr;
    tComm += comm;
    tCommInr += commInr;
    tCount += 1;
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
    // By source
    const src = t.source || 'unknown';
    if (!bySource[src]) bySource[src] = { pnl: 0, pnlInr: 0, tradeCount: 0, wins: 0, losses: 0, commissionInr: 0, netInr: 0 };
    bySource[src].pnl += pnl;
    bySource[src].pnlInr += pnlInr;
    bySource[src].tradeCount += 1;
    bySource[src].commissionInr += commInr;
    bySource[src].netInr = bySource[src].pnlInr - bySource[src].commissionInr;
    if (pnl > 0) bySource[src].wins += 1;
    else if (pnl < 0) bySource[src].losses += 1;
  }
  ledger.totals.pnl = Number(tPnl.toFixed(4));
  ledger.totals.pnlInr = Number(tPnlInr.toFixed(2));
  ledger.totals.commission = Number(tComm.toFixed(4));
  ledger.totals.commissionInr = Number(tCommInr.toFixed(2));
  ledger.totals.net = Number((tPnl - tComm).toFixed(4));
  ledger.totals.netInr = Number((tPnlInr - tCommInr).toFixed(2));
  ledger.totals.gst = Number((tCommInr * 0.18 / 1.18).toFixed(2));
  ledger.totals.netAfterGstInr = ledger.totals.netInr;
  ledger.totals.tradeCount = tCount;
  ledger.totals.wins = wins;
  ledger.totals.losses = losses;
  ledger.totals.lastUpdated = new Date().toISOString();
  ledger.totalsBySource = bySource;
}

function main() {
  console.log('[ingest] starting indmoney tax report ingest');
  const fy2627 = parseFy2627Trades();
  console.log(`[ingest] parsed ${fy2627.length} FY 2026-27 Q1 trades`);
  const fy2526 = addFy2526Summary();
  console.log(`[ingest] added ${fy2526.length} FY 2025-26 summary entry`);
  const all = [...fy2627, ...fy2526];

  const ledger = loadLedger();
  const existingRefs = new Set(ledger.trades.map(t => t.id || t.ref || `${t.source}-${t.symbol}-${t.closedAt}`));
  let added = 0, skipped = 0;
  for (const t of all) {
    t.id = makeTradeId(t);
    t.ref = t.id;
    // Skip summary aggregates on re-ingest to prevent double-counting
    if (t.kind === 'summary' && existingRefs.has(t.id)) { skipped++; continue; }
    if (existingRefs.has(t.id)) { skipped++; continue; }
    ledger.trades.push(t);
    existingRefs.add(t.id);
    added++;
  }
  ledger.trades.sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
  recomputeTotals(ledger);
  saveLedger(ledger);

  console.log(`[ingest] added ${added}, skipped ${skipped} duplicates`);
  console.log('[ingest] totals:');
  console.log(`  total trades: ${ledger.totals.tradeCount}`);
  console.log(`  wins / losses: ${ledger.totals.wins} / ${ledger.totals.losses}`);
  console.log(`  pnl (mixed ccy): ${ledger.totals.pnl.toFixed(2)}`);
  console.log(`  pnl in INR: ₹${ledger.totals.pnlInr.toFixed(2)}`);
  console.log(`  commissions in INR: ₹${ledger.totals.commissionInr.toFixed(2)}`);
  console.log(`  net after fees: ₹${ledger.totals.netInr.toFixed(2)}`);
  console.log('  by source:');
  for (const [src, t] of Object.entries(ledger.totalsBySource || {})) {
    console.log(`    ${src}: ${t.tradeCount} trades, pnl=₹${t.pnlInr.toFixed(2)}, fees=₹${t.commissionInr.toFixed(2)}, net=₹${t.netInr.toFixed(2)}, w/l=${t.wins}/${t.losses}`);
  }
  console.log('  by instrument:');
  for (const [k, v] of Object.entries(ledger.totalsByInstrument)) {
    if (v.tradeCount > 0) {
      console.log(`    ${k}: ${v.tradeCount} trades, pnl=₹${v.pnlInr.toFixed(2)}, net=₹${v.netInr.toFixed(2)}, w/l=${v.wins}/${v.losses}`);
    }
  }
  console.log(`[ingest] saved to:`);
  console.log(`  ${LEDGER_PATH}`);
  console.log(`  ${ROOT_LEDGER_PATH}`);
}

main();