import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import { existsSync, readFileSync } from 'fs';
import { join, sep } from 'path';
import { homedir } from 'os';

const execPromise = promisify(exec);

export async function GET() {
  try {
    // Use Get-CimInstance for the CommandLine property (Get-Process doesn't
    // expose it by default on Windows). Wrap in powershell -Command for cross-
    // shell portability.
    const psCommand = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*nifty*' -or $_.CommandLine -like '*hansal*' } | Select-Object ProcessId, CreationDate, KernelModeTime | ConvertTo-Json -Compress`;

    let isRunning = false;
    let processInfo: { pid: number; startTime: string; cpu: number } | null = null;
    try {
      const { stdout } = await execPromise(`powershell -NoProfile -Command "${psCommand.replace(/"/g, '\\"')}"`);
      const processes = stdout ? JSON.parse(stdout) : null;
      const list = Array.isArray(processes) ? processes : processes ? [processes] : [];
      isRunning = list.length > 0;
      if (isRunning) {
        processInfo = {
          pid: list[0].ProcessId,
          startTime: list[0].CreationDate,
          cpu: list[0].KernelModeTime,
        };
      }
    } catch (e) {
      // PowerShell not available or query failed — just report not running
      isRunning = false;
    }

    // Look for the bot's persisted state file. Check several possible locations
    // because the bot might run from different working directories.
    const stateFileCandidates = [
      // TurbopackIgnore: dynamic path resolves at runtime; we read the JSON
      // state file written by the Hansal bot, not a module import.
      join(/*turbopackIgnore: true*/ process.cwd(), '..', 'trading', 'hansal-bot', 'nifty-paper-trading-state.json'),
      join(process.cwd(), 'trading', 'hansal-bot', 'nifty-paper-trading-state.json'),
      join(homedir(), '.openclaw', 'workspace', 'trading', 'hansal-bot', 'nifty-paper-trading-state.json'),
      join(homedir(), '.openclaw', 'workspace', 'unified-dashboard', 'trading', 'hansal-bot', 'nifty-paper-trading-state.json'),
    ];

    let state: any = null;
    for (const candidate of stateFileCandidates) {
      if (existsSync(candidate)) {
        try {
          state = JSON.parse(readFileSync(candidate, 'utf8'));
          break;
        } catch (e) {
          // bad JSON, try next candidate
        }
      }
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
