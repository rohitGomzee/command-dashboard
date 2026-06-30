'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, CandlestickSeries, LineSeries, AreaSeries, HistogramSeries } from 'lightweight-charts';
import { X, ExternalLink, TrendingUp, TrendingDown, Newspaper, Zap, Send, Check, Loader2 } from 'lucide-react';

interface ChartModalProps {
  ticker: string;
  name?: string;
  region: 'IN' | 'US';
  securityId?: number;   // IN only — for Dhan OHLC lookup
  onClose: () => void;
}

interface NewsItem {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  timeAgo: string;
}

interface OHLCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

type ChartType = 'candle' | 'line' | 'area';

export function ChartModal({ ticker, name, region, securityId, onClose }: ChartModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<any>(null);
  const seriesRef = useRef<any>(null);
  const volSeriesRef = useRef<any>(null);
  const [chartType, setChartType] = useState<ChartType>('candle');
  const [candles, setCandles] = useState<OHLCandle[]>([]);
  const [loadingChart, setLoadingChart] = useState(true);
  const [chartError, setChartError] = useState<string | null>(null);

  const [news, setNews] = useState<NewsItem[]>([]);
  const [loadingNews, setLoadingNews] = useState(true);
  const [newsError, setNewsError] = useState<string | null>(null);

  // Hansal dispatch state
  const [dispatchStatus, setDispatchStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [dispatchMessage, setDispatchMessage] = useState<string | null>(null);

  const sendToHansal = async () => {
    if (!ticker || dispatchStatus === 'sending') return;
    setDispatchStatus('sending');
    setDispatchMessage(null);
    try {
      // Find current price from latest candle
      const last = candles[candles.length - 1];
      const first = candles[0];
      const changePct = last && first && first.open
        ? +(((last.close - first.open) / first.open) * 100).toFixed(2)
        : 0;
      const res = await fetch('/api/signals/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          events: [{
            source: 'chart-modal',
            symbol: ticker,
            name: name || '',
            region,
            securityId,
            changePercent: changePct,
            price: last?.close || 0,
            observedAt: new Date().toISOString(),
          }],
          threshold: 0,    // User-initiated, no threshold filter
          dryRun: false,
        }),
      });
      const data = await res.json();
      if (data.dispatched > 0) {
        setDispatchStatus('sent');
        setDispatchMessage(`Hansal notified (${data.results?.[0]?.duration_ms || '?'}ms)`);
        setTimeout(() => setDispatchStatus('idle'), 5000);
      } else if (data.skipped > 0) {
        setDispatchStatus('error');
        setDispatchMessage(data.skipped_reasons?.[0]?.reason || 'Skipped');
        setTimeout(() => setDispatchStatus('idle'), 5000);
      } else {
        setDispatchStatus('error');
        setDispatchMessage(data.error || 'Failed');
        setTimeout(() => setDispatchStatus('idle'), 5000);
      }
    } catch (e: any) {
      setDispatchStatus('error');
      setDispatchMessage(e?.message || 'Network error');
      setTimeout(() => setDispatchStatus('idle'), 5000);
    }
  };

  const [livePrice, setLivePrice] = useState<{ price: number; change: number; changePct: number } | null>(null);
  const [dataSource, setDataSource] = useState<string | null>(null);

  // ===== Escape key + click-outside =====
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  // ===== Fetch OHLC =====
  useEffect(() => {
    let cancelled = false;
    setLoadingChart(true);
    setChartError(null);

    const qs = new URLSearchParams({
      ticker,
      region,
      ...(region === 'IN' && securityId ? { securityId: String(securityId) } : {}),
    });

    fetch(`/api/market/ohlc?${qs}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        if (data.error || !data.candles || data.candles.length === 0) {
          setChartError(data.error || 'No chart data available');
        } else {
          setCandles(data.candles);
          setDataSource(data.source || null);
        }
        setLoadingChart(false);
      })
      .catch(e => {
        if (cancelled) return;
        setChartError(e?.message || 'Failed to load chart');
        setLoadingChart(false);
      });

    return () => { cancelled = true; };
  }, [ticker, region, securityId]);

  // ===== Fetch News =====
  useEffect(() => {
    let cancelled = false;
    setLoadingNews(true);
    setNewsError(null);

    fetch(`/api/market/news?ticker=${encodeURIComponent(ticker)}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        if (data.error) setNewsError(data.error);
        else setNews(data.articles || []);
        setLoadingNews(false);
      })
      .catch(e => {
        if (cancelled) return;
        setNewsError(e?.message || 'Failed to load news');
        setLoadingNews(false);
      });

    return () => { cancelled = true; };
  }, [ticker]);

  // ===== Build / update chart =====
  useEffect(() => {
    if (!containerRef.current || candles.length === 0) return;

    // Compute live price from last candle
    const last = candles[candles.length - 1];
    const first = candles[0];
    setLivePrice({
      price: last.close,
      change: +(last.close - first.open).toFixed(2),
      changePct: +(((last.close - first.open) / first.open) * 100).toFixed(2),
    });

    // Initialize chart once
    if (!chartRef.current) {
      const chart = createChart(containerRef.current, {
        width: containerRef.current.clientWidth,
        height: 400,
        layout: {
          background: { color: 'transparent' },
          textColor: '#9CA3AF',
          fontSize: 12,
        },
        grid: {
          vertLines: { color: 'rgba(148, 163, 184, 0.08)' },
          horzLines: { color: 'rgba(148, 163, 184, 0.08)' },
        },
        timeScale: {
          borderColor: 'rgba(148, 163, 184, 0.2)',
          timeVisible: true,
          secondsVisible: false,
        },
        rightPriceScale: {
          borderColor: 'rgba(148, 163, 184, 0.2)',
        },
        crosshair: {
          mode: 1,
          vertLine: { color: 'rgba(148, 163, 184, 0.4)', width: 1, style: 2 },
          horzLine: { color: 'rgba(148, 163, 184, 0.4)', width: 1, style: 2 },
        },
      });

      chartRef.current = chart;

      // Volume series always present (under candles)
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume_scale',
        color: 'rgba(99, 102, 241, 0.5)',
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volSeriesRef.current = volSeries;

      // Handle resize
      const resize = () => {
        if (containerRef.current && chartRef.current) {
          chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
        }
      };
      window.addEventListener('resize', resize);
      (chart as any)._resizeHandler = resize;
    }

    // Update or create main series based on chart type
    const chart = chartRef.current;
    if (seriesRef.current) {
      try { chart.removeSeries(seriesRef.current); } catch {}
      seriesRef.current = null;
    }

    let series: any;
    if (chartType === 'candle') {
      series = chart.addSeries(CandlestickSeries, {
        upColor: '#10B981',
        downColor: '#EF4444',
        borderUpColor: '#10B981',
        borderDownColor: '#EF4444',
        wickUpColor: '#10B981',
        wickDownColor: '#EF4444',
      });
      series.setData(candles.map(c => ({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })));
    } else if (chartType === 'line') {
      series = chart.addSeries(LineSeries, {
        color: '#6366F1',
        lineWidth: 2,
      });
      series.setData(candles.map(c => ({ time: c.time, value: c.close })));
    } else {
      series = chart.addSeries(AreaSeries, {
        topColor: 'rgba(99, 102, 241, 0.5)',
        bottomColor: 'rgba(99, 102, 241, 0.05)',
        lineColor: '#6366F1',
        lineWidth: 2,
      });
      series.setData(candles.map(c => ({ time: c.time, value: c.close })));
    }
    seriesRef.current = series;

    // Volume data
    if (volSeriesRef.current) {
      volSeriesRef.current.setData(
        candles.map(c => ({
          time: c.time,
          value: c.volume || 0,
          color: c.close >= c.open ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
        }))
      );
    }

    chart.timeScale().fitContent();

    return () => {
      // Cleanup on unmount only
    };
  }, [candles, chartType]);

  // Cleanup chart on unmount
  useEffect(() => {
    return () => {
      if (chartRef.current) {
        try {
          const handler = (chartRef.current as any)._resizeHandler;
          if (handler) window.removeEventListener('resize', handler);
          chartRef.current.remove();
        } catch {}
        chartRef.current = null;
        seriesRef.current = null;
        volSeriesRef.current = null;
      }
    };
  }, []);

  // ===== Render =====
  const up = (livePrice?.change ?? 0) >= 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700 bg-slate-800/50">
          <div className="flex items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 uppercase tracking-wider">{region === 'IN' ? 'NSE/BSE' : 'NASDAQ/NYSE'}</span>
                <span className="text-xl font-bold text-slate-100">{ticker}</span>
                {name && <span className="text-sm text-slate-400">{name}</span>}
              </div>
              {livePrice && (
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-2xl font-semibold text-slate-100">
                    {livePrice.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                  <span className={`flex items-center gap-1 text-sm font-medium ${up ? 'text-emerald-400' : 'text-red-400'}`}>
                    {up ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                    {up ? '+' : ''}{livePrice.change} ({up ? '+' : ''}{livePrice.changePct}%)
                  </span>
                  <span className="text-xs text-slate-500">since first candle</span>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={sendToHansal}
              disabled={dispatchStatus === 'sending'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors motion-reduce:transition-none ${
                dispatchStatus === 'sent'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : dispatchStatus === 'error'
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : dispatchStatus === 'sending'
                  ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  : 'bg-indigo-500 hover:bg-indigo-600 text-white'
              }`}
              title="Send this signal to Hansal for paper-trade evaluation"
            >
              {dispatchStatus === 'sending' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
              ) : dispatchStatus === 'sent' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              {dispatchStatus === 'sent' ? 'Hansal notified' :
               dispatchStatus === 'error' ? (dispatchMessage || 'Failed') :
               dispatchStatus === 'sending' ? 'Sending…' : 'Ask Hansal'}
            </button>
            <button
              onClick={onClose}
              aria-label="Close chart"
              className="text-slate-400 hover:text-slate-100 hover:bg-slate-700 rounded-lg p-2 transition-colors motion-reduce:transition-none"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Chart controls */}
        <div className="flex items-center gap-2 px-5 py-2 border-b border-slate-800 bg-slate-900/50">
          <span className="text-xs text-slate-500 mr-2">Chart:</span>
          {(['candle', 'line', 'area'] as ChartType[]).map(t => (
            <button
              key={t}
              onClick={() => setChartType(t)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors motion-reduce:transition-none ${
                chartType === t
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
              }`}
            >
              {t === 'candle' ? 'Candles' : t === 'line' ? 'Line' : 'Area'}
            </button>
          ))}
          <span className="ml-auto text-xs text-slate-500 flex items-center gap-2">
            {dataSource && (
              <span
                className="text-[10px] font-medium text-slate-400 px-1.5 py-0.5 rounded bg-slate-800/80 uppercase tracking-wider"
                title={`Data source: ${dataSource}`}
              >
                src: {dataSource}
              </span>
            )}
            {candles.length > 0 ? `${candles.length} candles` : ''}
          </span>
        </div>

        {/* Chart area */}
        <div className="px-5 py-3 bg-slate-900">
          {loadingChart ? (
            <div className="h-[400px] flex items-center justify-center text-slate-500">
              Loading chart…
            </div>
          ) : chartError ? (
            <div className="h-[400px] flex items-center justify-center text-red-400 text-sm">
              {chartError}
            </div>
          ) : (
            <div ref={containerRef} className="w-full" />
          )}
        </div>

        {/* News section */}
        <div className="border-t border-slate-700 bg-slate-800/30 flex-1 overflow-y-auto">
          <div className="px-5 py-3 sticky top-0 bg-slate-800/80 backdrop-blur z-10 border-b border-slate-700">
            <div className="flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-200">Latest news on {ticker}</h3>
              {news.length > 0 && <span className="text-xs text-slate-500">({news.length})</span>}
            </div>
          </div>
          <div className="px-5 py-3 space-y-2">
            {loadingNews ? (
              <div className="text-slate-500 text-sm py-4">Loading news…</div>
            ) : newsError ? (
              <div className="text-red-400 text-sm py-4">{newsError}</div>
            ) : news.length === 0 ? (
              <div className="text-slate-500 text-sm py-4">No recent news</div>
            ) : (
              news.map((n, i) => (
                <a
                  key={i}
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-3 rounded-lg bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/40 transition-colors motion-reduce:transition-none group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-slate-200 group-hover:text-indigo-300 line-clamp-2">{n.title}</div>
                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                        <span className="font-medium text-slate-400">{n.source}</span>
                        <span>•</span>
                        <span>{n.timeAgo}</span>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 shrink-0 mt-1" />
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
