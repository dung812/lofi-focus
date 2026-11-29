/**
 * Eviction policy for decoded ambience buffers. Decoded PCM is large (a 60 s stereo 44.1 kHz clip ≈ 21 MB), so only a
 * few are kept. Pure: the engine owns the actual `AudioBuffer`s and asks this module what to drop.
 */

export const MAX_DECODED_BUFFERS = 6;

export interface CacheEntry {
  id: string;
  /** Monotonic "last used" stamp (any increasing number). */
  lastUsed: number;
}

/**
 * Ids to release, oldest first, so that at most `max` entries remain. Entries in `keep` (the audible ones) are never
 * returned, even if that leaves the cache above `max`.
 */
export function planEviction(
  entries: readonly CacheEntry[],
  keep: ReadonlySet<string>,
  max: number = MAX_DECODED_BUFFERS,
): string[] {
  const excess = entries.length - Math.max(0, max);
  if (excess <= 0) return [];
  return entries
    .filter((e) => !keep.has(e.id))
    .sort((a, b) => a.lastUsed - b.lastUsed)
    .slice(0, excess)
    .map((e) => e.id);
}
