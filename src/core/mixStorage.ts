/**
 * Persisted sound mix (`lofi.mix`): mood, current track, volumes, shuffle / repeat and per-ambience volumes.
 * Pure load / validate / serialize. Anything unreadable falls back to defaults; this module never throws.
 */
import { clampVolume } from './volume';

export const MIX_KEY = 'lofi.mix';
export const MIX_VERSION = 1;

export const DEFAULT_MASTER = 70;
export const DEFAULT_MUSIC = 60;

export interface Mix {
  mood: string;
  trackId: string | null;
  master: number;
  music: number;
  shuffle: boolean;
  /** Repeat the current track forever (the element loops it; the queue is not advanced). */
  repeat: boolean;
  /** Only sounds with volume > 0 are stored; a missing id means 0. */
  ambience: Record<string, number>;
}

/** What is valid right now, taken from the content manifests (packs can be switched off). */
export interface MixCatalog {
  moods: readonly string[];
  /** track id → mood of that track */
  trackMood: Readonly<Record<string, string>>;
  ambienceIds: ReadonlySet<string>;
}

export interface SuggestedMixInput {
  mood: string;
  ambience: Readonly<Record<string, number>>;
}

/** Keeps known ids with a positive volume, clamped to 0–100. */
export function cleanAmbience(input: unknown, catalog: MixCatalog): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return out;
  for (const [id, raw] of Object.entries(input)) {
    if (!catalog.ambienceIds.has(id)) continue;
    const v = clampVolume(raw);
    if (v > 0) out[id] = v;
  }
  return out;
}

/** First-run mix: the scene's suggestion (if any) over the global defaults. */
export function defaultMix(suggested: SuggestedMixInput | undefined, catalog: MixCatalog): Mix {
  const mood =
    suggested && catalog.moods.includes(suggested.mood) ? suggested.mood : (catalog.moods[0] ?? 'chill');
  return {
    mood,
    trackId: null,
    master: DEFAULT_MASTER,
    music: DEFAULT_MUSIC,
    shuffle: true,
    repeat: false,
    ambience: cleanAmbience(suggested?.ambience ?? {}, catalog),
  };
}

/**
 * Parses stored JSON. Returns `null` when there is nothing usable (missing, corrupt, wrong shape, version unknown or
 * newer than this build), so the caller can apply the first-run defaults. Individual bad fields fall back to
 * `fallback`'s value instead of discarding the whole mix.
 */
export function parseMix(raw: string | null | undefined, catalog: MixCatalog, fallback: Mix): Mix | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const o = data as Record<string, unknown>;
  if (o.v !== MIX_VERSION) return null;

  const mood = typeof o.mood === 'string' && catalog.moods.includes(o.mood) ? o.mood : fallback.mood;
  const trackId = typeof o.trackId === 'string' && catalog.trackMood[o.trackId] === mood ? o.trackId : null;
  const num = (v: unknown, dflt: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clampVolume(v) : dflt;
  return {
    mood,
    trackId,
    master: num(o.master, fallback.master),
    music: num(o.music, fallback.music),
    shuffle: typeof o.shuffle === 'boolean' ? o.shuffle : fallback.shuffle,
    repeat: typeof o.repeat === 'boolean' ? o.repeat : fallback.repeat,
    ambience: cleanAmbience(o.ambience, catalog),
  };
}

export function serializeMix(mix: Mix): string {
  const ambience: Record<string, number> = {};
  for (const [id, v] of Object.entries(mix.ambience)) {
    const c = clampVolume(v);
    if (c > 0) ambience[id] = c;
  }
  return JSON.stringify({
    v: MIX_VERSION,
    mood: mix.mood,
    ...(mix.trackId ? { trackId: mix.trackId } : {}),
    master: clampVolume(mix.master),
    music: clampVolume(mix.music),
    shuffle: mix.shuffle,
    repeat: mix.repeat,
    ambience,
  });
}
