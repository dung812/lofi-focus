/**
 * Keeps the scene video moving over a long session.
 *
 * The bug it fixes (2026-12-02, Dung on deskloop.pages.dev, desktop Chrome): after a while the scene froze on one frame while the
 * music and the timer went on, until the page was reloaded. Reproduced with Chrome's DevTools protocol
 * (`Browser.crashGpuProcess`): when Chrome's GPU process restarts (the computer sleeps, the display turns off, a driver reset, a
 * monitor plugged in), a <video> that is decoding on the GPU at that moment fails with `PIPELINE_ERROR_DECODE`: the element
 * pauses for good with `error.code === 3` (MEDIA_ERR_DECODE) and keeps its last frame on screen. `play()` does nothing to such an
 * element; only loading the file again does. A video paused in a hidden tab is not hit (Chrome has released its decoder).
 *
 * Pure: the caller samples the shown <video> (on its `error` event, when the tab comes back, and on a slow heartbeat while the
 * tab is visible) and does what `checkPlayback` says: nothing, `play()`, or load the file again. Reloads that do not bring the
 * video back are spaced out (`reloadBackoff`), so a file that cannot load (offline, not cached) is not fetched in a loop.
 */

export type WatchAction = 'none' | 'play' | 'reload';

/** Why the video was nudged or reloaded (shown in Settings → Device check). */
export type WatchReason = 'decode' | 'network' | 'error' | 'paused' | 'stalled';

/** One look at the shown <video>. */
export interface PlaybackSample {
  /** Milliseconds on the caller's clock (e.g. `performance.now()`). */
  at: number;
  /** `video.currentTime` */
  time: number;
  paused: boolean;
  /** `video.error?.code`: 1 aborted, 2 network, 3 decode, 4 source not supported; null when there is no error. */
  errorCode: number | null;
  /** `networkState === NETWORK_LOADING`: still downloading, so a stall may just be a slow connection. */
  loading: boolean;
}

export interface WatchState {
  /** `currentTime` last seen, and since when it has not moved. */
  time: number;
  since: number;
  /** `play()` was already tried for this stall. */
  nudged: boolean;
  /** Reloads in a row that were not followed by playback, and when the last one was. */
  failures: number;
  lastReloadAt: number;
}

export interface WatchResult {
  state: WatchState;
  action: WatchAction;
  /** Set when the action is not 'none'. */
  reason?: WatchReason;
}

/** How often the shown video is looked at while the tab is visible. */
export const HEARTBEAT_MS = 5_000;
/** A video that should play and has not moved for this long is reloaded. */
export const STALL_MS = 4_000;
/** The same while the file is still downloading (a 2160p loop is ~14 Mbit/s): give a slow connection time. */
export const SLOW_STALL_MS = 30_000;
/** Minimum time since the previous reload, by the number of reloads in a row that did not help. */
export const RELOAD_BACKOFF_MS: readonly number[] = [0, 2_000, 5_000, 15_000, 30_000, 60_000];

export const reloadBackoff = (failures: number): number =>
  RELOAD_BACKOFF_MS[Math.min(Math.max(0, failures), RELOAD_BACKOFF_MS.length - 1)]!;

export const initialWatch = (s: PlaybackSample): WatchState => ({
  time: s.time,
  since: s.at,
  nudged: false,
  failures: 0,
  lastReloadAt: Number.NEGATIVE_INFINITY,
});

/**
 * Starts counting again from this sample without forgetting the reload history. For a different element (a reload or a scene
 * change put another layer on screen) and when the tab comes back (the pause while it was hidden is not a stall).
 */
export const rebaseWatch = (state: WatchState | null, s: PlaybackSample): WatchState =>
  state ? { ...state, time: s.time, since: s.at, nudged: false } : initialWatch(s);

function errorReason(code: number): WatchReason {
  if (code === 3) return 'decode';
  if (code === 2) return 'network';
  return 'error';
}

/**
 * What to do about a video that should be playing (the caller only asks while the tab is visible, Battery saver is off and no
 * scene change is in flight). `state` is null on the first look.
 */
export function checkPlayback(state: WatchState | null, s: PlaybackSample): WatchResult {
  const prev = state ?? initialWatch(s);
  let reason: WatchReason;
  if (s.errorCode !== null) {
    reason = errorReason(s.errorCode);
  } else {
    const moved = s.time !== prev.time;
    if (s.paused && !prev.nudged) {
      // Paused by something else than this app (the browser, a failed resume): a plain play() is enough most of the time.
      // If it moved since the last look, it stopped in between: the stall clock starts now.
      const since = moved ? s.at : prev.since;
      return { state: { ...prev, time: s.time, since, nudged: true }, action: 'play', reason: 'paused' };
    }
    if (moved) {
      // Moving: the video is fine, and so was the last reload if there was one.
      return { state: { ...prev, time: s.time, since: s.at, nudged: false, failures: 0 }, action: 'none' };
    }
    const limit = s.loading && !s.paused ? SLOW_STALL_MS : STALL_MS;
    if (s.at - prev.since < limit) return { state: prev, action: 'none' };
    reason = s.paused ? 'paused' : 'stalled';
  }
  if (s.at - prev.lastReloadAt < reloadBackoff(prev.failures)) return { state: prev, action: 'none' };
  return {
    state: { time: s.time, since: s.at, nudged: false, failures: prev.failures + 1, lastReloadAt: s.at },
    action: 'reload',
    reason,
  };
}
