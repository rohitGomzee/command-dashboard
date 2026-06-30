'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, Eye, Heart, MessageCircle, TrendingUp, Image as ImageIcon, Calendar, Hash, BarChart3, CheckCircle2, Clock, ExternalLink, ThumbsUp, ThumbsDown, Send, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { useModal } from '@/components/modal-provider'
import { HomeButton } from '@/components/home-button'
import { ImageGenWidget } from '@/components/instagram/ImageGenWidget'

interface InstagramHandle {
  handle: string
  display_name: string
  config: string
  totals: {
    posts_total?: number
    posts_last_7d?: number
    posts_last_30d?: number
    followers?: number
    following?: number
    engagement_rate_pct?: number
    reach_7d?: number
    impressions_7d?: number
  }
  recent_posts: Array<{
    id: string
    slug: string
    format?: 'single' | 'carousel'
    slide_count?: number
    approval_status?: 'pending' | 'approved' | 'rejected' | string
    date: string
    topic?: 'cricket' | 'f1' | 'football'
    event_type?: 'upcoming' | 'ongoing' | 'recent'
    title: string
    caption_preview: string
    hashtags_preview: string
    image_filename: string
    image_pollinations_url: string | null
    image_source?: string | null
    image_author?: string | null
    image_license?: string | null
    post_path?: string
    status: 'draft' | 'pending_approval' | 'posted' | 'failed'
    likes: number | null
    comments: number | null
    reach: number | null
    shares: number | null
    saves: number | null
    posted_at: string | null
  }>
  top_posts: Array<{
    id: string
    title: string
    date: string
    topic?: string
    likes: number | null
    comments: number | null
  }>
  meta_api_configured: boolean
  last_updated: string | null
}

interface InstagramData {
  handles: InstagramHandle[]
  totals: { posts_total: number; posts_last_7d: number; posts_last_30d: number }
  sources: Record<string, string>
  lastUpdate: string
}

const SPORT_ICON: Record<string, string> = {
  cricket: '🏏',
  f1: '🏎️',
  football: '⚽',
}
const SPORT_COLOR: Record<string, string> = {
  cricket: 'border-orange-500/40',
  f1: 'border-red-500/40',
  football: 'border-green-500/40',
}

export default function InstagramPage() {
  const modal = useModal()
  const queryClient = useQueryClient()
  const [selectedHandle, setSelectedHandle] = useState<string>('all')
  const [approving, setApproving] = useState<Record<string, boolean>>({})
  const [publishing, setPublishing] = useState<Record<string, boolean>>({})

  // TanStack Query: 15s polling for approval state, auto-refetch on mutations.
  const { data, isLoading: loading } = useQuery<InstagramData>({
    queryKey: ['instagram', 'metrics'],
    queryFn: async () => {
      const res = await fetch('/api/instagram/metrics', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch Instagram metrics');
      return res.json();
    },
    refetchInterval: 15_000,
  });

  async function decideApproval(postPath: string, decision: 'approved' | 'rejected' | 'pending', postId: string) {
    setApproving(prev => ({ ...prev, [postId]: true }))
    try {
      const res = await fetch('/api/instagram/approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postPath, decision, via: 'dashboard' }),
      })
      if (res.ok) {
        queryClient.invalidateQueries({ queryKey: ['instagram', 'metrics'] });
      }
    } catch (err) {
      console.error('Failed to set approval:', err)
    } finally {
      setApproving(prev => ({ ...prev, [postId]: false }))
    }
  }

  async function publishNow(postPath: string, postId: string) {
    setPublishing(prev => ({ ...prev, [postId]: true }))
    try {
      const res = await fetch('/api/instagram/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postPath }),
      })
      const j = await res.json()
      if (res.ok) {
        alert(`Posted! IG media ID: ${j.media_id}`)
        queryClient.invalidateQueries({ queryKey: ['instagram', 'metrics'] });
      } else {
        alert(`Failed: ${j.error || 'unknown'}`)
      }
    } catch (err: any) {
      alert(`Failed: ${err.message}`)
    } finally {
      setPublishing(prev => ({ ...prev, [postId]: false }))
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col">
        <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <HomeButton />
            <div className="flex h-8 w-8 items-center justify-center rounded bg-gradient-to-br from-purple-500 to-pink-500">
              <ImageIcon className="h-4 w-4 text-white" />
            </div>
            <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Instagram Analytics</h1>
          </div>
        </header>
        <main id="main-content" className="flex-1 p-6">
          <div className="animate-pulse motion-reduce:animate-none space-y-4">
            <div className="h-32 rounded-lg bg-card" />
            <div className="h-64 rounded-lg bg-card" />
          </div>
        </main>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex min-h-screen flex-col">
        <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
          <h1 className="font-mono text-lg font-semibold text-foreground">Instagram Analytics</h1>
        </header>
        <main id="main-content" className="flex-1 p-6 text-muted-foreground">Failed to load Instagram data.</main>
      </div>
    )
  }

  const visibleHandles =
    selectedHandle === 'all'
      ? data.handles
      : data.handles.filter((h) => h.display_name === selectedHandle)

  const openPost = (post: InstagramHandle['recent_posts'][0], handle: InstagramHandle) =>
    modal.show({
      kind: 'social',
      data: {
        id: post.id,
        title: post.title,
        platform: 'Instagram',
        engagement: (post.likes || 0) + (post.comments || 0),
        reach: post.reach || 0,
        postedAt: post.date,
        caption: post.caption_preview,
        handle: handle.handle,
        status: post.status,
        topic: post.topic,
        slug: post.slug,
        imageUrl: post.image_pollinations_url,
      },
    })

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HomeButton />
            <div className="flex h-8 w-8 items-center justify-center rounded bg-gradient-to-br from-purple-500 to-pink-500">
              <ImageIcon className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Instagram Analytics</h1>
              <p className="text-xs text-muted-foreground">
                {data.handles.map((h) => h.handle).join(' • ')} • AI-Automated content
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedHandle}
              onChange={(e) => setSelectedHandle(e.target.value)}
              className="h-8 rounded border border-border bg-card px-2 text-xs font-medium text-foreground"
            >
              <option value="all">All handles</option>
              {data.handles.map((h) => (
                <option key={h.display_name} value={h.display_name}>{h.handle}</option>
              ))}
            </select>
            <Badge variant="outline" className={data.handles.some((h) => !h.meta_api_configured) ? 'border-warning/20 text-warning' : 'border-primary/20 text-primary'}>
              Meta API: {data.handles.some((h) => h.meta_api_configured) ? 'Live' : 'Not connected'}
            </Badge>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">
          {/* Free AI image generator (Pollinations, no key) */}
          <ImageGenWidget />

          {/* Per-handle cards */}
          {visibleHandles.map((handle) => (
            <section key={handle.display_name}>
              <Card className="rounded-lg border-border bg-card p-0">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded bg-gradient-to-br from-purple-500 to-pink-500">
                      <ImageIcon className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <h2 className="font-mono text-base font-semibold text-foreground">{handle.handle}</h2>
                      <p className="text-xs text-muted-foreground">
                        {handle.config === 'pending_setup' ? (
                          <>⚠️ Config pending — content engine ready, awaiting Meta API token</>
                        ) : (
                          <>AI-automated content engine</>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      <Hash className="h-3 w-3 mr-1" />
                      {handle.totals.posts_total || 0} posts
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      <Calendar className="h-3 w-3 mr-1" />
                      {handle.totals.posts_last_7d || 0} / 7d
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Posts (7d)</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-foreground">{handle.totals.posts_last_7d || 0}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">target: {handle.totals.posts_total ? Math.max(1, Math.round(handle.totals.posts_total / 4)) : 1}/day</p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Posts (30d)</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-foreground">{handle.totals.posts_last_30d || 0}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">lifetime: {handle.totals.posts_total || 0}</p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Followers</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                      {handle.totals.followers ? handle.totals.followers.toLocaleString() : '—'}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {handle.meta_api_configured ? 'via Meta API' : 'awaiting Meta API'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Engagement</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                      {handle.totals.engagement_rate_pct ? `${handle.totals.engagement_rate_pct}%` : '—'}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {handle.totals.reach_7d ? `${handle.totals.reach_7d.toLocaleString()} reach / 7d` : 'awaiting data'}
                    </p>
                  </div>
                </div>
              </Card>

              {/* Recent posts */}
              <div className="mt-4">
                <Card className="rounded-lg border-border bg-card">
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <h3 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Recent Posts</h3>
                    <Badge variant="outline" className="text-[10px]">{handle.recent_posts.length} on record</Badge>
                  </div>
                  {handle.recent_posts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
                      <ImageIcon className="h-12 w-12 text-muted-foreground/40" />
                      <p className="text-sm text-muted-foreground">No posts generated yet</p>
                      <p className="text-xs text-muted-foreground/70 max-w-md">
                        Content engine is ready. Run <code className="rounded bg-muted px-1 py-0.5 text-[10px]">node generate-image.js</code> to create the first post, or wire the cron pipeline.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {handle.recent_posts.map((post) => (
                        <div
                          key={post.id}
                          className="flex cursor-pointer items-center justify-between p-4 transition-colors motion-reduce:transition-none hover:bg-muted/30"
                          onClick={() => openPost(post, handle)}
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 ${SPORT_COLOR[post.topic || ''] || 'border-border'} bg-muted`}>
                              <span className="text-2xl">{SPORT_ICON[post.topic || ''] || '📰'}</span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-medium text-foreground truncate">{post.title}</p>
                                <Badge variant="outline" className="text-[9px] h-4">
                                  {post.event_type?.toUpperCase() || 'DRAFT'}
                                </Badge>
                                <Badge variant="outline" className={`text-[9px] h-4 ${post.status === 'posted' ? 'border-positive/30 text-positive' : 'border-muted-foreground/30 text-muted-foreground'}`}>
                                  {post.status}
                                </Badge>
                                {post.format === 'carousel' && (
                                  <Badge variant="outline" className="text-[9px] h-4 border-primary/30 text-primary">
                                    <ImageIcon className="h-2.5 w-2.5 mr-0.5" />
                                    {post.slide_count} slides
                                  </Badge>
                                )}
                                {post.approval_status && post.approval_status !== 'pending' && (
                                  <Badge variant="outline" className={`text-[9px] h-4 ${post.approval_status === 'approved' ? 'border-positive/30 text-positive' : 'border-destructive/30 text-destructive'}`}>
                                    {post.approval_status === 'approved' ? '✓ Approved' : '✗ Rejected'}
                                  </Badge>
                                )}
                                {post.status === 'posted' && (
                                  <Badge variant="outline" className="text-[9px] h-4 border-positive/30 text-positive">
                                    <CheckCircle2 className="h-2.5 w-2.5 mr-0.5" />
                                    Live
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{post.caption_preview || '(no caption yet)'}</p>
                              {post.hashtags_preview && (
                                <p className="mt-0.5 truncate text-[10px] text-muted-foreground/70 font-mono">{post.hashtags_preview}</p>
                              )}
                              {post.image_source && (
                                <p className="mt-0.5 truncate text-[9px] text-muted-foreground/60">
                                  Photo: {post.image_author} / {post.image_license}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            {/* Approval buttons for non-posted posts */}
                            {post.status !== 'posted' && post.approval_status !== 'approved' && (
                              <button
                                onClick={(e) => { e.stopPropagation(); decideApproval(post.post_path ?? '', 'approved', post.id); }}
                                disabled={approving[post.id]}
                                className="flex items-center gap-1 rounded border border-positive/40 bg-positive/10 px-2 py-1 text-[10px] font-medium text-positive hover:bg-positive/20 disabled:opacity-50"
                              >
                                <ThumbsUp className="h-3 w-3" />
                                {approving[post.id] ? '...' : 'Approve'}
                              </button>
                            )}
                            {post.status !== 'posted' && post.approval_status !== 'rejected' && (
                              <button
                                onClick={(e) => { e.stopPropagation(); decideApproval(post.post_path ?? '', 'rejected', post.id); }}
                                disabled={approving[post.id]}
                                className="flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-[10px] font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
                              >
                                <ThumbsDown className="h-3 w-3" />
                                {approving[post.id] ? '...' : 'Reject'}
                              </button>
                            )}
                            {/* Publish Now button for approved-but-not-posted */}
                            {post.approval_status === 'approved' && post.status !== 'posted' && (
                              <button
                                onClick={(e) => { e.stopPropagation(); publishNow(post.post_path ?? '', post.id); }}
                                disabled={publishing[post.id]}
                                className="flex items-center gap-1 rounded bg-primary px-2 py-1 text-[10px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                              >
                                <Send className="h-3 w-3" />
                                {publishing[post.id] ? 'Posting...' : 'Publish Now'}
                              </button>
                            )}
                            {post.likes != null && (
                              <div className="text-right">
                                <p className="text-[10px] text-muted-foreground">Likes</p>
                                <p className="font-mono text-xs text-foreground">{post.likes.toLocaleString()}</p>
                              </div>
                            )}
                            {post.comments != null && (
                              <div className="text-right">
                                <p className="text-[10px] text-muted-foreground">Comments</p>
                                <p className="font-mono text-xs text-foreground">{post.comments.toLocaleString()}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </section>
          ))}

          {/* Sources & pipeline status */}
          <section>
            <Card className="rounded-lg border-border bg-card p-4">
              <h3 className="mb-3 font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Pipeline Status</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div>
                  <p className="text-muted-foreground">Image gen</p>
                  <p className="font-mono text-foreground">{data.sources.image_gen}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">@thedecodedscoreboard news</p>
                  <p className="font-mono text-foreground">{data.sources.decodedscoreboard_news}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">@thedailyedge.india news</p>
                  <p className="font-mono text-foreground">{data.sources.dailyedge_india_news || 'TBD — awaiting Rohit'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Meta API</p>
                  <p className="font-mono text-foreground">{data.sources.meta_api}</p>
                </div>
              </div>
              <div className="mt-4 rounded border border-dashed border-border p-3 text-xs text-muted-foreground">
                <p><strong>Next steps to make this page fully live:</strong></p>
                <ol className="mt-1 ml-4 list-decimal space-y-1">
                  <li>Convert @thedecodedscoreboard to Business or Creator account (Rohit, in-app, 5 min)</li>
                  <li>Create Meta app at developers.facebook.com + connect IG Business account</li>
                  <li>Add <code className="rounded bg-muted px-1">META_IG_ACCESS_TOKEN</code> + <code className="rounded bg-muted px-1">META_IG_BUSINESS_ID</code> to <code className="rounded bg-muted px-1">.env.local</code></li>
                  <li>Wire cron jobs: fetch-news every 4h, generate-post daily 6:30 AM IST, post at 8/12/18/22 IST</li>
                  <li>Confirm spec for @thedailyedge.india (topic, cadence, voice)</li>
                </ol>
              </div>
            </Card>
          </section>
        </div>
      </main>
    </div>
  )
}
