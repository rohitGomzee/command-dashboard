export type Trend = "up" | "down"

export interface Kpi {
  label: string
  value: string
  delta: string
  trend: Trend
  sub: string
  spark: number[]
}

export const kpis: Kpi[] = [
  {
    label: "Net P&L (Today)",
    value: "$1,284,920",
    delta: "+4.82%",
    trend: "up",
    sub: "vs. $1.22M prev close",
    spark: [42, 45, 43, 50, 48, 55, 60, 58, 64, 70, 68, 75],
  },
  {
    label: "Trading Volume",
    value: "$48.6M",
    delta: "+12.4%",
    trend: "up",
    sub: "8,412 executions",
    spark: [30, 34, 32, 40, 44, 41, 48, 52, 49, 55, 60, 63],
  },
  {
    label: "Open Positions",
    value: "327",
    delta: "-2.1%",
    trend: "down",
    sub: "$92.4M exposure",
    spark: [60, 58, 59, 55, 53, 54, 50, 48, 49, 47, 45, 44],
  },
  {
    label: "Win Rate",
    value: "68.3%",
    delta: "+1.6%",
    trend: "up",
    sub: "5d rolling avg",
    spark: [50, 52, 51, 54, 56, 55, 58, 60, 59, 62, 64, 66],
  },
  {
    label: "Avg Latency",
    value: "1.42ms",
    delta: "-0.18ms",
    trend: "up",
    sub: "order-to-fill",
    spark: [70, 66, 64, 60, 58, 55, 52, 50, 48, 45, 43, 41],
  },
  {
    label: "Sharpe Ratio",
    value: "2.74",
    delta: "+0.12",
    trend: "up",
    sub: "annualized 30d",
    spark: [40, 42, 45, 44, 48, 50, 52, 51, 55, 57, 60, 62],
  },
]

export interface HealthItem {
  name: string
  status: "operational" | "degraded" | "down"
  uptime: string
  load: number
}

export const healthItems: HealthItem[] = [
  { name: "Order Gateway", status: "operational", uptime: "99.998%", load: 34 },
  { name: "Market Data Feed", status: "operational", uptime: "99.991%", load: 58 },
  { name: "Risk Engine", status: "degraded", uptime: "99.842%", load: 81 },
  { name: "Settlement Service", status: "operational", uptime: "99.999%", load: 22 },
  { name: "FIX Connectivity", status: "operational", uptime: "99.987%", load: 46 },
  { name: "Clearing API", status: "down", uptime: "97.120%", load: 0 },
]

export interface Trade {
  id: string
  time: string
  symbol: string
  side: "BUY" | "SELL"
  qty: string
  price: string
  value: string
  pnl: string
  trend: Trend
  status: "Filled" | "Partial" | "Pending"
}

export const trades: Trade[] = [
  { id: "TX-90412", time: "14:32:08", symbol: "AAPL", side: "BUY", qty: "2,400", price: "$228.41", value: "$548,184", pnl: "+$12,840", trend: "up", status: "Filled" },
  { id: "TX-90411", time: "14:31:55", symbol: "NVDA", side: "SELL", qty: "1,800", price: "$142.07", value: "$255,726", pnl: "+$8,210", trend: "up", status: "Filled" },
  { id: "TX-90410", time: "14:31:40", symbol: "TSLA", side: "BUY", qty: "950", price: "$412.88", value: "$392,236", pnl: "-$3,420", trend: "down", status: "Partial" },
  { id: "TX-90409", time: "14:31:22", symbol: "MSFT", side: "BUY", qty: "1,200", price: "$438.12", value: "$525,744", pnl: "+$6,940", trend: "up", status: "Filled" },
  { id: "TX-90408", time: "14:31:03", symbol: "AMZN", side: "SELL", qty: "3,100", price: "$201.55", value: "$624,805", pnl: "-$1,180", trend: "down", status: "Pending" },
  { id: "TX-90407", time: "14:30:48", symbol: "META", side: "BUY", qty: "640", price: "$601.33", value: "$384,851", pnl: "+$15,620", trend: "up", status: "Filled" },
  { id: "TX-90406", time: "14:30:31", symbol: "GOOGL", side: "SELL", qty: "2,750", price: "$176.84", value: "$486,310", pnl: "+$4,055", trend: "up", status: "Filled" },
  { id: "TX-90405", time: "14:30:12", symbol: "AMD", side: "BUY", qty: "4,200", price: "$128.66", value: "$540,372", pnl: "-$2,310", trend: "down", status: "Partial" },
]

export const navSections = [
  {
    label: "Trading",
    items: [
      { name: "Overview", icon: "LayoutDashboard", active: true },
      { name: "Order Book", icon: "BookOpen" },
      { name: "Positions", icon: "Layers" },
      { name: "Executions", icon: "Zap" },
    ],
  },
  {
    label: "Operations",
    items: [
      { name: "System Health", icon: "Activity" },
      { name: "Risk & Limits", icon: "ShieldAlert" },
      { name: "Settlements", icon: "Wallet" },
      { name: "Reports", icon: "FileBarChart" },
    ],
  },
  {
    label: "Admin",
    items: [
      { name: "Connectivity", icon: "Network" },
      { name: "Settings", icon: "Settings" },
    ],
  },
] as const
