/**
 * News sentiment factor.
 *
 * Fetches the dashboard's own /api/news (cached 2 min upstream, free Google
 * News RSS). Items carry an impact classification (positive/negative/neutral).
 *
 * Veto logic (conservative — only veto on a strong cluster, not 1-2 headlines):
 *  - signal bullish + >=4 negative high-impact items in the relevant category
 *      => VETO "NEWS_HEADWIND_BULL"  (don't buy into a falling knife of bad news)
 *  - signal bearish + >=4 positive high-impact items
 *      => VETO "NEWS_HEADWIND_BEAR"  (don't short into a wall of good news)
 *
 * Relevant category: 'indian' uses national + international; 'us' uses
 * international; 'btcusd' uses crypto. Falls through to neutral on fetch miss.
 */

import { FactorInput, FactorResult, NEUTRAL, jget, isBullish, isBearish } from './types';

const NEG_BEARISH_KEYWORDS = ['crash', 'plunge', 'sell-off', 'selloff', 'tumble', 'slump', ' rout', 'fear', 'panic', 'down ', 'drop', 'collapse', 'recession', 'rate hike', 'inflation surge'];
const POS_BULLISH_KEYWORDS = ['surge', 'soar', 'rally', 'jump', 'record high', 'gains', 'rises', 'rally', 'breakout', 'upside', 'boost', 'rally'];

/**
 * Tolerant array extractor. /api/news returns each category as either a plain
 * array OR an object like { news: [...] } / { items: [...] }. Never throws —
 * returns [] if the shape is unrecognized so the factor degrades to neutral.
 */
function asArray(node: any): any[] {
  if (Array.isArray(node)) return node;
  if (node && typeof node === 'object') {
    if (Array.isArray(node.news)) return node.news;
    if (Array.isArray(node.items)) return node.items;
    if (Array.isArray(node.articles)) return node.articles;
  }
  return [];
}

function relevantItems(news: any, market: FactorInput['market']): any[] {
  if (!news) return [];
  if (market === 'btcusd') return asArray(news.crypto);
  if (market === 'us') return asArray(news.international);
  // indian — union of national + international
  return [...asArray(news.national), ...asArray(news.international)];
}

export async function newsScoreFactor(input: FactorInput): Promise<FactorResult> {
  const news = await jget('/api/news', 6000);
  if (!news) return NEUTRAL('news', 'news feed unavailable', '/api/news');

  const items = relevantItems(news, input.market);
  if (items.length === 0) return NEUTRAL('news', 'no relevant news items', '/api/news');

  const bull = isBullish(input.signal);
  const bear = isBearish(input.signal);

  // High-impact counters (impact field is the feed's classification).
  let negCount = 0, posCount = 0;
  for (const it of items) {
    const impact = String(it?.impact || '').toLowerCase();
    const title = String(it?.title || '').toLowerCase();
    if (impact === 'negative' || NEG_BEARISH_KEYWORDS.some((k) => title.includes(k))) negCount++;
    else if (impact === 'positive' || POS_BULLISH_KEYWORDS.some((k) => title.includes(k))) posCount++;
  }

  const total = items.length;
  const score = Math.round((negCount / Math.max(total, 1)) * 100);

  if (bull && negCount >= 4) {
    return {
      name: 'news', ok: true, score,
      veto: `NEWS_HEADWIND_BULL: ${negCount} negative headlines in ${input.market} news (of ${total})`,
      detail: `${negCount} neg / ${posCount} pos / ${total} total`,
      source: '/api/news',
    };
  }
  if (bear && posCount >= 4) {
    return {
      name: 'news', ok: true, score,
      veto: `NEWS_HEADWIND_BEAR: ${posCount} positive headlines in ${input.market} news (of ${total})`,
      detail: `${posCount} pos / ${negCount} neg / ${total} total`,
      source: '/api/news',
    };
  }

  return {
    name: 'news', ok: true, score, veto: null,
    detail: `${negCount} neg / ${posCount} pos / ${total} total — no strong cluster against ${input.signal.type || input.signal.side || 'signal'}`,
    source: '/api/news',
  };
}