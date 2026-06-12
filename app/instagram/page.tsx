'use client'

import { Users, Eye, Heart, MessageCircle, TrendingUp, Image as ImageIcon } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'

const metrics = {
  followers: 2347,
  following: 892,
  posts: 156,
  engagementRate: 4.8,
  reach7d: 8542,
  impressions7d: 12847,
  saves7d: 342,
  shares7d: 89,
}

const recentPosts = [
  { id: 1, caption: 'Morning vibes at the ghats 🌅', likes: 342, comments: 28, reach: 1247, type: 'image', date: 'Jun 7' },
  { id: 2, caption: 'Street food tour of Varanasi 🍛', likes: 289, comments: 19, reach: 982, type: 'carousel', date: 'Jun 5' },
  { id: 3, caption: 'Sunset boat ride ✨', likes: 456, comments: 34, reach: 1589, type: 'reel', date: 'Jun 3' },
]

export default function InstagramPage() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-gradient-to-br from-purple-500 to-pink-500">
              <ImageIcon className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Instagram Analytics</h1>
              <p className="text-xs text-muted-foreground">@yourhandle • Meta Basic Display</p>
            </div>
          </div>
          <Badge variant="outline" className="border-primary/20 text-primary">
            Mock Data • API Pending
          </Badge>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">
          
          {/* Metrics Grid */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Followers</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{metrics.followers.toLocaleString()}</p>
                  <p className="mt-1 text-xs text-positive">+127 this week</p>
                </div>
                <Users className="h-5 w-5 text-primary" />
              </div>
              <Progress value={78} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Reach (7d)</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{metrics.reach7d.toLocaleString()}</p>
                  <p className="mt-1 text-xs text-positive">+18.5% vs last week</p>
                </div>
                <Eye className="h-5 w-5 text-primary" />
              </div>
              <Progress value={65} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Engagement</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{metrics.engagementRate}%</p>
                  <p className="mt-1 text-xs text-positive">+0.3% vs last week</p>
                </div>
                <Heart className="h-5 w-5 text-pink-500" />
              </div>
              <Progress value={48} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Posts</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{metrics.posts}</p>
                  <p className="mt-1 text-xs text-muted-foreground">3 this week</p>
                </div>
                <MessageCircle className="h-5 w-5 text-primary" />
              </div>
              <Progress value={156 / 365 * 100} className="mt-3 h-1" />
            </Card>
          </section>

          {/* Growth Chart Placeholder */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="rounded-lg border-border bg-card p-4">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-primary" />
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Follower Growth</h2>
                </div>
                <Badge variant="outline" className="text-xs">Last 30 Days</Badge>
              </div>
              <div className="flex h-[200px] items-center justify-center rounded bg-muted/30">
                <p className="text-sm text-muted-foreground">Chart placeholder • Connect Meta Graph API</p>
              </div>
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="h-5 w-5 text-primary" />
                  <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Reach Trends</h2>
                </div>
                <Badge variant="outline" className="text-xs">Last 30 Days</Badge>
              </div>
              <div className="flex h-[200px] items-center justify-center rounded bg-muted/30">
                <p className="text-sm text-muted-foreground">Chart placeholder • Connect Meta Graph API</p>
              </div>
            </Card>
          </section>

          {/* Recent Posts */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Recent Posts</h2>
              </div>
              <div className="divide-y divide-border">
                {recentPosts.map((post) => (
                  <div key={post.id} className="flex items-center justify-between p-4 hover:bg-muted/30">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded bg-muted">
                        <ImageIcon className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div>
                        <p className="text-sm text-foreground">{post.caption}</p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{post.date}</span>
                          <span>•</span>
                          <Badge variant="outline" className="h-4 text-[9px]">{post.type}</Badge>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="font-mono text-sm font-medium text-foreground">{post.likes.toLocaleString()}</p>
                        <p className="text-[11px] text-muted-foreground">Likes</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-medium text-foreground">{post.comments.toLocaleString()}</p>
                        <p className="text-[11px] text-muted-foreground">Comments</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-medium text-foreground">{post.reach.toLocaleString()}</p>
                        <p className="text-[11px] text-muted-foreground">Reach</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </section>

        </div>
      </main>
    </div>
  )
}
