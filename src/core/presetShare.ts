/**
 * Share links for mixes (`#mix=<base64url>`). Pure. Kept apart from presets.ts so the app only loads this when a link
 * actually arrives or is created.
 */
import type { MixCatalog } from './mixStorage';
import { normalizePresetMix, type PresetMix } from './presets';

export const SHARE_VERSION = 1;
/** Longest code accepted from a link (a full mix is under 500 characters). */
export const SHARE_MAX_LENGTH = 4000;

const toBase64Url = (bytes: Uint8Array): string => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (code: string): Uint8Array => {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const s = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** The compact, URL-safe code of a mix. */
export function encodeShare(mix: PresetMix): string {
  const compact = {
    v: SHARE_VERSION,
    d: mix.timeOfDay === 'day' ? 'd' : 'n',
    m: mix.mood,
    a: mix.master,
    u: mix.music,
    s: mix.shuffle ? 1 : 0,
    r: mix.repeat ? 1 : 0,
    b: mix.ambience,
  };
  return toBase64Url(new TextEncoder().encode(JSON.stringify(compact)));
}

/** Decodes and validates a code; null for anything that is not a usable mix. Never throws. */
export function decodeShare(code: string, catalog: MixCatalog | null, fallback: PresetMix): PresetMix | null {
  if (!code || code.length > SHARE_MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const o: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(code)));
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return null;
    const c = o as Record<string, unknown>;
    if (c.v !== SHARE_VERSION) return null;
    return normalizePresetMix(
      {
        timeOfDay: c.d === 'd' ? 'day' : c.d === 'n' ? 'night' : undefined,
        mood: c.m,
        master: c.a,
        music: c.u,
        shuffle: c.s === 1 ? true : c.s === 0 ? false : undefined,
        repeat: c.r === 1 ? true : c.r === 0 ? false : undefined,
        ambience: c.b,
      },
      catalog,
      fallback,
    );
  } catch {
    return null;
  }
}

/** The code inside a URL hash such as `#mix=abc` (or `#x=1&mix=abc`), or null. */
export function extractShareCode(hash: string): string | null {
  const m = /(?:^#|&)mix=([^&]*)/.exec(hash);
  return m?.[1] ? m[1] : null;
}

export const shareHash = (code: string): string => `#mix=${code}`;
