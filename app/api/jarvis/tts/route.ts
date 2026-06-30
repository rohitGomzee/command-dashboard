import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { readFile, unlink } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Cache generated WAVs by text-hash to avoid re-synthesizing common phrases
const cache = new Map<string, Buffer>();
const MAX_CACHE = 50;

// Absolute path to the TTS engine script. Static string (no dynamic parts) so
// Turbopack's static analyzer doesn't try to pre-resolve it as a module.
// The route spawns this script via child_process at runtime — it is NOT
// imported as a module. If the dashboard moves, update this path.
const TTS_SCRIPT_PATH = 'C:\\Users\\Rohit\\.openclaw\\workspace\\unified-dashboard\\tts-engine\\tts.js';

/**
 * POST /api/jarvis/tts
 * Body: { text: string, voice?: string }
 * Returns: audio/wav bytes
 *
 * Uses Windows SAPI TTS via PowerShell (System.Speech).
 * - No API key, no quota
 * - Available voices: "Microsoft Zira Desktop" (female), "Microsoft David Desktop" (male)
 * - Latency: ~200ms for short phrases, ~1s for longer
 */
export async function POST(req: NextRequest) {
  try {
    const { text, voice } = await req.json();

    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'text required' }, { status: 400 });
    }

    const cleaned = text.trim().slice(0, 1000);
    const cacheKey = `${voice || 'zira'}:${cleaned}`;

    if (cache.has(cacheKey)) {
      return new NextResponse(new Uint8Array(cache.get(cacheKey)!), {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Cache-Control': 'public, max-age=300',
          'X-TTS-Cache': 'HIT',
        },
      });
    }

    const voiceName = voice === 'david' ? 'Microsoft David Desktop' : 'Microsoft Zira Desktop';
    const wavPath = join(tmpdir(), `jarvis-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);

    // ttsScript is the absolute path to the tts-engine script, spawned at runtime
    // via child_process (NOT imported as a module). We declare the path
    // as a static constant with no dynamic parts so Turbopack's static
    // analyzer has nothing to trace. If the dashboard is moved to a new
    // directory, update TTS_SCRIPT_PATH below.
    const ttsScript = TTS_SCRIPT_PATH;

    const stdout = await new Promise<string>((resolve, reject) => {
      const proc = spawn('node', [ttsScript, cleaned, voiceName, wavPath], {
        windowsHide: true,
      });
      let out = '';
      let err = '';
      proc.stdout.on('data', (d) => out += d.toString());
      proc.stderr.on('data', (d) => err += d.toString());
      proc.on('close', (code) => {
        if (code === 0) resolve(out.trim());
        else reject(new Error(`TTS exit ${code}: ${err}`));
      });
      proc.on('error', reject);
    });

    const wavBuffer = await readFile(stdout);
    unlink(stdout).catch(() => {});

    if (cache.size >= MAX_CACHE) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
    cache.set(cacheKey, wavBuffer);

    return new NextResponse(new Uint8Array(wavBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'public, max-age=300',
        'X-TTS-Cache': 'MISS',
      },
    });
  } catch (e: any) {
    console.error('[jarvis/tts] error:', e);
    return NextResponse.json({ error: e?.message || 'tts failed' }, { status: 500 });
  }
}
