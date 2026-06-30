import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const WATCHLIST_PATH = join(process.cwd(), 'data', 'watchlist.json');

interface WatchlistEntry {
  symbol: string;
  name: string;
  addedAt: string;
}

interface WatchlistFile {
  indian: WatchlistEntry[];
  us: WatchlistEntry[];
}

function readWatchlist(): WatchlistFile {
  if (!existsSync(WATCHLIST_PATH)) {
    return { indian: [], us: [] };
  }
  try {
    return JSON.parse(readFileSync(WATCHLIST_PATH, 'utf-8'));
  } catch {
    return { indian: [], us: [] };
  }
}

function writeWatchlist(data: WatchlistFile) {
  writeFileSync(WATCHLIST_PATH, JSON.stringify(data, null, 2));
}

// Symbol validation against our universe files
function lookupSymbol(ticker: string, region: 'IN' | 'US'): { symbol: string; name: string } | null {
  const upper = ticker.toUpperCase();
  const filename = region === 'IN' ? 'nifty50.json' : 'nasdaq100.json';
  const universePath = join(process.cwd(), 'data', filename);
  if (!existsSync(universePath)) return { symbol: upper, name: upper };
  try {
    const universe = JSON.parse(readFileSync(universePath, 'utf-8'));
    const found = (universe.stocks || []).find((s: any) => s.symbol === upper);
    if (found) return { symbol: found.symbol, name: found.name };
  } catch {}
  // Allow free-form for US (we may want non-NASDAQ100 stocks)
  if (region === 'US') return { symbol: upper, name: upper };
  return null; // Reject free-form Indian tickers (must be NIFTY 50 constituent)
}

export async function GET() {
  return NextResponse.json(readWatchlist());
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { ticker, region, action } = body;
    const reg = (region === 'IN' || region === 'indian') ? 'indian' : 'us';
    const wl = readWatchlist();
    const upper = String(ticker || '').toUpperCase();

    if (action === 'add') {
      const lookup = lookupSymbol(upper, reg === 'indian' ? 'IN' : 'US');
      if (!lookup) {
        return NextResponse.json({ error: `Ticker ${upper} not found in NIFTY 50 universe` }, { status: 400 });
      }
      const exists = wl[reg].some(w => w.symbol === lookup.symbol);
      if (exists) {
        return NextResponse.json({ error: `${upper} already in ${reg} watchlist` }, { status: 409 });
      }
      wl[reg].push({ symbol: lookup.symbol, name: lookup.name, addedAt: new Date().toISOString() });
      writeWatchlist(wl);
      return NextResponse.json({ ok: true, watchlist: wl });
    }

    if (action === 'remove') {
      wl[reg] = wl[reg].filter(w => w.symbol !== upper);
      writeWatchlist(wl);
      return NextResponse.json({ ok: true, watchlist: wl });
    }

    return NextResponse.json({ error: 'action must be add or remove' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'bad request' }, { status: 400 });
  }
}
