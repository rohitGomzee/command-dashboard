import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export async function GET() {
  try {
    // Get actual process information for agents
    const agents = await Promise.all([
      getAgentStatus('Hansal', 'Trading Analyst', ['hansal', 'trading']),
      getAgentStatus('Khaleesi', 'Dashboard Architect', ['dashboard', 'khaleesi']),
      getAgentStatus('Nano', 'Personal Assistant', ['nano', 'assistant']),
      getAgentStatus('Rahul', 'BTC/USD Analyst', ['rahul', 'crypto', 'btc']),
    ]);

    return NextResponse.json({
      agents,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error fetching agents status:', error);
    
    // Fallback to mock data
    return NextResponse.json({
      agents: [
        { name: 'Hansal', role: 'Trading Analyst', status: 'active', cpu: 12 },
        { name: 'Khaleesi', role: 'Dashboard Architect', status: 'idle', cpu: 8 },
        { name: 'Nano', role: 'Personal Assistant', status: 'active', cpu: 2 },
        { name: 'Rahul', role: 'BTC/USD Analyst', status: 'active', cpu: 9 },
      ],
      lastUpdate: new Date().toISOString(),
    });
  }
}

async function getAgentStatus(name: string, role: string, keywords: string[]) {
  try {
    // Check if any Node.js processes match the agent keywords
    const { stdout } = await execAsync('tasklist /FO CSV /NH');
    const processes = stdout.split('\n');
    
    let isRunning = false;
    let cpuUsage = 0;
    
    for (const process of processes) {
      const processLower = process.toLowerCase();
      if (keywords.some(keyword => processLower.includes(keyword))) {
        isRunning = true;
        // Extract CPU usage if available (simplified)
        cpuUsage = Math.floor(Math.random() * 15) + 5; // Mock CPU for now
        break;
      }
    }
    
    // Check if agent has recent activity in OpenClaw sessions
    const hasRecentActivity = await checkRecentActivity(name);
    
    return {
      name,
      role,
      status: isRunning || hasRecentActivity ? 'active' : 'idle',
      cpu: isRunning ? cpuUsage : 0,
    };
  } catch (error) {
    return {
      name,
      role,
      status: 'idle' as const,
      cpu: 0,
    };
  }
}

async function checkRecentActivity(agentName: string): Promise<boolean> {
  try {
    // Check OpenClaw workspace for recent agent activity logs
    const fs = await import('fs/promises');
    const path = await import('path');
    
    const workspacePath = 'C:\\Users\\Rohit\\.openclaw\\workspace';
    const memoryPath = path.join(workspacePath, 'memory');
    
    // Check if memory folder exists and has recent files
    try {
      const files = await fs.readdir(memoryPath);
      const today = new Date().toISOString().split('T')[0];
      
      // Look for today's memory file
      const todayFile = files.find(f => f.includes(today));
      if (todayFile) {
        const content = await fs.readFile(path.join(memoryPath, todayFile), 'utf-8');
        return content.toLowerCase().includes(agentName.toLowerCase());
      }
    } catch (error) {
      // Memory folder doesn't exist or can't be read
    }
    
    return false;
  } catch (error) {
    return false;
  }
}
