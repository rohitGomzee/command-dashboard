import { NextResponse } from 'next/server';

export async function GET() {
  try {
    // Mock data for now - will integrate with Meta Graph API later
    const metrics = {
      followers: 2347,
      following: 892,
      posts: 156,
      engagementRate: 4.8,
      reach7d: 8542,
      impressions7d: 12847,
      saves7d: 342,
      shares7d: 89,
      profileViews7d: 1247,
      websiteClicks7d: 67,
    };

    // Follower growth data (last 9 days)
    const followerGrowth = [
      { date: 'Jun 1', followers: 2180 },
      { date: 'Jun 2', followers: 2195 },
      { date: 'Jun 3', followers: 2210 },
      { date: 'Jun 4', followers: 2235 },
      { date: 'Jun 5', followers: 2268 },
      { date: 'Jun 6', followers: 2295 },
      { date: 'Jun 7', followers: 2320 },
      { date: 'Jun 8', followers: 2335 },
      { date: 'Jun 9', followers: 2347 },
    ];

    // Engagement data (last 9 days)
    const engagementData = [
      { date: 'Jun 1', rate: 4.2 },
      { date: 'Jun 2', rate: 4.5 },
      { date: 'Jun 3', rate: 4.1 },
      { date: 'Jun 4', rate: 4.8 },
      { date: 'Jun 5', rate: 5.2 },
      { date: 'Jun 6', rate: 4.6 },
      { date: 'Jun 7', rate: 4.9 },
      { date: 'Jun 8', rate: 4.7 },
      { date: 'Jun 9', rate: 4.8 },
    ];

    // Recent posts
    const recentPosts = [
      { 
        id: 1, 
        caption: 'Morning vibes at the ghats 🌅', 
        likes: 342, 
        comments: 28, 
        reach: 1247, 
        saves: 45, 
        shares: 12, 
        date: 'Jun 7',
        type: 'image'
      },
      { 
        id: 2, 
        caption: 'Street food tour of Varanasi 🍛', 
        likes: 289, 
        comments: 19, 
        reach: 982, 
        saves: 38, 
        shares: 8, 
        date: 'Jun 5',
        type: 'carousel'
      },
      { 
        id: 3, 
        caption: 'Sunset boat ride ✨', 
        likes: 456, 
        comments: 34, 
        reach: 1589, 
        saves: 67, 
        shares: 23, 
        date: 'Jun 3',
        type: 'reel'
      },
    ];

    return NextResponse.json({
      metrics,
      followerGrowth,
      engagementData,
      recentPosts,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error fetching Instagram metrics:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Instagram metrics' },
      { status: 500 }
    );
  }
}
