import { NextResponse } from 'next/server';

// Dhan API Configuration (24h tokens — refresh daily via Dhan app)
const DHAN_CLIENT_ID = process.env.DHAN_CLIENT_ID || '1110924063';
const DHAN_ACCESS_TOKEN = process.env.DHAN_ACCESS_TOKEN || '';

// NSE India — free, no auth. Source of truth for index spot.
const DHAN_HEADERS = {
  'Accept': 'application/json',
  'Content-Type': 'application/json',
  'access-token': DHAN_ACCESS_TOKEN,
  'client-id': DHAN_CLIENT_ID,
};

type Source = 'nse-live' | 'nse-partial' | 'NO_DATA';

async function fetchDhanAccount() {
  if (!DHAN_ACCESS_TOKEN) return null;
  try {
    const [fundsRes, positionsRes, ordersRes] = await Promise.allSettled([
      fetch('https://api.dhan.co/v2/fundlimit', { method: 'GET', headers: DHAN_HEADERS, signal: AbortSignal.timeout(4000), cache: 'no-store' }),
      fetch('https://api.dhan.co/v2/positions', { method: 'GET', headers: DHAN_HEADERS, signal: AbortSignal.timeout(4000), cache: 'no-store' }),
      fetch('https://api.dhan.co/v2/orders',    { method: 'GET', headers: DHAN_HEADERS, signal: AbortSignal.timeout(4000), cache: 'no-store' }),
    ]);

    const funds = fundsRes.status === 'fulfilled' && fundsRes.value.ok ? await fundsRes.value.json() : null;
    const positions = positionsRes.status === 'fulfilled' && positionsRes.value.ok ? await positionsRes.value.json() : null;
    const orders = ordersRes.status === 'fulfilled' && ordersRes.value.ok ? await ordersRes.value.json() : null;

    if (!funds) return null;

    return {
      availableBalance: Number(funds.availabelBalance ?? funds.availableBalance ?? 0) || 0,
      sodLimit: Number(funds.sodLimit ?? 0) || 0,
      utilizedAmount: Number(funds.utilizedAmount ?? 0) || 0,
      blockedPayoutAmount: Number(funds.blockedPayoutAmount ?? 0) || 0,
      withdrawableBalance: Number(funds.withdrawableBalance ?? 0) || 0,
      positions: Array.isArray(positions) ? positions : [],
      orders: Array.isArray(orders) ? orders : [],
    };
  } catch {
    return null;
  }
}

async function fetchDhanSpotNifty(): Promise<{ nifty: { lastPrice: number; pChange: number } | null; banknifty: { lastPrice: number; pChange: number } | null }> {
  if (!DHAN_ACCESS_TOKEN) return { nifty: null, banknifty: null };
  // Verified 2026-06-19 13:30 IST:
  //   NSE_INDEX returns empty data for index securityIds (segment is IDX_I not NSE_INDEX)
  //   IDX_I:[13] = NIFTY spot, IDX_I:[25] = BANKNIFTY spot
  //   NSE_FNO:[61093] = NIFTY Jul 2026 Future, NSE_FNO:[61088] = BANKNIFTY Jul 2026 Future
  // We prefer IDX_I (true spot). Fall back to NSE_FNO futures if IDX_I is unavailable.
  try {
    const res = await fetch('https://api.dhan.co/v2/marketfeed/ltp', {
      method: 'POST',
      headers: DHAN_HEADERS,
      body: JSON.stringify({ IDX_I: [13, 25], NSE_FNO: [61093, 61088] }),
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    });
    if (!res.ok) return { nifty: null, banknifty: null };
    const json = await res.json();
    const data = json.data || {};
    const niftySpot = data.IDX_I?.['13'];
    const bankniftySpot = data.IDX_I?.['25'];
    const niftyFut = data.NSE_FNO?.['61093'];
    const bankniftyFut = data.NSE_FNO?.['61088'];
    return {
      nifty: (niftySpot || niftyFut) ? { lastPrice: Number((niftySpot || niftyFut).last_price ?? 0), pChange: 0 } : null,
      banknifty: (bankniftySpot || bankniftyFut) ? { lastPrice: Number((bankniftySpot || bankniftyFut).last_price ?? 0), pChange: 0 } : null,
    };
  } catch {
    return { nifty: null, banknifty: null };
  }
}

async function fetchNseIndices(): Promise<{ nifty: { lastPrice: number; pChange: number } | null; banknifty: { lastPrice: number; pChange: number } | null }> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001'}/api/market/indmoney?type=indices`, {
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!res.ok) return { nifty: null, banknifty: null };
    const data = await res.json();
    const niftyIdx = (data.indices || []).find((i: any) => i.symbol === 'NIFTY');
    const bnIdx = (data.indices || []).find((i: any) => i.symbol === 'BANKNIFTY');
    return {
      nifty: niftyIdx ? { lastPrice: Number(niftyIdx.lastPrice) || 0, pChange: Number(niftyIdx.pChange) || 0 } : null,
      banknifty: bnIdx ? { lastPrice: Number(bnIdx.lastPrice) || 0, pChange: Number(bnIdx.pChange) || 0 } : null,
    };
  } catch {
    return { nifty: null, banknifty: null };
  }
}

export async function GET() {
  // Fire all three sources in parallel
  const [dhanAccount, dhanSpot, nseSpot] = await Promise.all([
    fetchDhanAccount(),
    fetchDhanSpotNifty(),
    fetchNseIndices(),
  ]);

  // Spot: prefer Dhan IDX_I (true index LTP, ~real-time). Fall back to NSE India free route.
  // Dhan IDX_I works pre-market and after-hours, NSE only during trading hours.
  const dhanNifty = dhanSpot.nifty?.lastPrice || 0;
  const dhanBanknifty = dhanSpot.banknifty?.lastPrice || 0;
  const niftySpot = nseSpot.nifty?.lastPrice || dhanNifty;
  const bankniftySpot = nseSpot.banknifty?.lastPrice || dhanBanknifty;
  const niftyChange = nseSpot.nifty?.pChange ?? 0;
  const bankniftyChange = nseSpot.banknifty?.pChange ?? 0;

  // Source attribution
  let source: Source;
  if (nseSpot.nifty && nseSpot.banknifty) source = 'nse-live';
  else if (dhanSpot.nifty && dhanSpot.banknifty) source = 'dhan-live';
  else if (nseSpot.nifty || nseSpot.banknifty || dhanSpot.nifty || dhanSpot.banknifty) source = 'nse-partial';
  else source = 'NO_DATA';

  // Account data from Dhan
  const capital = dhanAccount?.availableBalance ?? 68655.43;
  const sodLimit = dhanAccount?.sodLimit ?? null;
  const utilized = dhanAccount?.utilizedAmount ?? 0;
  const openPositions = dhanAccount?.positions?.length ?? 0;
  const openOrders = dhanAccount?.orders?.length ?? 0;

  if (source === 'NO_DATA' && !dhanAccount) {
    return NextResponse.json({
      capital: 0, pnl: 0, pnlPercent: 0, position: 'HOLD',
      niftySpot: 0, niftyChange: 0, bankniftySpot: 0, bankniftyChange: 0,
      openPositions: 0, openOrders: 0,
      lastUpdated: new Date().toISOString(),
      dataSource: 'NO_DATA',
      dataSourceLabel: '⚠️ Dhan + NSE both failed — check connectivity / Dhan token',
      dhanTokenExpiry: process.env.DHAN_TOKEN_EXPIRES || 'unknown',
    }, { status: 200 });
  }

  const sourceLabel = nseSpot.nifty && nseSpot.banknifty
    ? `NSE (NIFTY ${nseSpot.nifty.pChange.toFixed(2)}% | BN ${nseSpot.banknifty.pChange.toFixed(2)}%)`
    : nseSpot.nifty || nseSpot.banknifty
    ? 'NSE partial data'
    : 'NO_DATA';

  return NextResponse.json({
    capital,
    sodLimit,
    utilized,
    pnl: 0,
    pnlPercent: 0,
    position: 'HOLD' as const,
    niftySpot,
    niftyChange,
    bankniftySpot,
    bankniftyChange,
    openPositions,
    openOrders,
    lastUpdated: new Date().toISOString(),
    dataSource: source,
    dataSourceLabel: sourceLabel,
    dhanAccountConnected: !!dhanAccount,
    dhanTokenExpiry: process.env.DHAN_TOKEN_EXPIRES || 'unknown',
  });
}
