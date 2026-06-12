import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';

export async function GET() {
  try {
    // Read actual Hansal bot state
    const statePath = path.join(process.cwd(), '../../trading/hansal-bot/nifty-paper-trading-state.json');
    const stateContent = await readFile(statePath, 'utf-8');
    const state = JSON.parse(stateContent);

    // Calculate today's trades
    const today = new Date().toISOString().split('T')[0];
    const todaysTrades = state.trades.filter((t: any) => t.exitDate?.startsWith(today));
    
    // Calculate win rate
    const winningTrades = state.trades.filter((t: any) => t.pnl > 0);
    const winRate = state.trades.length > 0 
      ? ((winningTrades.length / state.trades.length) * 100).toFixed(1)
      : '0';

    return NextResponse.json({
      capital: state.capital,
      inPosition: state.inPosition,
      currentPosition: state.currentPosition,
      tradesToday: todaysTrades.length,
      totalTrades: state.trades.length,
      winRate: parseFloat(winRate),
      lastUpdate: state.lastUpdate,
      recentTrades: state.trades.slice(-10).reverse(),
    });
  } catch (error) {
    console.error('Error reading trading state:', error);
    return NextResponse.json(
      { error: 'Failed to load trading state' },
      { status: 500 }
    );
  }
}
