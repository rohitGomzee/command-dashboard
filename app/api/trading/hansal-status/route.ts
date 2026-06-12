import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

export async function GET() {
  try {
    // Check if Hansal bot process is running
    const { stdout } = await execPromise(
      'Get-Process node -ErrorAction SilentlyContinue | Where-Object {$_.CommandLine -like "*nifty*"} | Select-Object Id, StartTime, CPU | ConvertTo-Json'
    );

    const processes = JSON.parse(stdout || '[]');
    const isRunning = Array.isArray(processes) && processes.length > 0;
    
    let processInfo = null;
    if (isRunning) {
      processInfo = {
        pid: processes[0].Id,
        startTime: processes[0].StartTime,
        cpu: processes[0].CPU,
      };
    }

    // Get bot state
    const fs = await import('fs');
    const path = await import('path');
    const STATE_FILE = path.join(
      process.cwd(),
      '..',
      'trading',
      'hansal-bot',
      'nifty-paper-trading-state.json'
    );

    let state = null;
    if (fs.existsSync(STATE_FILE)) {
      state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    }

    return NextResponse.json({
      running: isRunning,
      process: processInfo,
      bot: state ? {
        capital: state.capital,
        inPosition: state.inPosition,
        currentPosition: state.currentPosition,
        tradesToday: state.tradesToday,
        lastUpdate: state.lastUpdate,
      } : null,
      status: isRunning ? 'active' : 'stopped',
    });
  } catch (error) {
    console.error('Error checking Hansal status:', error);
    return NextResponse.json(
      { error: 'Failed to check Hansal status', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
