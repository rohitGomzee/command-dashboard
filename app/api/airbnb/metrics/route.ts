import { NextResponse } from 'next/server';

export async function GET() {
  try {
    // Mock data for Varanasi properties - will integrate with Airbnb API later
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
        upcomingBookings: 3,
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
        upcomingBookings: 2,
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
        upcomingBookings: 4,
      },
    ];

    // Revenue trend (last 6 months)
    const revenueData = [
      { month: 'Jan', revenue: 145000 },
      { month: 'Feb', revenue: 168000 },
      { month: 'Mar', revenue: 192000 },
      { month: 'Apr', revenue: 178000 },
      { month: 'May', revenue: 225000 },
      { month: 'Jun', revenue: 250100 },
    ];

    // Occupancy by week (June)
    const occupancyData = [
      { week: 'Week 1', occupancy: 72 },
      { week: 'Week 2', occupancy: 78 },
      { week: 'Week 3', occupancy: 65 },
      { week: 'Week 4', occupancy: 82 },
    ];

    // Summary metrics
    const summary = {
      totalRevenue: listings.reduce((sum, l) => sum + l.revenue, 0),
      avgOccupancy: Math.round(listings.reduce((sum, l) => sum + l.occupancy, 0) / listings.length),
      avgRating: (listings.reduce((sum, l) => sum + l.rating, 0) / listings.length).toFixed(2),
      totalReviews: listings.reduce((sum, l) => sum + l.reviews, 0),
      totalListings: listings.length,
      activeListings: listings.filter(l => l.status === 'active').length,
    };

    // Upcoming bookings
    const upcomingBookings = [
      { guest: 'Priya S.', dates: 'Jun 12-15', property: 'Ganges View Haveli', amount: '₹10,500', status: 'confirmed' },
      { guest: 'Michael T.', dates: 'Jun 15-20', property: 'Rooftop Serenity', amount: '₹14,000', status: 'confirmed' },
      { guest: 'Anjali M.', dates: 'Jun 18-22', property: 'Spiritual Stay', amount: '₹12,800', status: 'pending' },
      { guest: 'David L.', dates: 'Jun 20-25', property: 'Ganges View Haveli', amount: '₹17,500', status: 'confirmed' },
    ];

    // Maintenance tasks
    const tasks = [
      { task: 'Update photos for Rooftop Serenity', priority: 'high', due: 'Tomorrow', completed: false },
      { task: 'Respond to review from Guest #4521', priority: 'medium', due: 'Today', completed: false },
      { task: 'Schedule deep cleaning for Unit 3', priority: 'medium', due: 'Jun 15', completed: false },
      { task: 'Restock welcome baskets', priority: 'low', due: 'Jun 18', completed: true },
    ];

    return NextResponse.json({
      listings,
      summary,
      revenueData,
      occupancyData,
      upcomingBookings,
      tasks,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error fetching Airbnb metrics:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Airbnb metrics' },
      { status: 500 }
    );
  }
}
