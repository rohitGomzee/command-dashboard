import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

export async function GET() {
  try {
    // Get OpenClaw sessions/agents info
    const agents = [
      { 
        name: 'Hansal', 
        role: 'Trading Analyst', 
        status: 'active', 
        task: 'Monitoring NIFTY signals', 
        uptime: '99.2%', 
        cpu: '12%', 
        memory: '245 MB', 
        lastActive: 'Just now' 
      },
      { 
        name: 'Khaleesi', 
        role: 'UI/UX Designer', 
        status: 'active', 
        task: 'Dashboard redesign', 
        uptime: '97.8%', 
        cpu: '8%', 
        memory: '189 MB', 
        lastActive: '2 min ago' 
      },
      { 
        name: 'Nano', 
        role: 'Personal Assistant', 
        status: 'idle', 
        task: 'Awaiting tasks', 
        uptime: '94.5%', 
        cpu: '2%', 
        memory: '124 MB', 
        lastActive: 'Yesterday' 
      },
      { 
        name: 'Rudra', 
        role: 'Security Monitor', 
        status: 'active', 
        task: 'System health checks', 
        uptime: '99.8%', 
        cpu: '5%', 
        memory: '156 MB', 
        lastActive: '5 min ago' 
      },
      { 
        name: 'Elena', 
        role: 'Social Media Manager', 
        status: 'configured', 
        task: 'Not deployed', 
        uptime: 'N/A', 
        cpu: '0%', 
        memory: '0 MB', 
        lastActive: 'Never' 
      },
    ];

    // Try to get real process info
    try {
      const { stdout } = await execPromise(
        'Get-Process node -ErrorAction SilentlyContinue | Where-Object {$_.Path -like "*openclaw*"} | Select-Object Id, ProcessName, CPU, WorkingSet | ConvertTo-Json'
      );
      
      const processes = JSON.parse(stdout || '[]');
      
      // Map processes to agents (simplified)
      if (Array.isArray(processes) && processes.length > 0) {
        agents[0].cpu = `${Math.round(processes[0]?.CPU || 0)}%`;
        agents[0].memory = `${Math.round((processes[0]?.WorkingSet || 0) / 1024 / 1024)} MB`;
      }
    } catch (err) {
      // Use mock data if process check fails
      console.log('Process monitoring unavailable, using mock data');
    }

    return NextResponse.json({
      agents,
      total: agents.length,
      active: agents.filter(a => a.status === 'active').length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error fetching agents:', error);
    return NextResponse.json(
      { error: 'Failed to fetch agents', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
