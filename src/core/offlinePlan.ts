import { videoSrc, type VideoFiles, type VideoQuality } from './videoQuality.ts';

/**
 * The offline media pack: which files to download and how far along we are. Pure; the download itself is in
 * lib/offline (it needs `fetch` and the Cache Storage).
 */

/** Name of the Cache Storage cache that `public/sw-media.js` fills (keep in sync with that file). */
/**
 * The message the page sends to the running service worker before a waiting update takes over: public/sw-media.js then aborts
 * its background downloads, so the new worker can activate at once (same text there, a unit test checks it).
 */
export const MEDIA_RELEASE_MESSAGE = 'LOFI_RELEASE_MEDIA';

/**
 * The message the page sends when a video or a track starts playing (`{ type, url }`). public/sw-media.js waits for it (or a
 * fallback delay) before it downloads that file in the background for the cache, so on a first visit the background copy does
 * not compete with the stream the media element is still waiting for.
 */
export const MEDIA_PLAYING_MESSAGE = 'LOFI_MEDIA_PLAYING';

export const MEDIA_CACHE = 'lofi-media-v2';

export type OfflineKind = 'music' | 'ambience' | 'video';

export interface OfflineFile {
  /** site-relative path, e.g. /assets/music/chill1.mp3 */
  url: string;
  kind: OfflineKind;
}

export interface OfflineSources {
  musicSrcs: readonly string[];
  ambienceSrcs: readonly string[];
  /** one entry per scene variant: every quality it has, the plan picks one */
  videos: readonly VideoFiles[];
}

/** `/assets/a b.mp3` → `/assets/a%20b.mp3`, the form in the Cache Storage keys (unparsable input is returned as is). */
export function canonicalPath(path: string): string {
  try {
    return new URL(path, 'http://x').pathname;
  } catch {
    return path;
  }
}

/**
 * Every file of the pack, once each (duplicates removed). Videos: only the quality this device plays (`videoQuality`:
 * 720p on phones, 1080p or 2160p elsewhere), the others would never be used there.
 */
export function buildOfflinePlan(src: OfflineSources, quality: VideoQuality): OfflineFile[] {
  const seen = new Set<string>();
  const out: OfflineFile[] = [];
  const add = (raw: string, kind: OfflineKind) => {
    // the cache stores the encoded form ("a b.mp3" → "a%20b.mp3"): use that form here too, or such a file never counts as cached
    const url = raw ? canonicalPath(raw) : raw;
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, kind });
  };
  for (const u of src.musicSrcs) add(u, 'music');
  // sounds made by code (`synth:<id>`) are not files: nothing to download
  for (const u of src.ambienceSrcs) if (u.startsWith('/')) add(u, 'ambience');
  for (const v of src.videos) add(videoSrc(v, quality), 'video');
  return out;
}

export interface OfflineStatus {
  total: number;
  cached: number;
  /** files still to download */
  missing: OfflineFile[];
  /** the pack is complete */
  complete: boolean;
}

/** Compares the plan with the cached paths. */
export function offlineStatus(plan: readonly OfflineFile[], cachedPaths: ReadonlySet<string>): OfflineStatus {
  const missing = plan.filter((f) => !cachedPaths.has(f.url));
  return {
    total: plan.length,
    cached: plan.length - missing.length,
    missing,
    complete: missing.length === 0 && plan.length > 0,
  };
}

/** Sum of the known sizes of `files` (unknown ones count as 0). */
export function totalBytes(files: readonly OfflineFile[], sizes: ReadonlyMap<string, number>): number {
  let sum = 0;
  for (const f of files) sum += sizes.get(f.url) ?? 0;
  return sum;
}

/** 1536 → "1.5 KB", 5_242_880 → "5.0 MB" (number formatting only, no wording). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return u === 0 ? `${Math.round(v)} ${units[u]}` : `${v.toFixed(1)} ${units[u]}`;
}

/** 0–100, never above 100, 0 when nothing is planned. */
export function percent(done: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/** Cache keys such as "http://host/assets/x.mp3" → "/assets/x.mp3" (anything unparsable is skipped). */
export function cachedPaths(keys: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const k of keys) {
    try {
      out.add(new URL(k, 'http://x').pathname);
    } catch {
      /* skip */
    }
  }
  return out;
}
