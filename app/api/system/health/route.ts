import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const services = await Promise.all([
      checkPort(18789, 'Gateway'),
      checkPort(11434, 'Ollama'),
      checkPort(Number(process.env.PORT) || 3001, 'Dashboard'),
      checkPort(7860, 'Pinokio Flux'),
      checkPort(8080, 'OpenClaw'),
    ]);

    return NextResponse.json({
      services,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error checking system health:', error);
    return NextResponse.json({
      services: [],
      lastUpdate: new Date().toISOString(),
    });
  }
}

async function checkPort(port: number, name: string) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    
    // Try to connect to the port
    const response = await fetch(`http://localhost:${port}`, {
      method: 'HEAD',
      signal: controller.signal,
    }).catch(() => null);
    
    clearTimeout(timeoutId);
    
    if (response?.ok || response?.status === 404 || response?.status === 302) {
      return {
        name,
        status: 'online' as const,
        port,
        details: getDetails(name, response.status),
      };
    }
    
    // If fetch fails, try TCP connection check via a simple request
    return {
      name,
      status: 'offline' as const,
      port,
      details: 'Not responding',
    };
  } catch (error) {
    return {
      name,
      status: 'offline' as const,
      port,
      details: 'Connection failed',
    };
  }
}

function getDetails(name: string, status: number): string {
  switch (name) {
    case 'Gateway':
      return status === 200 ? 'Responding' : 'Running';
    case 'Ollama':
      return status === 200 ? 'Models loaded' : 'Running';
    case 'Dashboard':
      return status === 200 ? 'Serving requests' : 'Running';
    case 'Pinokio Flux':
      return status === 200 ? 'GPU active' : 'Manual start required';
    case 'OpenClaw':
      return status === 200 ? 'Active' : 'Running';
    default:
      return 'Responding';
  }
}
