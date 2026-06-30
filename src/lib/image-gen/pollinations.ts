/**
 * Pollinations.ai image generation — free, no API key.
 *
 * Used by the dashboard's "Generate Image" widget (Instagram page) and
 * available as the content-engine's no-key fallback. We deliberately keep
 * Pollinations as the PRIMARY provider for the dashboard button so it works
 * with zero config (no IDEOGRAM_API_KEY required). Ideogram (text rendering)
 * stays available to the CLI content-engine script for higher-quality
 * scored/headline cards when a key is present.
 *
 * URL contract: https://image.pollinations.ai/prompt/<encoded>?width=&height=&seed=&nologo=true&model=flux
 */

export interface ImageGenOpts {
  width?: number;
  height?: number;
  seed?: number;
  model?: string; // flux (default) | turbo | etc.
}

export const IG_PORTRAIT = { width: 1080, height: 1350 } as const;

export function buildPollinationsUrl(prompt: string, opts: ImageGenOpts = {}): string {
  const { width = IG_PORTRAIT.width, height = IG_PORTRAIT.height, seed, model = 'flux' } = opts;
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    nologo: 'true',
    model,
  });
  if (seed != null && !Number.isNaN(seed)) params.set('seed', String(seed));
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params.toString()}`;
}

/**
 * Fetch the generated image as a Buffer. Pollinations renders on first GET,
 * so the first request can take 5–30s; we allow 120s and retry once on failure.
 */
export async function generateViaPollinations(
  prompt: string,
  opts: ImageGenOpts = {}
): Promise<{ buffer: Buffer; url: string; provider: 'pollinations' }> {
  const url = buildPollinationsUrl(prompt, opts);
  const fetchOnce = async () => {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'TheDecodedScoreboard/1.0' },
      // @ts-expect-error -- Node fetch supports a timeout via AbortSignal
      signal: AbortSignal.timeout(120_000),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Pollinations HTTP ${res.status}: ${await res.text().catch(() => '')}`.slice(0, 300));
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  };
  try {
    const buffer = await fetchOnce();
    return { buffer, url, provider: 'pollinations' };
  } catch (firstErr) {
    // One retry — Pollinations occasionally returns a transient 5xx or stalls.
    try {
      const buffer = await fetchOnce();
      return { buffer, url, provider: 'pollinations' };
    } catch (secondErr: any) {
      throw new Error(`Pollinations failed twice: ${secondErr?.message || secondErr} (first: ${firstErr instanceof Error ? firstErr.message : firstErr})`);
    }
  }
}