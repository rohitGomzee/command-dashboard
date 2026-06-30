import { NextResponse } from 'next/server'

export async function GET() {
  try {
    // Fetch agent status from OpenClaw sessions
    // This would normally call the OpenClaw API or Gateway
    // For now, we'll use a combination of process checks and mock data
    
    const agents = await Promise.all([
      checkAgent('hansal', 'Trading Analyst - NIFTY/BTCUSD'),
      checkAgent('khaleesi', 'Dashboard Architect'),
      checkAgent('nano', 'Neha\'s Assistant'),
      checkAgent('no-one', 'Operations Head'),
    ])

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      agents: agents.filter(Boolean),
      total: agents.length,
      active: agents.filter(a => a?.status === 'active').length,
    })
  } catch (error) {
    return NextResponse.json(
      { status: 'error', error: String(error) },
      { status: 500 }
    )
  }
}

async function checkAgent(name: string, role: string) {
  try {
    // Check if agent has recent activity by looking at session files
    // This is a simplified check - in production would use OpenClaw API
    
    const fs = require('fs')
    const path = require('path')
    const workspacePath = process.env.WORKSPACE_PATH || 'C:\\Users\\Rohit\\.openclaw\\workspace'
    
    // Check for agent-specific directories or recent memory files
    const agentPath = path.join(workspacePath, name)
    const hasDirectory = fs.existsSync(agentPath)
    
    // Check recent memory files for agent mentions
    const memoryPath = path.join(workspacePath, 'memory')
    let recentActivity = false
    
    if (fs.existsSync(memoryPath)) {
      const today = new Date().toISOString().split('T')[0]
      const todayMemory = path.join(memoryPath, `${today}.md`)
      if (fs.existsSync(todayMemory)) {
        const content = fs.readFileSync(todayMemory, 'utf8')
        recentActivity = content.toLowerCase().includes(name)
      }
    }

    return {
      id: name,
      name: name.charAt(0).toUpperCase() + name.slice(1),
      role,
      status: hasDirectory || recentActivity ? 'active' : 'idle',
      lastActive: recentActivity ? new Date().toISOString() : null,
    }
  } catch (error) {
    console.error(`Error checking agent ${name}:`, error)
    return null
  }
}
