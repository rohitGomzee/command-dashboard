'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X, Loader2, Star } from 'lucide-react';

interface WatchEntry {
  symbol: string;
  name: string;
  addedAt: string;
}

interface LiveQuote {
  symbol: string;
  region: 'IN' | 'US';
  price: number | null;
  change: number | null;
  changePercent: number | null;
  prevClose: number | null;
  source: string;
}

interface WatchlistProps {
  onSelect: (item: { ticker: string; name: string; region: 'IN' | 'US' }) => void;
}

export function Watchlist({ onSelect }: WatchlistProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'indian' | 'us'>('indian');
  const [addTicker, setAddTicker] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Watchlist entries — TanStack Query, polled manually (CRUD via mutations)
  const { data: watchlistData } = useQuery<{ indian: WatchEntry[]; us: WatchEntry[] }>({
    queryKey: ['watchlist'],
    queryFn: async () => {
      const r = await fetch('/api/watchlist', { cache: 'no-store' });
      if (!r.ok) throw new Error('Failed to load watchlist');
      return r.json();
    },
    refetchInterval: 30_000,
  });
  const data = watchlistData || { indian: [], us: [] };

  // Live quotes for ALL watchlist symbols — fixes "no quote" for stable blue chips
  // (previously piggy-backed on top movers, which only included volatile stocks).
  // Cached 30s server-side; client polls every 30s.
  const { data: quotesResp } = useQuery<{ quotes: LiveQuote[] }>({
    queryKey: ['watchlist-quotes'],
    queryFn: async () => {
      const r = await fetch('/api/market/watchlist-quotes', { cache: 'no-store' });
      if (!r.ok) throw new Error('Failed to load quotes');
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
  });
  const quotes: Record<string, LiveQuote> = {};
  for (const q of quotesResp?.quotes || []) {
    quotes[q.symbol] = q;
  }

  const handleAdd = async () => {
    const ticker = addTicker.trim().toUpperCase();
    if (!ticker) return;
    setAdding(true);
    setAddError(null);
    try {
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, region: activeTab, action: 'add' }),
      });
      const body = await res.json();
      if (!res.ok) {
        setAddError(body.error || 'Failed to add');
      } else {
        setAddTicker('');
        queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      }
    } catch (e: any) {
      setAddError(e?.message || 'Network error');
    }
    setAdding(false);
  };

  const handleRemove = async (symbol: string) => {
    try {
      const res = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker: symbol, region: activeTab, action: 'remove' }),
      });
      const body = await res.json();
      if (res.ok) queryClient.invalidateQueries({ queryKey: ['watchlist'] });
    } catch {}
  };

  const renderList = (entries: WatchEntry[], region: 'IN' | 'US') => {
    if (entries.length === 0) {
      return (
        <div className="text-slate-500 text-xs py-4 text-center">
          No {region === 'IN' ? 'Indian' : 'US'} stocks in watchlist yet. Add one above.
        </div>
      );
    }
    return (
      <div className="space-y-1">
        {entries.map(e => {
          const q = quotes[e.symbol];
          const up = (q?.changePercent ?? 0) >= 0;
          return (
            <div key={e.symbol} className="group flex items-center gap-2 p-2 rounded hover:bg-slate-800 transition-colors motion-reduce:transition-none">
              <button
                onClick={() => onSelect({ ticker: e.symbol, name: e.name, region })}
                className="flex-1 min-w-0 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-100 group-hover:text-indigo-300 truncate">
                      {e.symbol}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{e.name}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold text-slate-200">
                      {q?.price != null ? q.price.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—'}
                    </div>
                    <div className={`text-[11px] font-medium ${q?.changePercent != null ? (up ? 'text-emerald-400' : 'text-red-400') : 'text-slate-600'}`}>
                      {q?.changePercent != null ? `${up ? '+' : ''}${q.changePercent.toFixed(2)}%` : 'no quote'}
                    </div>
                  </div>
                </div>
              </button>
              <button
                onClick={() => handleRemove(e.symbol)}
                aria-label={`Remove ${e.symbol}`}
                className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity motion-reduce:transition-none p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="bg-slate-900/40 border border-slate-700 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400" />
          Watchlist
        </h3>
        <div className="flex bg-slate-800 rounded p-0.5">
          <button
            onClick={() => setActiveTab('indian')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors motion-reduce:transition-none ${
              activeTab === 'indian' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🇮🇳 Indian
          </button>
          <button
            onClick={() => setActiveTab('us')}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors motion-reduce:transition-none ${
              activeTab === 'us' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🇺🇸 US
          </button>
        </div>
      </div>

      {/* Add input */}
      <div className="flex gap-2 mb-3">
        <input
          type="text"
          value={addTicker}
          onChange={(e) => setAddTicker(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
          placeholder={activeTab === 'indian' ? 'NIFTY 50 ticker (e.g. RELIANCE)' : 'US ticker (e.g. AAPL)'}
          className="flex-1 px-3 py-1.5 text-sm bg-slate-800 border border-slate-700 rounded text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
        />
        <button
          onClick={handleAdd}
          disabled={adding || !addTicker.trim()}
          className="px-3 py-1.5 bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white text-sm font-medium rounded flex items-center gap-1"
        >
          {adding ? <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none" /> : <Plus className="w-3 h-3" />}
          Add
        </button>
      </div>
      {addError && <div className="text-xs text-red-400 mb-2">{addError}</div>}

      {/* List */}
      {activeTab === 'indian' ? renderList(data.indian, 'IN') : renderList(data.us, 'US')}

      <div className="mt-3 pt-3 border-t border-slate-800 text-[10px] text-slate-500">
        {activeTab === 'indian'
          ? 'Indian tickers must be in NIFTY 50. Quotes refresh every 30s (Yahoo Finance).'
          : 'US tickers can be any symbol. Quotes refresh every 30s (Yahoo Finance).'}
      </div>
    </div>
  );
}
