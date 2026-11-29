/**
 * Track picking for the music player. Pure: randomness is passed in (`rand` returns [0, 1)).
 * Rules: the same track never plays twice in a row when there is a choice; shuffle "previous" walks back through
 * the real play history; sequential mode wraps around.
 */

export type Rand = () => number;

const indexOf = (ids: readonly string[], id: string | null): number => (id === null ? -1 : ids.indexOf(id));

function randomExcluding(ids: readonly string[], exclude: string | null, rand: Rand): string | null {
  const pool = exclude === null ? ids : ids.filter((id) => id !== exclude);
  const from = pool.length > 0 ? pool : ids; // a single-track list may repeat
  if (from.length === 0) return null;
  const i = Math.min(from.length - 1, Math.floor(rand() * from.length));
  return from[i] ?? null;
}

/** First track to play when nothing is selected yet (or the saved one is gone). */
export function firstTrackId(ids: readonly string[], shuffle: boolean, rand: Rand): string | null {
  if (ids.length === 0) return null;
  return shuffle ? randomExcluding(ids, null, rand) : (ids[0] ?? null);
}

/** The track after `currentId`. Unknown / null current → the first pick. */
export function nextTrackId(
  ids: readonly string[],
  currentId: string | null,
  shuffle: boolean,
  rand: Rand,
): string | null {
  if (ids.length === 0) return null;
  const at = indexOf(ids, currentId);
  if (at < 0) return firstTrackId(ids, shuffle, rand);
  if (shuffle) return randomExcluding(ids, currentId, rand);
  return ids[(at + 1) % ids.length] ?? null;
}

/**
 * The track before `currentId`. In shuffle mode: the most recent history entry that is still in `ids` and is not the
 * current track; with no usable history, a random other track. Sequential mode: previous in list order, wrapping.
 */
export function prevTrackId(
  ids: readonly string[],
  currentId: string | null,
  shuffle: boolean,
  history: readonly string[],
  rand: Rand,
): string | null {
  if (ids.length === 0) return null;
  const at = indexOf(ids, currentId);
  if (at < 0) return firstTrackId(ids, shuffle, rand);
  if (shuffle) {
    for (let i = history.length - 1; i >= 0; i--) {
      const id = history[i]!;
      if (id !== currentId && ids.includes(id)) return id;
    }
    return randomExcluding(ids, currentId, rand);
  }
  return ids[(at - 1 + ids.length) % ids.length] ?? null;
}

export const HISTORY_MAX = 30;

/** Returns a new history with `id` appended (consecutive duplicates collapsed, size capped). */
export function pushHistory(history: readonly string[], id: string, max = HISTORY_MAX): string[] {
  if (history[history.length - 1] === id) return history.slice(-max);
  return [...history, id].slice(-max);
}

/** Removes the newest occurrence of `id` from the end of the history (used after going "previous"). */
export function popHistory(history: readonly string[], id: string): string[] {
  const i = history.lastIndexOf(id);
  return i < 0 ? [...history] : history.slice(0, i);
}
