'use client';

import { useMovers } from '@/lib/query-client';
import { ArrowUp, ArrowDown, Loader2 } from 'lucide-react';

interface MoverEntry {
  rank: number;
  symbol: string;
  name: string;
  region: 'IN' | 'US';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  securityId?: number;
}

interface MoversPanelProps {
  onSelect: (m: MoverEntry) => void;
}

export function MoversPanel({ onSelect }: MoversPanelProps) {
  // TanStack Query: 5s polling, dedup, auto error handling.
  const { data, isLoading } = useMovers(5_000);

  if (isLoading && !data) {
    return (
      <div className="flex items-center justify-center py-6 text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 mr-2 animate-spin motion-reduce:animate-none" />
        Loading movers…
      </div>
    );
  }

  const renderMoverList = (movers: MoverEntry[], type: 'gainer' | 'loser') => {
    if (!movers || movers.length === 0) {
      return (
        <div className="text-slate-500 text-xs py-4 text-center">
          No data available
        </div>
      );
    }
    return (
      <div className="space-y-1">
        {movers.map(m => {
          // Strict directional check: only `> 0` is up (green), `< 0` is down (red),
          // `=== 0` is neutral. Previously we used `>= 0` which made zero-change
          // rows render green even in the losers column when upstream data was missing.
          const pct = m.changePercent;
          const up = pct != null && pct > 0;
          const down = pct != null && pct < 0;
          const isBigMove = pct != null && Math.abs(pct) >= 3;
          // SR-friendly label: 'INFY, 1,452 rupees 30 paise, down 6.75 percent, hot mover'
          const priceLabel = m.price != null
            ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(m.price)
            : 'no data';
          const changeLabel = pct != null
            ? `${up ? 'up' : down ? 'down' : 'unchanged'} ${Math.abs(pct).toFixed(2)} percent`
            : '';
          const ariaLabel = `${m.symbol}, ${m.name}, ${priceLabel}${changeLabel ? ', ' + changeLabel : ''}${isBigMove ? ', hot mover' : ''}. Click to view chart.`;
          return (
            <button
              key={m.symbol}
              onClick={() => onSelect(m)}
              aria-label={ariaLabel}
              className="w-full text-left flex items-center justify-between gap-2 p-2 rounded hover:bg-slate-800 transition-colors motion-reduce:transition-none group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className={`shrink-0 ${up ? 'text-emerald-400' : down ? 'text-red-400' : 'text-slate-500'}`} aria-hidden="true">
                  {up ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100 truncate group-hover:text-indigo-300" aria-hidden="true">
                      {m.symbol}
                    </span>
                    {isBigMove && (
                      <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-amber-500/20 text-amber-400 uppercase tracking-wider" aria-hidden="true">
                        hot
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate" aria-hidden="true">{m.name}</div>
                </div>
              </div>
              <div className="text-right shrink-0" aria-hidden="true">
                <div className="text-sm font-semibold text-slate-200">
                  {m.price?.toLocaleString('en-IN', { maximumFractionDigits: 2 }) ?? '—'}
                </div>
                <div className={`text-[11px] font-medium ${
                  up ? 'text-emerald-400' : down ? 'text-red-400' : 'text-slate-500'
                }`}>
                  {pct != null ? `${up ? '+' : ''}${pct.toFixed(2)}%` : '—'}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Indian movers */}
      <div className="bg-slate-900/40 border border-slate-700 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <span>🇮🇳</span>
            <span>NIFTY 50 Movers</span>
          </h3>
          <span className="text-[10px] text-slate-500">Dhan</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] text-emerald-400 uppercase tracking-wider mb-1 font-semibold">Top Gainers</div>
            {renderMoverList(data?.indian?.gainers, 'gainer')}
          </div>
          <div>
            <div className="text-[10px] text-red-400 uppercase tracking-wider mb-1 font-semibold">Top Losers</div>
            {renderMoverList(data?.indian?.losers, 'loser')}
          </div>
        </div>
      </div>

      {/* US movers */}
      <div className="bg-slate-900/40 border border-slate-700 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <span>🇺🇸</span>
            <span>US Movers (NASDAQ/S&P)</span>
          </h3>
          <span className="text-[10px] text-slate-500">Alpha Vantage</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] text-emerald-400 uppercase tracking-wider mb-1 font-semibold">Top Gainers</div>
            {renderMoverList(data?.us?.gainers, 'gainer')}
          </div>
          <div>
            <div className="text-[10px] text-red-400 uppercase tracking-wider mb-1 font-semibold">Top Losers</div>
            {renderMoverList(data?.us?.losers, 'loser')}
          </div>
        </div>
      </div>
    </div>
  );
}
