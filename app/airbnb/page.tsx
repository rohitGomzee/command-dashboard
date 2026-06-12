'use client'

import { Home, DollarSign, Users, Star, Calendar, Wrench } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const listings = [
  {
    id: 1,
    name: '🌅 Ganges View Heritage Haveli',
    location: 'Dashashwamedh, Old Varanasi',
    rating: 4.92,
    reviews: 127,
    price: 3500,
    occupancy: 78,
    revenue: 89500,
    status: 'active',
    bookings: 12,
  },
  {
    id: 2,
    name: '✨ Rooftop Serenity near Kashi Vishwanath',
    location: 'Godowlia, Varanasi',
    rating: 4.87,
    reviews: 94,
    price: 2800,
    occupancy: 65,
    revenue: 62400,
    status: 'active',
    bookings: 9,
  },
  {
    id: 3,
    name: '🕉️ Spiritual Stay with Breakfast',
    location: 'Assi Ghat, Varanasi',
    rating: 4.95,
    reviews: 156,
    price: 3200,
    occupancy: 85,
    revenue: 98200,
    status: 'active',
    bookings: 14,
  },
]

const upcomingBookings = [
  { guest: 'Priya S.', dates: 'Jun 12-15', property: 'Ganges View Haveli', amount: '₹10,500', status: 'confirmed' },
  { guest: 'Michael T.', dates: 'Jun 15-20', property: 'Rooftop Serenity', amount: '₹14,000', status: 'confirmed' },
  { guest: 'Anjali M.', dates: 'Jun 18-22', property: 'Spiritual Stay', amount: '₹12,800', status: 'pending' },
  { guest: 'David L.', dates: 'Jun 20-25', property: 'Ganges View Haveli', amount: '₹17,500', status: 'confirmed' },
]

const tasks = [
  { task: 'Update photos for Rooftop Serenity', priority: 'high', due: 'Tomorrow', completed: false },
  { task: 'Respond to review from Guest #4521', priority: 'medium', due: 'Today', completed: false },
  { task: 'Schedule deep cleaning for Unit 3', priority: 'medium', due: 'Jun 15', completed: false },
  { task: 'Restock welcome baskets', priority: 'low', due: 'Jun 18', completed: true },
]

export default function AirbnbPage() {
  const summary = {
    totalRevenue: listings.reduce((sum, l) => sum + l.revenue, 0),
    avgOccupancy: Math.round(listings.reduce((sum, l) => sum + l.occupancy, 0) / listings.length),
    avgRating: (listings.reduce((sum, l) => sum + l.rating, 0) / listings.length).toFixed(2),
    totalReviews: listings.reduce((sum, l) => sum + l.reviews, 0),
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card px-4 py-3 lg:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Home className="h-6 w-6 text-primary" />
            <div>
              <h1 className="font-mono text-lg font-semibold tracking-tight text-foreground">Airbnb Hustle</h1>
              <p className="text-xs text-muted-foreground">Varanasi Properties • 3 Active Listings</p>
            </div>
          </div>
          <Badge variant="outline" className="border-positive/20 text-positive">
            ₹{(summary.totalRevenue / 100000).toFixed(1)}L in June
          </Badge>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-4 lg:p-6">
        <div className="mx-auto max-w-[1800px] space-y-4">
          
          {/* Summary Metrics */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Total Revenue (Jun)</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">₹{(summary.totalRevenue / 1000).toFixed(0)}K</p>
                  <p className="mt-1 text-xs text-positive">+18.5% vs May</p>
                </div>
                <DollarSign className="h-5 w-5 text-positive" />
              </div>
              <Progress value={78} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Avg Occupancy</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{summary.avgOccupancy}%</p>
                  <p className="mt-1 text-xs text-positive">+12% vs last month</p>
                </div>
                <Users className="h-5 w-5 text-primary" />
              </div>
              <Progress value={summary.avgOccupancy} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Avg Rating</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{summary.avgRating}</p>
                  <p className="mt-1 text-xs text-positive">+0.03 vs last month</p>
                </div>
                <Star className="h-5 w-5 text-warning" />
              </div>
              <Progress value={96} className="mt-3 h-1" />
            </Card>

            <Card className="rounded-lg border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Total Reviews</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-foreground">{summary.totalReviews}</p>
                  <p className="mt-1 text-xs text-muted-foreground">+23 this month</p>
                </div>
                <Users className="h-5 w-5 text-primary" />
              </div>
              <Progress value={85} className="mt-3 h-1" />
            </Card>
          </section>

          {/* Property Listings */}
          <section>
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Property Listings</h2>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Property</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Location</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Price/Night</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Occupancy</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Rating</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Revenue (Jun)</TableHead>
                    <TableHead className="h-9 font-mono text-[11px] uppercase tracking-wider text-muted-foreground text-right">Bookings</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {listings.map((listing) => (
                    <TableRow key={listing.id} className="border-border">
                      <TableCell>
                        <div>
                          <p className="font-mono text-sm font-medium text-foreground">{listing.name}</p>
                          <Badge variant="outline" className="mt-1 h-4 text-[9px]">Active</Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{listing.location}</TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">₹{listing.price.toLocaleString('en-IN')}</TableCell>
                      <TableCell className="font-mono text-sm text-right">
                        <div className="flex items-center justify-end gap-2">
                          <span>{listing.occupancy}%</span>
                          <Progress value={listing.occupancy} className="h-1 w-20" />
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-sm text-right">
                        <div className="flex items-center justify-end gap-1 text-warning">
                          <Star className="h-3 w-3 fill-current" />
                          {listing.rating}
                        </div>
                        <p className="text-[11px] text-muted-foreground">{listing.reviews} reviews</p>
                      </TableCell>
                      <TableCell className="font-mono text-sm text-right text-positive">₹{(listing.revenue / 1000).toFixed(1)}K</TableCell>
                      <TableCell className="font-mono text-sm text-right text-foreground">{listing.bookings}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </section>

          {/* Upcoming Bookings & Tasks */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Upcoming Bookings */}
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-primary" />
                    <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Upcoming Bookings</h2>
                  </div>
                  <Badge variant="outline" className="text-xs">{upcomingBookings.length} bookings</Badge>
                </div>
              </div>
              <div className="divide-y divide-border">
                {upcomingBookings.map((booking, i) => (
                  <div key={i} className="flex items-center justify-between p-3 hover:bg-muted/30">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
                        <span className="font-mono text-xs font-medium">{booking.guest.charAt(0)}</span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{booking.guest}</p>
                        <p className="text-xs text-muted-foreground">{booking.dates} • {booking.property}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-medium text-foreground">{booking.amount}</p>
                      <Badge variant={booking.status === 'confirmed' ? 'default' : 'secondary'} className="mt-1 h-4 text-[9px]">
                        {booking.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Maintenance Tasks */}
            <Card className="rounded-lg border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-5 w-5 text-primary" />
                    <h2 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">Tasks</h2>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {tasks.filter(t => !t.completed).length} pending
                  </Badge>
                </div>
              </div>
              <div className="divide-y divide-border">
                {tasks.map((item, i) => (
                  <div key={i} className="flex items-center justify-between p-3 hover:bg-muted/30">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        readOnly
                        className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                      />
                      <div>
                        <p className={cn("text-sm", item.completed ? "text-muted-foreground line-through" : "text-foreground")}>
                          {item.task}
                        </p>
                        <p className="text-xs text-muted-foreground">Due: {item.due}</p>
                      </div>
                    </div>
                    <Badge variant="outline" className={cn(
                      "h-5 text-[10px]",
                      item.priority === 'high' ? "border-negative/20 text-negative" :
                      item.priority === 'medium' ? "border-warning/20 text-warning" :
                      "border-border text-muted-foreground"
                    )}>
                      {item.priority.toUpperCase()}
                    </Badge>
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

function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(' ')
}
