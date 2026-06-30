"use client";

/**
 * ImageGenWidget — free AI image generator (Pollinations, no API key).
 *
 * Sits on the Instagram page. Rohit types a prompt, hits Generate, the server
 * fetches a 1080x1350 portrait from Pollinations, saves it to /public/ig-posts/,
 * and the preview renders here. The saved file is reusable for IG publishing.
 *
 * No external key, no hiccups — this is the P3a deliverable.
 */

import { useState } from "react";
import { Sparkles, Loader2, Download, ExternalLink, Wand2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const SIZE_PRESETS = [
  { label: "IG Portrait 4:5", width: 1080, height: 1350 },
  { label: "Square 1:1", width: 1080, height: 1080 },
  { label: "Story 9:16", width: 1080, height: 1920 },
];

const QUICK_PROMPTS = [
  "Cricket scoreboard: India vs Australia, dramatic stadium lights, navy and gold",
  "F1 race result graphic, Monaco GP podium, red and silver, broadcast style",
  "Football UCL final score card, neon night aesthetic, blue and white",
  "Minimalist sports quote card: 'Champions are made in the dark', dark mode",
];

interface GenResult {
  url: string;
  directUrl: string;
  bytes: number;
  prompt: string;
  width: number;
  height: number;
}

export function ImageGenWidget() {
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState(SIZE_PRESETS[0]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function generate(e?: React.FormEvent) {
    e?.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/image-gen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, width: size.width, height: size.height }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`);
      setResult(j);
    } catch (err: any) {
      setError(err?.message || String(err));
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="rounded-lg border-border bg-card p-0">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Wand2 className="h-4 w-4 text-[#EC4899]" />
        <h3 className="font-mono text-sm font-semibold uppercase tracking-wide text-foreground">
          Generate Image
        </h3>
        <Badge variant="outline" className="ml-auto text-[10px] border-positive/30 text-positive">
          Free · no key
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-2">
        {/* Controls */}
        <form onSubmit={generate} className="space-y-3">
          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Prompt</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Describe the image… e.g. sports score card, dark mode, navy & gold, 4:5 portrait"
              className="mt-1 w-full rounded border border-border bg-muted/30 p-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {SIZE_PRESETS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setSize(s)}
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  size.label === s.label
                    ? 'border-primary/50 bg-primary/10 text-primary'
                    : 'border-border bg-muted/30 text-muted-foreground hover:text-foreground'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPrompt(q)}
                className="rounded border border-dashed border-border px-2 py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                {q.slice(0, 38)}…
              </button>
            ))}
          </div>

          <Button type="submit" disabled={busy || !prompt.trim()} className="bg-[#EC4899] hover:bg-[#EC4899]/80">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {busy ? "Generating…" : "Generate"}
          </Button>
          <p className="text-[10px] text-muted-foreground">
            First render can take 10–30s. Saved to <code className="rounded bg-muted px-1">/public/ig-posts/</code>.
          </p>
        </form>

        {/* Preview */}
        <div className="flex min-h-[260px] items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 p-3">
          {error ? (
            <div className="text-center">
              <p className="text-xs text-destructive">⚠️ {error}</p>
            </div>
          ) : result ? (
            <div className="w-full space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.url}
                alt={result.prompt}
                className="mx-auto max-h-[260px] rounded border border-border"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">
                  {result.width}×{result.height} · {(result.bytes / 1024).toFixed(0)} KB
                </span>
                <div className="flex gap-1.5">
                  <a href={result.url} download className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] text-foreground hover:bg-muted">
                    <Download className="h-3 w-3" /> Save
                  </a>
                  <a href={result.directUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[10px] text-foreground hover:bg-muted">
                    <ExternalLink className="h-3 w-3" /> Source
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center text-muted-foreground">
              <Sparkles className="mx-auto h-8 w-8 text-muted-foreground/40" />
              <p className="mt-2 text-xs">Preview appears here</p>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}