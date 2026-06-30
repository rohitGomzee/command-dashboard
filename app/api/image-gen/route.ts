/**
 * /api/image-gen
 *
 * Free AI image generation via Pollinations (no API key). Two modes:
 *
 *   GET  ?prompt=...&width=&height=&seed=  -> JSON { url, provider }
 *        Returns the direct Pollinations URL so a client <img> can render it
 *        with zero server work (fastest path, no local copy).
 *
 *   POST { prompt, width?, height?, seed?, save? }
 *        Fetches the image buffer server-side and (when save=true, default)
 *        writes it to /public/ig-posts/<timestamp>.jpg so it can be reused for
 *        Instagram publishing. Returns { url, path, provider, bytes }.
 *
 * No key required — this is the "free, no hiccups" generator Rohit asked for.
 * If IDEOGRAM_API_KEY is added to .env.local later we can layer it above
 * Pollinations here without touching the dashboard widget.
 */

import { NextResponse } from 'next/server';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';
import { buildPollinationsUrl, generateViaPollinations, IG_PORTRAIT } from '@/lib/image-gen/pollinations';

export const dynamic = 'force-dynamic';
export const maxDuration = 150; // Pollinations first render can be slow

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const prompt = searchParams.get('prompt');
  if (!prompt) {
    return NextResponse.json({ error: 'prompt required' }, { status: 400 });
  }
  const width = Number(searchParams.get('width')) || IG_PORTRAIT.width;
  const height = Number(searchParams.get('height')) || IG_PORTRAIT.height;
  const seed = searchParams.get('seed') ? Number(searchParams.get('seed')) : undefined;
  const url = buildPollinationsUrl(prompt, { width, height, seed });
  return NextResponse.json({ url, provider: 'pollinations', width, height });
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const prompt = body?.prompt;
    if (!prompt || typeof prompt !== 'string') {
      return NextResponse.json({ error: 'prompt required' }, { status: 400 });
    }
    const width = Number(body.width) || IG_PORTRAIT.width;
    const height = Number(body.height) || IG_PORTRAIT.height;
    const seed = body.seed != null ? Number(body.seed) : undefined;
    const save = body.save !== false; // default true

    const { buffer, url, provider } = await generateViaPollinations(prompt, { width, height, seed });

    let savedPath: string | null = null;
    let publicUrl: string | null = null;
    if (save) {
      const outDir = path.join(process.cwd(), 'public', 'ig-posts');
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const slug = prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const fname = `${stamp}-${slug || 'image'}.jpg`;
      const abs = path.join(outDir, fname);
      writeFileSync(abs, buffer);
      savedPath = abs;
      publicUrl = `/ig-posts/${fname}`;
    }

    return NextResponse.json({
      url: publicUrl || url, // local URL if saved, else direct Pollinations URL
      directUrl: url,
      path: savedPath,
      provider,
      bytes: buffer.length,
      prompt,
      width,
      height,
    });
  } catch (e: any) {
    console.error('[image-gen] error:', e);
    return NextResponse.json({ error: String(e?.message || e) }, { status: 500 });
  }
}