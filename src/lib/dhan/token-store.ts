/**
 * Dhan token store (P1d).
 *
 * The Dhan access token is a live 24h broker JWT. SECURITY RULES:
 *   - NEVER echo the token in any response, log, or error message.
 *   - NEVER commit it to source. It lives in .env.local (gitignored) and/or a
 *     writable overlay file `data/dhan/token.json` (gitignored).
 *   - Only its metadata (clientId, expiry) is surfaced to callers/UI.
 *
 * Resolution order: overlay FILE first (so a POST refresh takes effect
 * immediately without a dashboard restart), then .env.local (bootstrap
 * fallback). The JWT payload's `exp` claim is decoded to report expiry —
 * the token string itself never leaves this module except as an Authorization
 * header to Dhan.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'fs';
import { join } from 'path';

const DATA_DIR = join(process.cwd(), 'data', 'dhan');
const TOKEN_FILE = join(DATA_DIR, 'token.json');

interface StoredToken {
  token: string;
  clientId: string;
  at: number;        // when stored (ms)
  exp?: number;      // unix seconds (decoded)
}

/** Decode the JWT `exp` (unix seconds) without exposing the token. */
function decodeExp(token: string): number | undefined {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return undefined;
    const payload = Buffer.from(
      parts[1].replace(/-/g, '+').replace(/_/g, '/'),
      'base64'
    ).toString('utf8');
    const j = JSON.parse(payload);
    return typeof j.exp === 'number' ? j.exp : undefined;
  } catch {
    return undefined;
  }
}

export interface ResolvedToken {
  token: string;     // internal use only — do NOT return from API routes
  clientId: string;
  source: 'file' | 'env' | 'none';
}

/** Resolve the active token. File overlay wins over env so refresh is instant. */
export function getToken(): ResolvedToken {
  const envToken = process.env.DHAN_ACCESS_TOKEN || '';
  const envClient = process.env.DHAN_CLIENT_ID || '';

  // 1. overlay file (refreshed via API)
  try {
    if (existsSync(TOKEN_FILE)) {
      const raw = readFileSync(TOKEN_FILE, 'utf8');
      const j = JSON.parse(raw) as StoredToken;
      if (j && typeof j.token === 'string' && j.token) {
        return { token: j.token, clientId: j.clientId || envClient, source: 'file' };
      }
    }
  } catch {
    /* fall through to env */
  }

  // 2. env bootstrap fallback
  if (envToken) return { token: envToken, clientId: envClient, source: 'env' };

  return { token: '', clientId: envClient, source: 'none' };
}

export interface TokenStatus {
  configured: boolean;
  clientId: string | null;
  source: 'file' | 'env' | 'none';
  expiresAt: number | null;     // unix ms
  expiresInHours: number | null;
  needsRefresh: boolean;        // < 2h left, or no exp, or not configured
}

/** Public status — metadata only, NEVER the token string. */
export function tokenStatus(): TokenStatus {
  const { token, clientId, source } = getToken();
  if (!token) {
    return { configured: false, clientId: clientId || null, source, expiresAt: null, expiresInHours: null, needsRefresh: true };
  }
  const expSec = decodeExp(token);
  if (!expSec) {
    return { configured: true, clientId, source, expiresAt: null, expiresInHours: null, needsRefresh: true };
  }
  const expMs = expSec * 1000;
  const hoursLeft = (expMs - Date.now()) / 3_600_000;
  return {
    configured: true,
    clientId,
    source,
    expiresAt: expMs,
    expiresInHours: +hoursLeft.toFixed(1),
    needsRefresh: hoursLeft < 2,
  };
}

/**
 * Persist a freshly-rotated token to the overlay file. Takes effect
 * immediately (file wins over env on next getToken). NEVER logs the token.
 * Returns metadata only.
 */
export function storeToken(token: string, clientId?: string): TokenStatus {
  const trimmed = String(token || '').trim();
  if (!trimmed) throw new Error('empty token');
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  const cid = clientId || process.env.DHAN_CLIENT_ID || '';
  const expSec = decodeExp(trimmed);
  const payload: StoredToken = { token: trimmed, clientId: cid, at: Date.now(), exp: expSec };
  const tmp = TOKEN_FILE + '.tmp';
  writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  renameSync(tmp, TOKEN_FILE); // atomic
  return tokenStatus();
}

/** Clear the overlay file (forces fallback to env, or none). */
export function clearStoredToken(): void {
  try {
    if (existsSync(TOKEN_FILE)) {
      const tmp = TOKEN_FILE + '.tmp';
      writeFileSync(tmp, JSON.stringify({ token: '', clientId: '', at: Date.now() }, null, 2), 'utf8');
      renameSync(tmp, TOKEN_FILE);
    }
  } catch { /* best-effort */ }
}