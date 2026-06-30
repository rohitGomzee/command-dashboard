import { NextResponse } from 'next/server'

export async function GET() {
  try {
    // Check Gateway connectivity
    let gatewayStatus = 'unknown'
    try {
      const gatewayCheck = await fetch('http://localhost:18789/status', { 
        method: 'GET',
        signal: AbortSignal.timeout(2000)
      })
      gatewayStatus = gatewayCheck.ok ? 'operational' : 'degraded'
    } catch {
      gatewayStatus = 'down'
    }

    // Check Ollama
    let ollamaStatus = 'unknown'
    try {
      const ollamaCheck = await fetch('http://localhost:11434/api/tags', {
        method: 'GET',
        signal: AbortSignal.timeout(2000)
      })
      ollamaStatus = ollamaCheck.ok ? 'operational' : 'degraded'
    } catch {
      ollamaStatus = 'down'
    }

    // Check Pinokio Flux
    let fluxStatus = 'unknown'
    try {
      const fluxCheck = await fetch('http://127.0.0.1:7860', {
        method: 'GET',
        signal: AbortSignal.timeout(2000)
      })
      fluxStatus = fluxCheck.ok ? 'operational' : 'degraded'
    } catch {
      fluxStatus = 'down'
    }

    return NextResponse.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      services: {
        gateway: { status: gatewayStatus, port: 18789 },
        ollama: { status: ollamaStatus, port: 11434 },
        flux: { status: fluxStatus, port: 7860 },
      },
      uptime: process.uptime(),
    })
  } catch (error) {
    return NextResponse.json(
      { status: 'error', error: String(error) },
      { status: 500 }
    )
  }
}
