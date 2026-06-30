import { NextResponse } from 'next/server'

interface Position {
  symbol: string
  type: 'CALL' | 'PUT' | 'FUTURE'
  strike?: number
  entry: number
  current: number
  qty: number
  pnl: number
  pnlPercent: number
}

// DHAN API CONFIG (from .env.local — Dhan tokens are 24h, refresh daily)
const DHAN_CLIENT_ID = process.env.DHAN_CLIENT_ID || '1110924063'
const DHAN_ACCESS_TOKEN = process.env.DHAN_ACCESS_TOKEN || ''
const DHAN_BASE_URL = 'https://api.dhan.co'

// DELTA EXCHANGE API CONFIG (from .env.local). Public ticker endpoints are
// unauthenticated; keys only needed for authenticated calls. Never hardcode.
const DELTA_API_KEY = process.env.DELTA_API_KEY || ''
const DELTA_SECRET_KEY = process.env.DELTA_SECRET_KEY || ''
const DELTA_BASE_URL = 'https://api.delta.exchange'

export async function GET() {
  try {
    // Fetch from multiple sources in parallel
    const [dhanData, deltaData] = await Promise.allSettled([
      fetchDhanData(),
      fetchDeltaData(),
    ])

    const tradingData = {
      timestamp: new Date().toISOString(),
      nifty: dhanData.status === 'fulfilled' ? dhanData.value : null,
      crypto: deltaData.status === 'fulfilled' ? deltaData.value : null,
      errors: {
        dhan: dhanData.status === 'rejected' ? String(dhanData.reason) : null,
        delta: deltaData.status === 'rejected' ? String(deltaData.reason) : null,
      },
    }

    return NextResponse.json(tradingData)
  } catch (error) {
    return NextResponse.json(
      { status: 'error', error: String(error) },
      { status: 500 }
    )
  }
}

async function fetchDhanData() {
  try {
    // Fetch positions
    const positionsRes = await fetch(`${DHAN_BASE_URL}/positions`, {
      method: 'GET',
      headers: {
        'X-Dhan-Client-Id': DHAN_CLIENT_ID,
        'Authorization': `Bearer ${DHAN_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    })

    if (!positionsRes.ok) {
      console.error('Dhan API error:', positionsRes.status, await positionsRes.text())
      return getMockDhanData()
    }

    const positions = await positionsRes.json()

    // Fetch order book for recent trades
    const ordersRes = await fetch(`${DHAN_BASE_URL}/orders`, {
      method: 'GET',
      headers: {
        'X-Dhan-Client-Id': DHAN_CLIENT_ID,
        'Authorization': `Bearer ${DHAN_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    })

    const orders = ordersRes.ok ? await ordersRes.json() : []

    // Transform and calculate P&L
    const transformedPositions = transformDhanPositions(positions.data || positions)
    const totalPnl = transformedPositions.reduce((sum: number, pos: any) => sum + pos.pnl, 0)

    return {
      positions: transformedPositions,
      orders: orders.data || orders || [],
      totalPnl,
      capital: 68655, // TODO: Fetch from portfolio endpoint
    }
  } catch (error) {
    // Return mock data on error for now
    console.error('Dhan API error:', error)
    return getMockDhanData()
  }
}

async function fetchDeltaData() {
  try {
    // Use our existing /api/market/delta endpoint (no auth needed)
    const deltaRes = await fetch('http://localhost:3001/api/market/delta', {
      signal: AbortSignal.timeout(3000),
    })

    if (!deltaRes.ok) {
      throw new Error(`Delta API: ${deltaRes.status}`)
    }

    const btcData = await deltaRes.json()

    return {
      positions: [], // No active positions in paper trading
      btcPrice: btcData.price,
      btcChange: btcData.changePercent,
      signal: {
        symbol: 'BTCUSD',
        trend: btcData.changePercent > 2 ? 'STRONGLY BULLISH' : btcData.changePercent > 0 ? 'BULLISH' : 'BEARISH',
        recommendation: btcData.changePercent > 0 ? 'ACCUMULATE' : 'WAIT',
        levels: {
          support1: Math.round(btcData.price * 0.985),
          support2: Math.round(btcData.price * 0.970),
          resistance1: Math.round(btcData.price * 1.015),
          resistance2: Math.round(btcData.price * 1.030),
        }
      }
    }
  } catch (error) {
    console.error('Delta API error:', error)
    return getMockDeltaData()
  }
}

async function fetchBTCPrice() {
  try {
    const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', {
      signal: AbortSignal.timeout(3000),
    })
    const data = await res.json()
    return data.bitcoin.usd
  } catch {
    return null
  }
}

function generateDeltaSignature(method: string, path: string, body: string) {
  // TODO: Implement proper HMAC-SHA256 signature
  // For now, return placeholder - needs crypto module
  return 'placeholder_signature'
}

function getMockDhanData() {
  return {
    positions: [
      { symbol: 'NIFTY', type: 'CALL', strike: 23250, entry: 52.30, current: 64.57, qty: 350, pnl: 4274, pnlPercent: 23.4 },
      { symbol: 'NIFTY', type: 'PUT', strike: 23200, entry: 37.90, current: 46.05, qty: 510, pnl: 4156, pnlPercent: 21.5 },
    ],
    orders: [],
    totalPnl: 8430,
    capital: 68655,
  }
}

function getMockDeltaData() {
  return {
    positions: [],
    btcPrice: 98420,
  }
}

// Transform Dhan API response to store format
function transformDhanPositions(rawPositions: any[]): Position[] {
  return (rawPositions || []).map((pos: any) => ({
    symbol: pos.symbol || 'NIFTY',
    type: pos.type === 'CE' ? 'CALL' : pos.type === 'PE' ? 'PUT' : (pos.type as 'CALL' | 'PUT'),
    strike: pos.strike || pos.strikePrice,
    entry: pos.avgPrice || pos.averagePrice || 0,
    current: pos.ltp || pos.lastPrice || 0,
    qty: pos.qty || pos.quantity || 0,
    pnl: pos.unrealizedPnL || pos.realizedPnL || 0,
    pnlPercent: ((pos.ltp || pos.lastPrice || 0) - (pos.avgPrice || pos.averagePrice || 0)) / (pos.avgPrice || pos.averagePrice || 1) * 100,
  }))
}
