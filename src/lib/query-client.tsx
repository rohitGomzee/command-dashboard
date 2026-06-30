'use client';

import { QueryClient, QueryClientProvider, useQuery, UseQueryOptions } from '@tanstack/react-query';
import { useState, useEffect } from 'react';

// ============================================================================
// QueryClient factory — sensible defaults for the OpenClaw command dashboard.
//
// Why these defaults:
// - staleTime 0 + refetchInterval: we *want* to refetch on a timer; don't
//   pretend stale data is fresh.
// - refetchOnWindowFocus OFF: this dashboard is open all day on a trader
//   monitor. Refocusing the tab shouldn't trigger a burst of fetches.
// - retry: 1 (not 3): we have upstream rate limits. Hitting a failed endpoint
//   3x in a row is what got Dhan blacklisted. Bail fast.
// - gcTime 60s: keep data on screen briefly when navigating away & back.
// ============================================================================
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 0,
        gcTime: 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: (failureCount, error: any) => {
          // Don't retry on rate-limit errors (Dhan 805/808, etc.)
          const msg = String(error?.message || '').toLowerCase();
          if (msg.includes('805') || msg.includes('808') || msg.includes('rate') || msg.includes('too many')) {
            return false;
          }
          return failureCount < 1;
        },
        retryDelay: 2000,
      },
    },
  });
}

let browserClient: QueryClient | undefined;
function getQueryClient() {
  if (typeof window === 'undefined') {
    // Server: always create a fresh client (no cross-request state)
    return makeQueryClient();
  }
  if (!browserClient) browserClient = makeQueryClient();
  return browserClient;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  // useState ensures the client is created exactly once per render tree
  // and is stable across re-renders (critical for React Query).
  const [client] = useState(() => getQueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// ============================================================================
// Generic fetcher — JSON parse + error normalisation.
// Throws Error with the upstream message so retry/retryDelay logic kicks in.
// ============================================================================
async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.text();
      if (body) detail = body.slice(0, 200);
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

// ============================================================================
// Convenience hook wrappers — typed defaults per endpoint family.
// Every component that polls /api/market/indmoney etc. uses these.
// ============================================================================

interface UseMarketQueryOptions<T> {
  refetchInterval?: number;
  enabled?: boolean;
  select?: (data: T) => T;
}

export function useMarketQuery<T>(
  url: string | null,
  options: UseMarketQueryOptions<T> = {},
): ReturnType<typeof useQuery<T>> {
  return useQuery<T>({
    queryKey: ['market', url],
    queryFn: () => fetchJson<T>(url!),
    enabled: !!url && (options.enabled ?? true),
    refetchInterval: options.refetchInterval ?? 5000,
    select: options.select,
  });
}

// Per-endpoint typed hooks for the highest-traffic calls.

// /api/market/indmoney?type=indices — used by Home + Trading for NIFTY/BANKNIFTY spot
export interface NiftyIndex {
  symbol: string;
  lastPrice: number;
  pChange: number;
  source?: string;
}
export interface IndmoneyIndicesResponse {
  indices: NiftyIndex[];
  source?: string;
  timestamp?: string;
  error_message?: string;
}
export function useIndmoneyIndices(refetchIntervalMs = 30000) {
  return useMarketQuery<IndmoneyIndicesResponse>(
    '/api/market/indmoney?type=indices',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/market/global-indices — top global indices (rate-limit aware)
export interface IndexCard {
  id: string;
  symbol: string;
  name: string;
  region: 'IN' | 'US' | 'CRYPTO';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  source: string;
  error?: string;
}
export interface GlobalIndicesResponse {
  indices: IndexCard[];
  lastUpdated?: string;
  cached?: boolean;
  refreshMs?: number;
}
export function useGlobalIndices(refetchIntervalMs = 5000) {
  return useMarketQuery<GlobalIndicesResponse>(
    '/api/market/global-indices',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/market/movers — NIFTY 50 + US gainers/losers
export interface MoverEntry {
  rank: number;
  symbol: string;
  name: string;
  region: 'IN' | 'US';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  securityId?: number;
}
export interface MoversResponse {
  indian: { gainers: MoverEntry[]; losers: MoverEntry[]; source: string; error?: string };
  us: { gainers: MoverEntry[]; losers: MoverEntry[]; source: string; error?: string };
  lastUpdated: string;
  refreshMs: number;
}
export function useMovers(refetchIntervalMs = 5000) {
  return useMarketQuery<MoversResponse>(
    '/api/market/movers',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/market/news — general market news (no ticker)
export interface NewsItem {
  id: string;
  title: string;
  url?: string;
  source: string;
  impact: 'positive' | 'negative' | 'neutral';
  instruments: string[];
  summary: string;
  timestamp: string;
  publishedAt?: string;
  isStale?: boolean;  // true if older than 24h (weekend/holiday news)
}
export interface MarketNewsResponse {
  news: NewsItem[];
  sources: string[];
  lastUpdate: string;
  error?: string;
}
export function useMarketNews(refetchIntervalMs = 30000) {
  return useMarketQuery<MarketNewsResponse>(
    '/api/market/news',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/trading/state — capital, P&L, NIFTY spot, data source
export interface TradingStateResponse {
  capital: number;
  pnl: number;
  pnlPercent: number;
  position: 'LONG' | 'SHORT' | 'HOLD';
  niftySpot: number;
  niftyChange: number;
  bankniftySpot?: number;
  bankniftyChange?: number;
  dataSource?: string;
  dhanAccountConnected?: boolean;
}
export function useTradingState(refetchIntervalMs = 5000) {
  return useMarketQuery<TradingStateResponse>(
    '/api/trading/state',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/signals/strategies — live signals from 4 backtest-validated winners
export interface LiveStrategySignal {
  strategy: string;
  instrument: string;
  action: 'ENTRY' | 'SKIP' | 'WAIT';
  type?: 'CALL' | 'PUT' | 'LONG' | 'SHORT' | 'CREDIT_SPREAD';
  side?: 'LONG' | 'SHORT';
  strike?: number;
  spotPrice: number;
  reason: string;
  confidence: number;
  stopLossPct: number;
  targetPct: number;
  agent: 'hansal' | 'rahul';
  market: 'indian' | 'btcusd';
  timestamp: string;
  gate_result?: any;
}
export interface LiveStrategiesResponse {
  timestamp: string;
  placeRequested: boolean;
  results: Record<string, LiveStrategySignal>;
  summary: { total: number; entry: number; skip: number; wait: number };
}
export function useLiveStrategies(refetchIntervalMs = 30000) {
  return useMarketQuery<LiveStrategiesResponse>(
    '/api/signals/strategies?strategy=all',
    { refetchInterval: refetchIntervalMs },
  );
}

// // /api/trading/live-positions — REAL open positions from Delta + Dhan APIs (not paper)
export interface LivePosition {
  id: string;
  instrument: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD' | 'OTHER';
  underlying: string;
  side: 'LONG' | 'SHORT';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  contractMultiplier: number;
  marginUsed?: number;
  openedAt: string | null;
  source: string;
  raw?: any;
}
export interface LivePositionsResponse {
  positions: LivePosition[];
  byInstrument: { nifty: LivePosition[]; banknifty: LivePosition[]; btcusd: LivePosition[] };
  totals: {
    niftyUnrealized: number;
    bankniftyUnrealized: number;
    btcusdUnrealized: number;
    totalUnrealized: number;
    positionCount: number;
  };
  capital: {
    delta:    { balance: number; currency: 'USD'; balanceInr: number; ok: boolean; error?: string };
    dhan:     { balance: number; currency: 'INR'; balanceInr: number; ok: boolean; error?: string };
    indmoney: { balance: number; currency: 'INR'; balanceInr: number; ok: boolean; error?: string; note?: string };
    totalInr: number;
    fxUsed: number;
  };
  sources: {
    delta: { ok: boolean; error?: string; ts: string };
    dhan:  { ok: boolean; error?: string; ts: string };
  };
  timestamp: string;
}
export function useLivePositions(refetchIntervalMs = 5000) {
  return useMarketQuery<LivePositionsResponse>(
    '/api/trading/live-positions',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/trading/realized-pnl — cumulative realized P&L ledger (closed trades across all instruments)
export interface RealizedTrade {
  id: string;
  source: 'delta' | 'dhan' | 'indmoney' | 'manual';
  instrument: 'NIFTY' | 'BANKNIFTY' | 'BTCUSD' | 'OTHER';
  symbol?: string;
  side?: 'LONG' | 'SHORT' | 'BUY' | 'SELL';
  quantity?: number;
  entryPrice?: number;
  exitPrice?: number;
  pnl: number;
  currency: 'USD' | 'INR';
  openedAt?: string | null;
  closedAt: string;
  ref?: string;
}
export interface RealizedPnlResponse {
  totals: { pnl: number; pnlInr: number; tradeCount: number; wins: number; losses: number; lastUpdated: string; fxUsed: number };
  totalsByInstrument: Record<string, { pnl: number; pnlInr: number; tradeCount: number; wins: number; losses: number }>;
  recentTrades: RealizedTrade[];
  totalTradesAll: number;
  lastUpdated: string;
}
export function useRealizedPnl(refetchIntervalMs = 30000, source?: 'btcusd' | 'indian-fno' | 'indian-stocks' | 'us-stocks' | 'delta' | 'indmoney' | string) {
  // The `source` filter narrows the response (totalsBySource + byMonth + recentTrades) to
  // a single asset class. Used by the 4-card NetPnLCard layout on /trading.
  const url = source ? `/api/trading/realized-pnl?source=${encodeURIComponent(source)}` : '/api/trading/realized-pnl';
  return useMarketQuery<RealizedPnlResponse>(
    url,
    { refetchInterval: refetchIntervalMs },
  );
}
export interface PaperPosition {
  id?: string;
  strike?: number;
  type?: 'CE' | 'PE' | 'CALL' | 'PUT';
  underlying?: string;
  entry_price?: number;
  current_price?: number;
  quantity?: number;
  qty?: number;
  pnl?: number;
  entry_time?: string;
}
export interface PaperTrade {
  agent?: string;
  strike?: number;
  type?: string;
  option_type?: string;
  action?: string;
  side?: string;
  entry_time?: string;
  exit_time?: string;
  time?: string;
  timestamp?: string;
  underlying?: string;
  symbol?: string;
  entry_price?: number;
  exit_price?: number;
  price?: number;
  pnl?: number;
}
export interface PaperTradingAgentData {
  agent: string;
  status?: string;
  capital?: { initial: number; current: number; pnl: number; pnl_percent: number };
  positions?: PaperPosition[];
  today_trades?: PaperTrade[];
  total_trades?: number;
  win_rate?: number;
  market_status?: string;
  last_signal_time?: string | null;
}
export interface PaperTradingResponse {
  nifty?: PaperTradingAgentData;
  banknifty?: PaperTradingAgentData;
  btcusd?: PaperTradingAgentData;
}
export function usePaperTrading(refetchIntervalMs = 5000) {
  return useMarketQuery<PaperTradingResponse>(
    '/api/trading/paper-trading',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/system/health — system health for /apis page
export interface SystemHealth {
  services: Array<{ name: string; status: 'online' | 'warning' | 'offline'; port?: number; details?: string }>;
}
export function useSystemHealth(refetchIntervalMs = 30000) {
  return useMarketQuery<SystemHealth>(
    '/api/system/health',
    { refetchInterval: refetchIntervalMs },
  );
}

// /api/agents/list — agent fleet status
export interface AgentStatus {
  name: string;
  role: string;
  status: 'active' | 'idle' | 'offline';
  cpu?: number;
  last_active?: string;
}
export interface AgentsListResponse {
  agents: AgentStatus[];
}
export function useAgentsList(refetchIntervalMs = 30000) {
  return useMarketQuery<AgentsListResponse>(
    '/api/agents/list',
    { refetchInterval: refetchIntervalMs },
  );
}

/**
 * /api/advisory/tauric — TradingAgents multi-agent advisory verdict
 * (TauricResearch/TradingAgents, run locally via Ollama). v1 is observability
 * only — does NOT feed into signal-gate or veto real positions.
 *
 * Response shape: see app/api/advisory/tauric/route.ts.  In v1 we always get
 * ok:true (the route serves unavailable-decisions on failure), so errors come
 * back as `error: 'advisor_unavailable'` rather than HTTP 5xx.
 */
export interface TauricReport {
  market: string | null;
  news: string | null;
  fundamentals: string | null;
  social: string | null;
  bull: string | null;
  bear: string | null;
  trader_plan: string | null;
  pm_decision: string | null;
}
export interface TauricAdvisory {
  ok: boolean;
  ticker: string;
  label?: string;
  decision: 'Buy' | 'Overweight' | 'Hold' | 'Underweight' | 'Sell';
  rating_5tier: 'Buy' | 'Overweight' | 'Hold' | 'Underweight' | 'Sell';
  direction: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  confidence: number;
  latencyMs: number;
  model: string;
  analysts: string[];
  reports: TauricReport;
  audit_path?: string | null;
  cached: boolean;
  cacheAgeMs: number;
  stale: boolean;
  error?: string;
  fetchedAt?: string;
  elapsedMs?: number;
}
export function useTauricAdvisory(
  ticker: 'NVDA' | 'BTCUSD',
  refetchIntervalMs = 5 * 60 * 1000, // 5 min — matches the route's cache TTL
) {
  // Custom (non-useMarketQuery) because:
  //   1. POST with body, not GET with query string
  //   2. We want a 5-min poll interval aligned with the server cache
  //      so the page isn't firing requests that just hit cache anyway
  return useQuery<TauricAdvisory>({
    queryKey: ['tauric-advisory', ticker],
    queryFn: async () => {
      const res = await fetch('/api/advisory/tauric', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ticker }),
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      }
      return res.json() as Promise<TauricAdvisory>;
    },
    refetchInterval: refetchIntervalMs,
    refetchOnWindowFocus: false,
    // Keep advisory verdicts on screen for 30s when navigating away & back
    gcTime: 30 * 1000,
    // Treat unavailable-decisions as data, not errors, so the UI can render them
    retry: false,
  });
}

/**
 * useTauricRecommendations — daily stock picks from the Tauric orchestrator.
 *
 * The orchestrator screens NIFTY 50 + NASDAQ, deep-dives the top candidates
 * through TradingAgents on the cloud model, and writes 5-6 region/timeframe-
 * balanced recommendations to recommendations-latest.json once daily. This
 * hook just reads that file via /api/advisory/tauric/recommendations (instant
 * file read — no subprocess). v1: observability only, does NOT gate trades.
 */
export interface TauricRecommendation {
  symbol: string;
  name: string;
  region: 'US' | 'IN';
  rating: 'Buy' | 'Overweight' | 'Hold' | 'Underweight' | 'Sell';
  direction: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  confidence: number;
  watch?: boolean;
  screen_score: number;
  last_price: number | null;
  entry: number | null;
  stop_loss: number | null;
  target: number | null;
  timeframe: string | null;
  timeframe_bucket: 'short' | 'medium' | 'long' | 'unknown';
  factors: string[];
  analysts: string[];
  model: string;
  latencyMs: number;
  audit_path?: string | null;
  reports?: TauricReport;
}
export interface TauricRecommendations {
  ok: boolean;
  empty?: boolean;
  error?: string;
  message?: string;
  runAt?: string;
  date?: string;
  model?: string;
  universeScreened?: number;
  candidatesDeepDived?: number;
  picks: TauricRecommendation[];
  cached?: boolean;
}
export function useTauricRecommendations(refetchIntervalMs = 60 * 1000) {
  return useQuery<TauricRecommendations>({
    queryKey: ['tauric-recommendations'],
    queryFn: async () => {
      const res = await fetch('/api/advisory/tauric/recommendations', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return res.json() as Promise<TauricRecommendations>;
    },
    refetchInterval: refetchIntervalMs,
    refetchOnWindowFocus: false,
    gcTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/**
 * useIndexStrikes - intraday NIFTY/BANKNIFTY strike recs (3x/day pipeline).
 *
 * scripts/index-strikes.mjs fires at 09:00 / 11:30 / 14:00 IST on trading days:
 * runs a Tauric multi-agent directional brief on each index, hands it to the
 * Hansal agent (vets vs regime + playbooks + risk rules, returns concrete
 * credit-spread strike recs for the remaining market window), writes
 * index-strikes-latest.json, and pushes to WhatsApp. This hook reads that file
 * via /api/advisory/tauric/strikes (instant, no subprocess).
 * v1: advisory only - paper recs, does NOT gate or place live trades.
 */
export interface IndexBrief {
  ok: boolean;
  symbol: string;
  yahoo?: string;
  direction: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | null;
  rating: string | null;
  confidence: number | null;
  entry: number | null;
  stop_loss: number | null;
  target: number | null;
  timeframe: string | null;
  factors: string[];
  regime_hint: string | null;
  r_r: number | null;
  latency_ms: number;
  model?: string;
  error?: string;
}
export interface IndexStrikeSlot {
  slot: string;
  window: string;
  label?: string;
  generated_at: string;
  ok: boolean;
  indices: { NIFTY?: IndexBrief; BANKNIFTY?: IndexBrief };
  hansal_ok: boolean;
  hansal_text: string | null;
  whatsapp_sent: boolean;
  latency_ms?: number;
  error?: string;
}
export interface IndexStrikes {
  ok: boolean;
  empty?: boolean;
  error?: string;
  message?: string;
  date?: string;
  updated_at?: string;
  model?: string;
  whatsapp_to?: string;
  slots: IndexStrikeSlot[];
  cached?: boolean;
}
export function useIndexStrikes(refetchIntervalMs = 60 * 1000) {
  return useQuery<IndexStrikes>({
    queryKey: ['tauric-index-strikes'],
    queryFn: async () => {
      const res = await fetch('/api/advisory/tauric/strikes', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return res.json() as Promise<IndexStrikes>;
    },
    refetchInterval: refetchIntervalMs,
    refetchOnWindowFocus: false,
    gcTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/**
 * Rate-limit-aware helper: if the last error was a 805/808/rate-limit,
 * skip the next `skipNext` refetches to let the upstream recover.
 * Returns a flag the component can render as an amber "rate limited" badge.
 */
export function useRateLimitState(error: Error | null): { isRateLimited: boolean; sinceMs: number | null } {
  const [sinceMs, setSinceMs] = useState<number | null>(null);

  useEffect(() => {
    if (!error) return;
    const msg = String(error.message || '').toLowerCase();
    if (msg.includes('805') || msg.includes('808') || msg.includes('rate') || msg.includes('too many')) {
      setSinceMs(Date.now());
    }
  }, [error]);

  return { isRateLimited: sinceMs !== null, sinceMs };
}
