"use client";

import { useEffect, useState } from "react";
import { ExternalLink, TrendingUp, TrendingDown, Minus, RefreshCw, Globe2, Bitcoin, Landmark } from "lucide-react";

type Category = "national" | "international" | "crypto";

// News card sizing (07:30 design). Each card has fixed max height with internal
// scroll so all 3 cards align at the same height.
const CARD_MAX_HEIGHT = 500; // px — content scrolls inside if more than this

interface NewsItem {
  id: string;
  title: string;
  source: string;
  url: string;
  timeAgo: string;
  publishedAt: string;
  impact: "positive" | "negative" | "neutral";
  category: Category;
  summary: string;
}

interface NewsResponse {
  national: { news: NewsItem[]; ts: string };
  international: { news: NewsItem[]; ts: string };
  crypto: { news: NewsItem[]; ts: string };
  lastUpdate: string;
  cached?: boolean;
}

const CATEGORY_META: Record<Category, { label: string; icon: any; accent: string; description: string }> = {
  national: {
    label: "National News",
    icon: Landmark,
    accent: "from-blue-500/20 to-blue-500/5 border-blue-500/30",
    description: "India · NSE · RBI · GDP · INR",
  },
  international: {
    label: "International News",
    icon: Globe2,
    accent: "from-purple-500/20 to-purple-500/5 border-purple-500/30",
    description: "Fed · ECB · Crude · USD · Global equities",
  },
  crypto: {
    label: "Crypto News",
    icon: Bitcoin,
    accent: "from-orange-500/20 to-orange-500/5 border-orange-500/30",
    description: "BTC · ETH · Regulation · DeFi · Exchanges",
  },
};

const impactBadge = (impact: NewsItem["impact"]) => {
  if (impact === "positive") {
    return (
      <span className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-positive/15 text-positive shrink-0">
        <TrendingUp className="h-2.5 w-2.5" />
      </span>
    );
  }
  if (impact === "negative") {
    return (
      <span className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-negative/15 text-negative shrink-0">
        <TrendingDown className="h-2.5 w-2.5" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-muted text-muted-foreground shrink-0">
      <Minus className="h-2.5 w-2.5" />
    </span>
  );
};

function NewsCard({ category, items, loading, lastUpdate }: {
  category: Category;
  items: NewsItem[];
  loading: boolean;
  lastUpdate?: string;
}) {
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;

  return (
    <div className={`rounded-xl border bg-gradient-to-b ${meta.accent} bg-card overflow-hidden flex flex-col w-full`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/50">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-foreground/80" />
          <div>
            <h3 className="font-mono text-sm font-semibold text-foreground">{meta.label}</h3>
            <p className="font-mono text-[10px] text-muted-foreground">{meta.description}</p>
          </div>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
          {items.length}/15
        </span>
      </div>

      {/* Body — fixed maxHeight so all 3 cards align, internal scroll */}
      <div className="flex-1 overflow-y-auto" style={{ maxHeight: `${CARD_MAX_HEIGHT}px` }}>
        {loading && items.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin inline mr-2" />
            Loading {meta.label.toLowerCase()}…
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-muted-foreground">
            No news available.
          </div>
        ) : (
          <ol className="divide-y divide-border/30">
            {items.map((n, i) => (
              <li key={n.id}>
                <a
                  href={n.url || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex gap-2 px-4 py-2.5 hover:bg-muted/30 transition-colors group"
                >
                  <div className="flex flex-col items-center pt-0.5 w-5 shrink-0">
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{i + 1}</span>
                    {impactBadge(n.impact)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                      {n.title}
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                      <span className="font-medium truncate max-w-[140px]">{n.source}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums shrink-0">{n.timeAgo}</span>
                      <ExternalLink className="h-2.5 w-2.5 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </div>
                </a>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t border-border/30 text-[10px] text-muted-foreground font-mono flex items-center justify-between">
        <span>Source: Google News RSS</span>
        <span className="tabular-nums">{lastUpdate ? new Date(lastUpdate).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—"}</span>
      </div>
    </div>
  );
}

export function NewsSection({ showHeader = true, stacked = false }: { showHeader?: boolean; stacked?: boolean } = {}) {
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: any;

    const fetchNews = async () => {
      try {
        const r = await fetch(`/api/news?category=all&limit=15&t=${Date.now()}`, { cache: "no-store" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (!cancelled) {
          setData(j);
          setError(null);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "fetch failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchNews();
    // Refresh every 3 min (cache TTL is 2 min)
    timer = setInterval(fetchNews, 3 * 60 * 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <section className={stacked ? "space-y-3" : "space-y-3"}>
      {showHeader && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">
              Market News
            </h2>
          </div>
          {error && (
            <span className="text-[10px] text-negative font-mono">
              <RefreshCw className="h-3 w-3 inline mr-1" />
              {error}
            </span>
          )}
        </div>
      )}
      {/* stacked=true (07:30 design): vertical stack, all 3 cards equal-height via maxHeight per card. */}
      <div className={`grid gap-4 ${stacked ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'}`}>
        <NewsCard
          category="national"
          items={data?.national?.news || []}
          loading={loading}
          lastUpdate={data?.national?.ts}
        />
        <NewsCard
          category="international"
          items={data?.international?.news || []}
          loading={loading}
          lastUpdate={data?.international?.ts}
        />
        <NewsCard
          category="crypto"
          items={data?.crypto?.news || []}
          loading={loading}
          lastUpdate={data?.crypto?.ts}
        />
      </div>
    </section>
  );
}