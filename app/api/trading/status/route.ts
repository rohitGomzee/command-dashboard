import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const STATE_FILE = path.join(
  process.cwd(),
  '..',
  'trading',
  'hansal-bot',
  'nifty-paper-trading-state.json'
);

export async function GET() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return NextResponse.json(
        { error: 'State file not found' },
        { status: 404 }
      );
    }

    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    
    // Get today's trades
    const today = new Date().toISOString().split('T')[0];
    const todayTrades = state.trades.filter((trade: any) => 
      trade.entryDate.startsWith(today)
    );

    // Calculate today's P&L
    const todayPnL = todayTrades.reduce((sum: number, trade: any) => sum + trade.pnl, 0);
    
    return NextResponse.json({
      capital: state.capital,
      inPosition: state.inPosition,
      currentPosition: state.currentPosition,
      tradesToday: state.tradesToday || todayTrades.length,
      todayPnL,
      totalTrades: state.trades.length,
      winRate: calculateWinRate(state.trades),
      lastUpdate: state.lastUpdate,
    });
  } catch (error) {
    console.error('Error reading trading state:', error);
    return NextResponse.json(
      { error: 'Failed to read trading state' },
      { status: 500 }
    );
  }
}

function calculateWinRate(trades: any[]) {
  if (trades.length === 0) return 0;
  const wins = trades.filter(t => t.pnl > 0).length;
  return ((wins / trades.length) * 100).toFixed(1);
}
