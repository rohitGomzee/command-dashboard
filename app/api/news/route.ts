import { NextRequest, NextResponse } from 'next/server';
import https from 'https';

// ============================================================================
// Categorized market news: National (India), International, Crypto
// 15 news per category, real-time from Google News RSS (free, no auth).
// Cached for 2 minutes per category to avoid hitting rate limits.
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

interface RawArticle {
  title: string;
  source: string;
  url: string;
  publishedAt: string;   // ISO
  timeAgo: string;       // human readable
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  url: string;
  timeAgo: string;
  publishedAt: string;
  impact: 'positive' | 'negative' | 'neutral';
  category: 'national' | 'international' | 'crypto';
  summary: string;
}

const CACHE = new Map<string, { at: number; payload: any }>();
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 min

const CATEGORY_QUERIES: Record<string, string[]> = {
  national: [
    'India stock market NSE BSE Nifty',
    'RBI monetary policy India economy',
    'India economy GDP inflation',
    'Indian rupee USD INR',
    'India corporate earnings',
    'Indian government policy',
  ],
  international: [
    'US Federal Reserve FOMC rates',
    'global stock market Dow Jones',
    'European Central Bank ECB',
    'China economy PBOC yuan',
    'global oil prices crude WTI Brent',
    'global currency markets dollar yen',
  ],
  crypto: [
    'Bitcoin BTC price news',
    'Ethereum ETH price news',
    'crypto regulation SEC',
    'cryptocurrency market DeFi',
    'crypto exchange Coinbase Binance',
    'blockchain Web3 NFT',
  ],
};

const POSITIVE = /\b(surge|soar|rally|jump|climb|gain|rise|recover|bounce|bullish|beat|upgrade|record high|breakout|outperform|profit|growth|strong|surge|approve|soars?|jumps?|climbs?|gains?|rises?|recovers?|bounces?|bullish|beats?|upgrades?|record high|breakouts?|outperforms?|profits?|growth|strong)\b/i;
const NEGATIVE = /\b(crash|tank|slump|plunge|fall|dip|drop|decline|slide|bearish|miss|downgrade|warning|sell-?off|loss|weakness|below|slip|correct|halts?|hack|steals?|ban|ban|reject|sue|fraud|investigation)\b/i;

function inferImpact(title: string): 'positive' | 'negative' | 'neutral' {
  const pos = (title.match(POSITIVE) || []).length;
  const neg = (title.match(NEGATIVE) || []).length;
  if (pos > neg) return 'positive';
  if (neg > pos) return 'negative';
  return 'neutral';
}

function summarize(title: string): string {
  // RSS doesn't give us body text; show the title as a single-line summary.
  return title.length > 140 ? title.slice(0, 137).trimEnd() + '…' : title;
}

function hashId(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return 'n' + Math.abs(h).toString(36);
}

function fetchRss(url: string, timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      method: 'GET',
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.setTimeout(timeoutMs);
    req.end();
  });
}

// Minimal RSS/Atom parser — extracts title, source, pubDate, link per item.
function parseRss(xml: string, maxItems = 30): RawArticle[] {
  const items: RawArticle[] = [];
  // Match <item>...</item> blocks (RSS 2.0)
  const itemRe = /<item[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = (extractTag(block, 'title') || '').replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim();
    const link = (extractTag(block, 'link') || extractTag(block, 'guid') || '').trim();
    const pubDate = (extractTag(block, 'pubDate') || extractTag(block, 'date') || '').trim();
    const source = (extractTag(block, 'source') || '').replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim() || 'Unknown';
    if (!title) continue;
    const parsedDate = pubDate ? new Date(pubDate) : new Date();
    items.push({
      title,
      source,
      url: link,
      publishedAt: parsedDate.toISOString(),
      timeAgo: timeAgo(parsedDate),
    });
    if (items.length >= maxItems) break;
  }
  return items;
}

function extractTag(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return null;
  return m[1].trim();
}

function timeAgo(date: Date): string {
  const now = Date.now();
  const diff = Math.max(0, now - date.getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

async function fetchCategory(category: string, limit = 15): Promise<{ news: NewsItem[]; errors: string[]; sources: string[]; ts: string }> {
  const queries = CATEGORY_QUERIES[category] || [];
  const errors: string[] = [];
  const sources: string[] = [];
  const allRaw: RawArticle[] = [];

  // Parallel fetch all queries (Google News RSS allows this within reason).
  const results = await Promise.allSettled(
    queries.map(async (q) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
      try {
        const xml = await fetchRss(url);
        const articles = parseRss(xml, 10);
        return { query: q, articles };
      } catch (e: any) {
        errors.push(`${q}: ${e?.message || 'fetch_error'}`);
        return { query: q, articles: [] as RawArticle[] };
      }
    })
  );

  // Dedup by title, keep newest first.
  const seen = new Set<string>();
  for (const r of results) {
    if (r.status === 'fulfilled') {
      sources.push(r.value.query);
      for (const a of r.value.articles) {
        const key = a.title.toLowerCase().slice(0, 80);
        if (seen.has(key)) continue;
        seen.add(key);
        allRaw.push(a);
      }
    }
  }

  // Sort by publishedAt desc, take top N.
  allRaw.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  const top = allRaw.slice(0, limit);

  const news: NewsItem[] = top.map((a, i) => ({
    id: hashId(category + ':' + a.title + ':' + a.publishedAt),
    title: a.title,
    source: a.source,
    url: a.url,
    timeAgo: a.timeAgo,
    publishedAt: a.publishedAt,
    impact: inferImpact(a.title),
    category: category as NewsItem['category'],
    summary: summarize(a.title),
  }));

  return { news, errors, sources, ts: new Date().toISOString() };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = (searchParams.get('category') || 'all').toLowerCase();
  const limit = Math.min(parseInt(searchParams.get('limit') || '15', 10) || 15, 50);

  // Cache key
  const cacheKey = `${category}:${limit}`;
  const cached = CACHE.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return NextResponse.json({ ...cached.payload, cached: true });
  }

  try {
    let payload: any;
    if (category === 'all') {
      const [n, i, c] = await Promise.all([
        fetchCategory('national', limit),
        fetchCategory('international', limit),
        fetchCategory('crypto', limit),
      ]);
      payload = {
        national: n,
        international: i,
        crypto: c,
        lastUpdate: new Date().toISOString(),
      };
    } else if (CATEGORY_QUERIES[category]) {
      const result = await fetchCategory(category, limit);
      payload = {
        [category]: result,
        lastUpdate: new Date().toISOString(),
      };
    } else {
      return NextResponse.json({ error: `unknown category: ${category}` }, { status: 400 });
    }

    CACHE.set(cacheKey, { at: Date.now(), payload });
    return NextResponse.json({ ...payload, cached: false });
  } catch (e: any) {
    console.error('[news] error:', e);
    return NextResponse.json({ error: e?.message || 'fetch failed' }, { status: 500 });
  }
}