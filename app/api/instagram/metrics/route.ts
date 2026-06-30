/**
 * /api/instagram/metrics
 *
 * Reads from the content engine to surface real per-handle data.
 * Until Meta Graph API is connected, the data comes from:
 *   - content-engine/{handle}/engagement-log.json (manually updated or polled)
 *   - content-engine/{handle}/posts/ (post staging folders)
 *
 * When Meta API tokens are added, swap the engagement fetcher to live calls.
 */

import { NextResponse } from 'next/server';
import { readFileSync, readdirSync, existsSync, statSync } from 'fs';
import { join, relative } from 'path';

export const dynamic = 'force-dynamic';

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || 'C:\\Users\\Rohit\\.openclaw\\workspace';
const CONTENT_ENGINE = join(WORKSPACE_ROOT, 'content-engine');

interface PostMeta {
  post_id: string;
  handle: string;
  created_at: string;
  scheduled_for?: string;
  status: 'draft' | 'pending_approval' | 'posted' | 'failed';
  topic: 'cricket' | 'f1' | 'football';
  event_type: 'upcoming' | 'ongoing' | 'recent';
  event_title: string;
  image?: { filename: string; style: string; image_pollinations_url: string; source_url?: string; author?: string; license?: string };
  carousel?: {
    enabled?: boolean;
    slide_count?: number;
    format?: 'single' | 'carousel';
    slides?: Array<{
      role: 'hero' | 'context' | 'stat' | 'cta' | 'signature';
      filename: string;
      image_pollinations_url?: string;
      source_url?: string;
      author?: string;
      license?: string;
    }>;
  };
  format?: 'single' | 'carousel';
  engagement?: {
    impressions_24h?: number | null;
    reach_24h?: number | null;
    likes?: number | null;
    comments?: number | null;
    shares?: number | null;
    saves?: number | null;
    last_polled?: string | null;
  };
  posted_at?: string | null;
  approval?: {
    status?: 'pending' | 'approved' | 'rejected';
    decided_at?: string | null;
    decided_via?: string | null;
    approver?: string | null;
    notes?: string | null;
  };
}

function safeReadJson(path: string): any | null {
  try {
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return null;
  }
}

function listPostFolders(handleDir: string): { date: string; slug: string; fullPath: string; meta: PostMeta | null }[] {
  const out: { date: string; slug: string; fullPath: string; meta: PostMeta | null }[] = [];
  if (!existsSync(handleDir)) return out;
  const postsRoot = join(handleDir, 'posts');
  if (!existsSync(postsRoot)) return out;
  const dateFolders = readdirSync(postsRoot).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  for (const date of dateFolders) {
    const datePath = join(postsRoot, date);
    if (!statSync(datePath).isDirectory()) continue;
    const slugs = readdirSync(datePath);
    for (const slug of slugs) {
      const fullPath = join(datePath, slug);
      if (!statSync(fullPath).isDirectory()) continue;
      const meta = safeReadJson(join(fullPath, 'post-meta.json'));
      out.push({ date, slug, fullPath, meta });
    }
  }
  // Sort newest first
  out.sort((a, b) => (b.date + b.slug).localeCompare(a.date + a.slug));
  return out;
}

function buildHandleData(handleSlug: string, displayName: string) {
  const handleDir = join(CONTENT_ENGINE, handleSlug);
  const engagement = safeReadJson(join(handleDir, 'engagement-log.json')) || { totals: {} };
  const postFolders = listPostFolders(handleDir);

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const posts_last_7d = postFolders.filter((p) => {
    const d = new Date(p.date).getTime();
    return now - d <= 7 * dayMs;
  }).length;
  const posts_last_30d = postFolders.filter((p) => {
    const d = new Date(p.date).getTime();
    return now - d <= 30 * dayMs;
  }).length;

  const recentPosts = postFolders
    .slice(0, 12)
    .map((p) => {
      const captionFile = join(p.fullPath, 'caption.txt');
      const hashtagsFile = join(p.fullPath, 'hashtags.txt');
      let caption = '';
      let hashtags = '';
      try {
        caption = readFileSync(captionFile, 'utf-8').trim();
      } catch {}
      try {
        hashtags = readFileSync(hashtagsFile, 'utf-8').trim();
      } catch {}
      const captionFirstLine = caption.split('\n')[0] || p.meta?.event_title || '';
      // Carousel detection: post-meta has "carousel.slides" or multiple image files
      const slides = p.meta?.carousel?.slides || [];
      const slideCount = slides.length || (existsSync(join(p.fullPath, 'image-1.jpg')) || existsSync(join(p.fullPath, 'image-2.jpg')) ? 1 : 0);
      const isCarousel = (p.meta?.format === 'carousel') || slideCount > 1;
      const firstSlide = slides[0];
      const firstSlideUrl = firstSlide?.image_pollinations_url || p.meta?.image?.image_pollinations_url || null;
      // Compute the post path relative to content-engine root (for API calls)
      const relPath = relative(CONTENT_ENGINE, p.fullPath).replace(/\\/g, '/');
      return {
        id: p.meta?.post_id || `${p.date}-${p.slug}`,
        slug: p.slug,
        date: p.date,
        post_path: relPath,
        topic: p.meta?.topic,
        event_type: p.meta?.event_type,
        title: p.meta?.event_title || p.slug,
        caption_preview: captionFirstLine.slice(0, 200),
        hashtags_preview: hashtags.split(/\s+/).filter(Boolean).slice(0, 8).join(' '),
        image_filename: firstSlide?.filename || p.meta?.image?.filename || 'image.jpg',
        image_pollinations_url: firstSlideUrl,
        image_source: firstSlide?.source_url || p.meta?.image?.source_url || null,
        image_author: firstSlide?.author || p.meta?.image?.author || null,
        image_license: firstSlide?.license || p.meta?.image?.license || null,
        format: p.meta?.format || (isCarousel ? 'carousel' : 'single_image'),
        slide_count: slideCount || 1,
        status: p.meta?.status || 'draft',
        approval_status: p.meta?.approval?.status || 'pending',
        approval_decided_at: p.meta?.approval?.decided_at || null,
        approval_decided_via: p.meta?.approval?.decided_via || null,
        likes: p.meta?.engagement?.likes ?? null,
        comments: p.meta?.engagement?.comments ?? null,
        reach: p.meta?.engagement?.reach_24h ?? null,
        shares: p.meta?.engagement?.shares ?? null,
        saves: p.meta?.engagement?.saves ?? null,
        posted_at: p.meta?.posted_at || null,
      };
    });

  // Top posts by engagement (when data exists)
  const topPosts = postFolders
    .filter((p) => p.meta?.engagement?.likes != null)
    .sort((a, b) => (b.meta?.engagement?.likes || 0) - (a.meta?.engagement?.likes || 0))
    .slice(0, 5)
    .map((p) => ({
      id: p.meta?.post_id,
      title: p.meta?.event_title,
      date: p.date,
      topic: p.meta?.topic,
      likes: p.meta?.engagement?.likes,
      comments: p.meta?.engagement?.comments,
    }));

  return {
    handle: '@' + displayName,
    display_name: displayName,
    config: engagement?.handle ? 'configured' : 'pending_setup',
    totals: {
      ...(engagement?.totals || {}),
      posts_total: postFolders.length,
      posts_last_7d,
      posts_last_30d,
    },
    recent_posts: recentPosts,
    top_posts: topPosts,
    meta_api_configured: !!(engagement?.meta_api_configured),
    last_updated: engagement?.last_updated || null,
  };
}

export async function GET() {
  try {
    const handles = [
      buildHandleData('decodedscoreboard', 'thedecodedscoreboard'),
      buildHandleData('dailyedge-india', 'thedailyedge.india'),
    ];

    // Aggregate across all handles
    const totals = handles.reduce(
      (acc, h) => {
        acc.posts_total += h.totals.posts_total || 0;
        acc.posts_last_7d += h.totals.posts_last_7d || 0;
        acc.posts_last_30d += h.totals.posts_last_30d || 0;
        return acc;
      },
      { posts_total: 0, posts_last_7d: 0, posts_last_30d: 0 }
    );

    return NextResponse.json({
      handles,
      totals,
      sources: {
        decodedscoreboard_news: 'cricbuzz, espncricinfo, motorsport, autosport, bbc, espn',
        dailyedge_india_news: 'tbd',
        image_gen: 'pollinations.ai (FLUX, free, no key)',
        meta_api: 'not connected',
      },
      lastUpdate: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('[instagram/metrics] Error:', error);
    return NextResponse.json(
      { error: 'Failed to read content engine', message: error?.message },
      { status: 500 }
    );
  }
}
