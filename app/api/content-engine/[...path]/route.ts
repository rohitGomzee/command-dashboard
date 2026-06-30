/**
 * /api/content-engine/[...path]
 *
 * Serves files from content-engine/ over HTTP so they can be fetched
 * by Meta Graph API (which needs a public URL for image uploads).
 *
 * Path: /api/content-engine/decodedscoreboard/posts/2026-06-17/cricket-ind-vs-aus-warmup/image.jpg
 *
 * Only allows access to files under content-engine/ directory.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, resolve, sep } from 'path';
import { lookup } from 'dns';

export const dynamic = 'force-dynamic';

const CONTENT_ENGINE_ROOT = process.env.WORKSPACE_ROOT
  ? join(process.env.WORKSPACE_ROOT, 'content-engine')
  : 'C:\\Users\\Rohit\\.openclaw\\workspace\\content-engine';

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await params;
    if (!segments || segments.length === 0) {
      return NextResponse.json({ error: 'Missing path' }, { status: 400 });
    }

    // Resolve the requested path and ensure it stays within CONTENT_ENGINE_ROOT
    const requestedPath = segments.join('/');
    const fullPath = resolve(CONTENT_ENGINE_ROOT, requestedPath);

    if (!fullPath.startsWith(CONTENT_ENGINE_ROOT + sep) && fullPath !== CONTENT_ENGINE_ROOT) {
      return NextResponse.json({ error: 'Path traversal blocked' }, { status: 403 });
    }

    if (!existsSync(fullPath)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const stat = statSync(fullPath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: 'Not a file' }, { status: 400 });
    }

    const ext = fullPath.toLowerCase().substring(fullPath.lastIndexOf('.'));
    const mime = MIME[ext] || 'application/octet-stream';
    const data = readFileSync(fullPath);
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': data.length.toString(),
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    console.error('[content-engine] Error:', err);
    return NextResponse.json(
      { error: 'Internal error', message: err?.message },
      { status: 500 }
    );
  }
}
