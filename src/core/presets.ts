/**
 * Mix presets and share links. Pure.
 *
 * A preset is a name plus the *look and sound* of a mix: time of day, mood, volumes, shuffle / repeat and the level of
 * every ambience. It deliberately does not pin a track: applying a preset keeps the current track when the mood is the same
 * (tunable default, see docs/prompts/PHASE_4.md). The same shape travels in a share link (`#mix=<base64url>`), so the link
 * carries no asset and no personal data, and is validated like `lofi.mix`: anything unknown is dropped, numbers are clamped
 * and garbage is ignored without an error.
 */
import { cleanText } from './text';
import type { MixCatalog } from './mixStorage';
import { clampVolume } from './volume';

export type TimeOfDay = 'day' | 'night';

export interface PresetMix {
  timeOfDay: TimeOfDay;
  mood: string;
  master: number;
  music: number;
  shuffle: boolean;
  repeat: boolean;
  /** only sounds above 0 */
  ambience: Record<string, number>;
}

export interface PresetRec {
  id: string;
  name: string;
  mix: PresetMix;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export const PRESET_NAME_MAX = 40;

/** Neutral values for reading presets out of a file (each bad field of a stored preset falls back to this). */
export const DEFAULT_PRESET_MIX: PresetMix = {
  timeOfDay: 'night',
  mood: 'chill',
  master: 70,
  music: 60,
  shuffle: true,
  repeat: false,
  ambience: {},
};

export const cleanPresetName = (name: string): string => cleanText(name).slice(0, PRESET_NAME_MAX);

/** Levels above 0 for known ids (any id when there is no catalog, e.g. while reading a backup), clamped to 0–100. */
function cleanLevels(input: unknown, catalog: MixCatalog | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return out;
  for (const [id, raw] of Object.entries(input)) {
    if (catalog && !catalog.ambienceIds.has(id)) continue;
    const v = clampVolume(raw);
    if (v > 0) out[id] = v;
  }
  return out;
}

/**
 * Reads untrusted data: each bad field falls back to `fallback`'s value. With a `catalog` unknown moods / sounds are
 * dropped; without one (a backup is read before the manifests are consulted) they are kept and filtered when applied.
 */
export function normalizePresetMix(raw: unknown, catalog: MixCatalog | null, fallback: PresetMix): PresetMix {
  const o =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown, dflt: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clampVolume(v) : dflt;
  return {
    timeOfDay: o.timeOfDay === 'day' || o.timeOfDay === 'night' ? o.timeOfDay : fallback.timeOfDay,
    mood: typeof o.mood === 'string' && (!catalog || catalog.moods.includes(o.mood)) ? o.mood : fallback.mood,
    master: num(o.master, fallback.master),
    music: num(o.music, fallback.music),
    shuffle: typeof o.shuffle === 'boolean' ? o.shuffle : fallback.shuffle,
    repeat: typeof o.repeat === 'boolean' ? o.repeat : fallback.repeat,
    ambience: cleanLevels(o.ambience, catalog),
  };
}

export function newPreset(name: string, mix: PresetMix, now: number, id: string): PresetRec | null {
  const clean = cleanPresetName(name);
  if (!clean) return null;
  return {
    id,
    name: clean,
    mix: { ...mix, ambience: { ...mix.ambience } },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

/** A rename that cleans to nothing is ignored (the record is returned unchanged). */
export function renamePreset(p: PresetRec, name: string, now: number): PresetRec {
  const clean = cleanPresetName(name);
  return clean && clean !== p.name ? { ...p, name: clean, updatedAt: now } : p;
}

export const softDeletePreset = (p: PresetRec, now: number): PresetRec => ({
  ...p,
  deletedAt: now,
  updatedAt: now,
});
export const restorePreset = (p: PresetRec, now: number): PresetRec => ({
  ...p,
  deletedAt: null,
  updatedAt: now,
});

/** Parses one preset record from a backup file / sync payload; null when malformed. */
export function parsePresetRec(
  r: Record<string, unknown>,
  catalog: MixCatalog | null,
  fallback: PresetMix,
): PresetRec | null {
  const deletedAt =
    r.deletedAt == null
      ? null
      : typeof r.deletedAt === 'number' && Number.isFinite(r.deletedAt)
        ? r.deletedAt
        : undefined;
  const name = typeof r.name === 'string' ? cleanPresetName(r.name) : '';
  if (
    typeof r.id !== 'string' ||
    !r.id ||
    !name ||
    deletedAt === undefined ||
    typeof r.createdAt !== 'number' ||
    typeof r.updatedAt !== 'number' ||
    !Number.isFinite(r.createdAt) ||
    !Number.isFinite(r.updatedAt)
  )
    return null;
  return {
    id: r.id,
    name,
    mix: normalizePresetMix(r.mix, catalog, fallback),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt,
  };
}

/** Same mix (ignores zero levels)? Used to mark the preset that matches what is playing. */
export function sameMix(a: PresetMix, b: PresetMix): boolean {
  const keys = new Set([...Object.keys(a.ambience), ...Object.keys(b.ambience)]);
  for (const k of keys) if ((a.ambience[k] ?? 0) !== (b.ambience[k] ?? 0)) return false;
  return (
    a.timeOfDay === b.timeOfDay &&
    a.mood === b.mood &&
    a.master === b.master &&
    a.music === b.music &&
    a.shuffle === b.shuffle &&
    a.repeat === b.repeat
  );
}
