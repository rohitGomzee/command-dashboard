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

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get('days') || '30');
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');

    if (!fs.existsSync(STATE_FILE)) {
      return NextResponse.json(
        { error: 'State file not found' },
        { status: 404 }
      );
    }

    const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    
    // Filter trades by date range
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    
    const filteredTrades = state.trades.filter((trade: any) => 
      new Date(trade.entryDate) >= cutoffDate
    );

    // Sort by date (newest first)
    filteredTrades.sort((a: any, b: any) => 
      new Date(b.entryDate).getTime() - new Date(a.entryDate).getTime()
    );

    // Pagination
    const totalPages = Math.ceil(filteredTrades.length / limit);
    const startIndex = (page - 1) * limit;
    const paginatedTrades = filteredTrades.slice(startIndex, startIndex + limit);

    // Calculate statistics
    const wins = filteredTrades.filter((t: any) => t.pnl > 0).length;
    const losses = filteredTrades.filter((t: any) => t.pnl <= 0).length;
    const totalPnL = filteredTrades.reduce((sum: number, t: any) => sum + t.pnl, 0);
    const avgWin = wins > 0 ? totalPnL / wins : 0;
    const avgLoss = losses > 0 ? Math.abs(filteredTrades.filter((t: any) => t.pnl < 0).reduce((sum: number, t: any) => sum + t.pnl, 0)) / losses : 0;

    return NextResponse.json({
      signals: paginatedTrades,
      pagination: {
        page,
        limit,
        totalPages,
        total: filteredTrades.length,
      },
      stats: {
        totalSignals: filteredTrades.length,
        wins,
        losses,
        winRate: ((wins / filteredTrades.length) * 100).toFixed(1),
        totalPnL,
        avgWin,
        avgLoss,
        profitFactor: avgLoss > 0 ? (avgWin / avgLoss).toFixed(2) : '∞',
      },
    });
  } catch (error) {
    console.error('Error reading signals:', error);
    return NextResponse.json(
      { error: 'Failed to read signals' },
      { status: 500 }
    );
  }
}
