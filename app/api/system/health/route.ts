import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

export async function GET() {
  try {
    const services = [
      { name: 'Gateway', port: 18789, status: 'unknown' as string },
      { name: 'Ollama', port: 11434, status: 'unknown' as string },
      { name: 'Pinokio Flux', port: 7860, status: 'unknown' as string },
      { name: 'Dashboard', port: 3000, status: 'online' as string },
    ];

    // Check each service
    for (const service of services) {
      if (service.status === 'online') continue;
      
      try {
        const { stdout } = await execPromise(
          `netstat -ano | findstr ":${service.port}"`
        );
        
        service.status = stdout.trim() ? 'online' : 'offline';
      } catch (err) {
        service.status = 'offline';
      }
    }

    const summary = {
      total: services.length,
      online: services.filter(s => s.status === 'online').length,
      offline: services.filter(s => s.status === 'offline').length,
    };

    return NextResponse.json({
      services,
      summary,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error checking system health:', error);
    return NextResponse.json(
      { error: 'Failed to check system health' },
      { status: 500 }
    );
  }
}
