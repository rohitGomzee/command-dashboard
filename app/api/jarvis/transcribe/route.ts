import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Groq API key lives in .env.local (gitignored). Never hardcode.
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

/**
 * POST /api/jarvis/transcribe
 * Accepts: multipart/form-data with `file` (audio blob, webm/opus/wav)
 * Returns: { text: string }
 *
 * Uses Groq's hosted Whisper API (whisper-large-v3).
 * Same provider we use for Groq audio transcription per TOOLS.md.
 */
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ error: 'No audio file provided' }, { status: 400 });
    }

    // Rebuild form-data for Groq (it expects 'file' as multipart file with name)
    const groqForm = new FormData();
    groqForm.append('file', file, 'audio.webm');
    groqForm.append('model', formData.get('model')?.toString() || 'whisper-large-v3');
    groqForm.append('language', formData.get('language')?.toString() || 'en');
    groqForm.append('response_format', 'json');

    const groqRes = await fetch(GROQ_TRANSCRIBE_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
      },
      body: groqForm,
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('[jarvis/transcribe] groq error:', groqRes.status, errText);
      return NextResponse.json(
        { error: `Groq transcription failed: ${groqRes.status}`, detail: errText },
        { status: groqRes.status }
      );
    }

    const data = await groqRes.json();
    return NextResponse.json({
      text: data.text || '',
      language: data.language || 'en',
      duration: data.duration,
    });
  } catch (e: any) {
    console.error('[jarvis/transcribe] error:', e);
    return NextResponse.json({ error: e?.message || 'transcription failed' }, { status: 500 });
  }
}
