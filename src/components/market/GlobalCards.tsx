'use client';

import { useGlobalIndices } from '@/lib/query-client';
import { TrendingUp, TrendingDown, Loader2 } from 'lucide-react';

interface IndexCard {
  id: string;
  symbol: string;
  name: string;
  region: 'IN' | 'US' | 'CRYPTO';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  source?: string;  // nse-live | dhan | yahoo-finance | delta | etc.
  error?: string;
  lastUpdated: string;
}

interface GlobalCardsProps {
  onSelect: (card: IndexCard) => void;
}

export function GlobalCards({ onSelect }: GlobalCardsProps) {
  // TanStack Query handles dedup, polling, error state.
  // 5s interval matches the upstream /api/market/global-indices cadence.
  const { data, isLoading, dataUpdatedAt, isError } = useGlobalIndices(5_000);
  const indices = data?.indices ?? [];
  const lastRefresh = dataUpdatedAt ? new Date(dataUpdatedAt) : null;

  if (isLoading && indices.length === 0) {
    return (
      <div className="flex items-center justify-center py-6 text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 mr-2 animate-spin motion-reduce:animate-none" />
        Loading global indices…
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
          Global Markets
        </h2>
        {lastRefresh && (
          <span className="text-xs text-slate-500">
            Last update: {lastRefresh.toLocaleTimeString()} · 5s refresh
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {indices.map(card => {
          const up = (card.changePercent ?? 0) >= 0;
          const hasData = card.price != null;
          // Anomaly threshold per asset class. IN indices move 0.5-1%/day normally;
          // US and crypto can move more. Anything above threshold = "spike" worth highlighting.
          const spikeThreshold = card.region === 'IN' ? 1.0 : card.region === 'US' ? 1.5 : 3.0;
          const isSpike = hasData && card.changePercent != null && Math.abs(card.changePercent) >= spikeThreshold;
          // Build a screen-reader-friendly label. "NIFTY 50, 24,013 rupees 10 paise, up 0.64 percent"
          // Indian prices spoken as rupees, US as dollars.
          const priceLabel = card.price != null
            ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(card.price)
            : 'no data';
          const changeLabel = card.changePercent != null
            ? `${up ? 'up' : 'down'} ${Math.abs(card.changePercent).toFixed(2)} percent${isSpike ? ', big move' : ''}`
            : '';
          const ariaLabel = `${card.name}, ${priceLabel}${changeLabel ? ', ' + changeLabel : ''}. ${hasData ? 'Click to view chart.' : card.error || 'No data available.'}`;
          return (
            <button
              key={card.id}
              onClick={() => onSelect(card)}
              disabled={!hasData}
              aria-label={ariaLabel}
              aria-disabled={!hasData}
              className={`relative text-left p-3 rounded-lg border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 ${
                hasData
                  ? isSpike
                    ? `bg-slate-900/80 ${up ? 'border-emerald-500/70 ring-1 ring-emerald-500/30' : 'border-red-500/70 ring-1 ring-red-500/30'} hover:border-indigo-500/60 cursor-pointer`
                    : 'bg-slate-900/60 border-slate-700 hover:border-indigo-500/60 hover:bg-slate-800 cursor-pointer'
                  : 'bg-slate-900/30 border-slate-800 opacity-50 cursor-not-allowed'
              }`}
            >
              {isSpike && (
                <span
                  className={`absolute top-1 right-1 text-[8px] font-bold px-1 py-0.5 rounded uppercase tracking-wider ${
                    up ? 'bg-emerald-500/30 text-emerald-300' : 'bg-red-500/30 text-red-300'
                  }`}
                  aria-hidden="true"
                >
                  spike
                </span>
              )}
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] text-slate-500 uppercase tracking-wider" aria-hidden="true">
                  {card.region === 'IN' ? '🇮🇳' : card.region === 'US' ? '🇺🇸' : '₿'}
                </span>
                <div className="flex items-center gap-1">
                  {hasData && card.source && (
                    <span
                      className="text-[8px] font-medium text-slate-500 px-1 py-0.5 rounded bg-slate-800/60 uppercase tracking-wider"
                      title={`Data source: ${card.source}`}
                      aria-label={`Data source: ${card.source}`}
                    >
                      {card.source === 'nse-live' ? 'NSE' :
                       card.source === 'dhan' ? 'DHAN' :
                       card.source === 'dhan-live' ? 'DHAN' :
                       card.source === 'yahoo-finance' ? 'YAHOO' :
                       card.source === 'yahoo-finance-fallback' ? 'Y!' :
                       card.source === 'alpha-vantage-fallback' ? 'AV' :
                       card.source === 'indmoney' ? 'IM' :
                       card.source === 'delta' ? 'Δ' :
                       card.source}
                    </span>
                  )}
                  {hasData && (
                    up ? (
                      <TrendingUp className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3 h-3 text-red-400" aria-hidden="true" />
                    )
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400 mb-1 truncate" aria-hidden="true">{card.name}</div>
              <div className="text-sm font-bold text-slate-100" aria-hidden="true">
                {hasData
                  ? card.price!.toLocaleString('en-IN', { maximumFractionDigits: 2 })
                  : card.error?.includes('rate') ? 'Rate limited' : '—'}
              </div>
              {hasData && card.changePercent != null ? (
                <div className={`text-[11px] font-medium mt-0.5 ${up ? 'text-emerald-400' : 'text-red-400'}`} aria-hidden="true">
                  {up ? '▲' : '▼'} {Math.abs(card.changePercent).toFixed(2)}%
                  <span className="text-slate-500 ml-1">
                    ({up ? '+' : ''}{card.change?.toFixed(2)})
                  </span>
                </div>
              ) : (
                <div className="text-[10px] text-slate-600 mt-0.5 truncate">
                  {card.error ? card.error.slice(0, 40) : 'no data'}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
