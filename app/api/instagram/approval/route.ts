/**
 * /api/instagram/approval
 *
 * Marks a post as approved, rejected, or pending.
 * POST body: { postPath: "decodedscoreboard/posts/2026-06-17/cricket-...", decision: "approved"|"rejected", via: "dashboard"|"whatsapp"|"cli" }
 *
 * Updates post-meta.json with the approval status.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, resolve, sep } from 'path';

const CONTENT_ENGINE = process.env.WORKSPACE_ROOT
  ? join(process.env.WORKSPACE_ROOT, 'content-engine')
  : 'C:\\Users\\Rohit\\.openclaw\\workspace\\content-engine';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { postPath, decision, via = 'dashboard' } = body;

    if (!postPath || !decision) {
      return NextResponse.json({ error: 'Missing postPath or decision' }, { status: 400 });
    }
    if (!['approved', 'rejected', 'pending'].includes(decision)) {
      return NextResponse.json({ error: 'Invalid decision. Must be approved, rejected, or pending.' }, { status: 400 });
    }

    // Path safety
    const fullPath = resolve(CONTENT_ENGINE, postPath);
    if (!fullPath.startsWith(CONTENT_ENGINE + sep) && fullPath !== CONTENT_ENGINE) {
      return NextResponse.json({ error: 'Path traversal blocked' }, { status: 403 });
    }
    const metaPath = join(fullPath, 'post-meta.json');
    if (!existsSync(metaPath)) {
      return NextResponse.json({ error: 'post-meta.json not found' }, { status: 404 });
    }

    const meta = JSON.parse(readFileSync(metaPath, 'utf-8'));
    meta.approval = {
      status: decision,
      decided_at: new Date().toISOString(),
      decided_via: via,
    };
    // If rejected, mark the post as draft so it doesn't auto-publish
    if (decision === 'rejected') {
      meta.status = 'rejected';
    } else if (decision === 'approved') {
      meta.status = 'approved_pending_post';
    } else if (decision === 'pending') {
      meta.status = 'draft';
      delete meta.approval;
    }
    writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');

    return NextResponse.json({
      success: true,
      postPath,
      decision,
      via,
      status: meta.status,
      decided_at: meta.approval.decided_at,
    });
  } catch (err: any) {
    console.error('[instagram/approval] Error:', err);
    return NextResponse.json({ error: 'Internal error', message: err?.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/instagram/approval',
    method: 'POST',
    body: {
      postPath: 'relative path under content-engine/',
      decision: 'approved | rejected | pending',
      via: 'dashboard | whatsapp | cli (default: dashboard)',
    },
  });
}
