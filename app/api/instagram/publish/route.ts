/**
 * /api/instagram/publish
 *
 * Server-side: invokes the approve-and-post.js script to publish an approved post.
 *
 * POST body: { postPath: "decodedscoreboard/posts/2026-06-17/cricket-..." }
 *
 * Returns: { success, media_id, container_id, log } | { error }
 */

import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { join, resolve, sep, isAbsolute } from 'path';
import { promisify } from 'util';

const execAsync = promisify(exec);

const CONTENT_ENGINE = process.env.WORKSPACE_ROOT
  ? join(process.env.WORKSPACE_ROOT, 'content-engine')
  : 'C:\\Users\\Rohit\\.openclaw\\workspace\\content-engine';
const SCRIPT_PATH = join(CONTENT_ENGINE, 'decodedscoreboard', 'approve-and-post.js');

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { postPath } = body;

    if (!postPath) {
      return NextResponse.json({ error: 'Missing postPath' }, { status: 400 });
    }

    // Path safety
    const fullPath = resolve(CONTENT_ENGINE, postPath);
    if (!fullPath.startsWith(CONTENT_ENGINE + sep) && fullPath !== CONTENT_ENGINE) {
      return NextResponse.json({ error: 'Path traversal blocked' }, { status: 403 });
    }

    console.log(`[instagram/publish] Publishing: ${fullPath}`);
    console.log(`[instagram/publish] Script: ${SCRIPT_PATH}`);

    // Use exec with a string command so Turbopack doesn't statically
    // analyse the child_process invocation. Quote the args so paths
    // with spaces don't break the shell.
    const cmd = `node "${SCRIPT_PATH}" "${fullPath}"`;
    try {
      const { stdout, stderr } = await execAsync(cmd, { shell: 'cmd.exe', timeout: 120_000 });
      // Parse the IG media ID from stdout
      const match = stdout.match(/media[_-]?id["\s:]+(\d+)/i);
      const media_id = match ? match[1] : null;
      return NextResponse.json({
        success: true,
        media_id,
        log: stdout,
      });
    } catch (err: any) {
      return NextResponse.json({
        success: false,
        error: err.message || String(err),
        stderr: err.stderr,
        log: err.stdout,
      }, { status: 500 });
    }
  } catch (err: any) {
    console.error('[instagram/publish] Error:', err);
    return NextResponse.json({ error: 'Internal error', message: err?.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/instagram/publish',
    method: 'POST',
    body: { postPath: 'relative path under content-engine/' },
    notes: 'Runs approve-and-post.js server-side to publish an approved post.',
  });
}
