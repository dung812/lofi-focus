import { describe, expect, it } from 'vitest';
import {
  HEARTBEAT_MS,
  RELOAD_BACKOFF_MS,
  SLOW_STALL_MS,
  STALL_MS,
  checkPlayback,
  initialWatch,
  rebaseWatch,
  reloadBackoff,
  type PlaybackSample,
  type WatchState,
} from '../../src/core/videoWatch';

/** A playing, fully loaded video at `time` seconds, looked at `at` ms. */
const sample = (at: number, time: number, extra: Partial<PlaybackSample> = {}): PlaybackSample => ({
  at,
  time,
  paused: false,
  errorCode: null,
  loading: false,
  ...extra,
});

/** Runs the samples in order and returns every result. */
const run = (samples: PlaybackSample[], start: WatchState | null = null) => {
  let state = start;
  return samples.map((s) => {
    const r = checkPlayback(state, s);
    state = r.state;
    return r;
  });
};

describe('scene video watchdog', () => {
  it('leaves a video that keeps moving alone (and a loop back to 0 is movement too)', () => {
    const results = run([sample(0, 3.2), sample(5_000, 8.2), sample(10_000, 3.2), sample(15_000, 8.21)]);
    expect(results.map((r) => r.action)).toEqual(['none', 'none', 'none', 'none']);
  });

  it('reloads at once a video that failed with a decode error (what a GPU process restart does)', () => {
    const [first, second] = run([sample(0, 4), sample(5_000, 6.28, { paused: true, errorCode: 3 })]);
    expect(first!.action).toBe('none');
    expect(second).toMatchObject({ action: 'reload', reason: 'decode' });
    // even on the very first look
    expect(checkPlayback(null, sample(0, 6.28, { paused: true, errorCode: 3 }))).toMatchObject({
      action: 'reload',
      reason: 'decode',
    });
  });

  it('names network and other errors', () => {
    expect(checkPlayback(null, sample(0, 1, { errorCode: 2 })).reason).toBe('network');
    expect(checkPlayback(null, sample(0, 1, { errorCode: 4 })).reason).toBe('error');
  });

  it('tries play() once on an unexpected pause, then reloads if it still does not move', () => {
    const results = run([
      sample(0, 5),
      sample(HEARTBEAT_MS, 5, { paused: true }),
      sample(2 * HEARTBEAT_MS, 5, { paused: true }),
    ]);
    expect(results.map((r) => r.action)).toEqual(['none', 'play', 'reload']);
    expect(results[1]!.reason).toBe('paused');
    expect(results[2]!.reason).toBe('paused');
  });

  it('a video paused since the last look (it moved before stopping) is nudged at once, the stall clock starts then', () => {
    const results = run([
      sample(0, 5),
      sample(5_000, 7.5, { paused: true }),
      sample(5_000 + STALL_MS - 1, 7.5, { paused: true }),
      sample(5_000 + STALL_MS, 7.5, { paused: true }),
    ]);
    expect(results.map((r) => r.action)).toEqual(['none', 'play', 'none', 'reload']);
    expect(results[1]!.state).toMatchObject({ time: 7.5, since: 5_000, nudged: true });
  });

  it('a play() that works clears the nudge', () => {
    const results = run([sample(0, 5), sample(5_000, 5, { paused: true }), sample(10_000, 9)]);
    expect(results.map((r) => r.action)).toEqual(['none', 'play', 'none']);
    expect(results[2]!.state.nudged).toBe(false);
  });

  it('reloads a video that is not paused but has not moved for STALL_MS', () => {
    const results = run([sample(0, 7), sample(STALL_MS - 1, 7), sample(STALL_MS, 7)]);
    expect(results.map((r) => r.action)).toEqual(['none', 'none', 'reload']);
    expect(results[2]!.reason).toBe('stalled');
  });

  it('gives a file that is still downloading much longer before calling it stalled', () => {
    const loading = { loading: true };
    const results = run([
      sample(0, 2, loading),
      sample(STALL_MS + 1_000, 2, loading),
      sample(SLOW_STALL_MS - 1, 2, loading),
      sample(SLOW_STALL_MS, 2, loading),
    ]);
    expect(results.map((r) => r.action)).toEqual(['none', 'none', 'none', 'reload']);
  });

  it('spaces out reloads that do not help, and starts over once the video moves again', () => {
    const broken = (at: number) => sample(at, 6.28, { paused: true, errorCode: 3 });
    let state: WatchState | null = null;
    const reloadsAt: number[] = [];
    for (let at = 0; at <= 120_000; at += HEARTBEAT_MS) {
      const r = checkPlayback(state, broken(at));
      state = r.state;
      if (r.action === 'reload') reloadsAt.push(at);
    }
    // 0, then at least 2 s, 5 s, 15 s, 30 s, 60 s apart (on a 5 s heartbeat)
    expect(reloadsAt).toEqual([0, 5_000, 10_000, 25_000, 55_000, 115_000]);
    for (let i = 1; i < reloadsAt.length; i++)
      expect(reloadsAt[i]! - reloadsAt[i - 1]!).toBeGreaterThanOrEqual(reloadBackoff(i));
    expect(state!.failures).toBe(6);

    // the reload finally worked: the new layer is rebased, then moves → the history is cleared
    state = rebaseWatch(state, sample(121_000, 0.1));
    expect(state.failures).toBe(6);
    const moving = checkPlayback(state, sample(126_000, 5.1));
    expect(moving.action).toBe('none');
    expect(moving.state.failures).toBe(0);
    expect(checkPlayback(moving.state, broken(130_000)).action).toBe('reload');
  });

  it('rebasing (tab back, other layer) restarts the stall clock but keeps the reload history', () => {
    const state: WatchState = { time: 4, since: 0, nudged: true, failures: 2, lastReloadAt: 1_000 };
    const back = rebaseWatch(state, sample(600_000, 4, { paused: true }));
    expect(back).toEqual({ time: 4, since: 600_000, nudged: false, failures: 2, lastReloadAt: 1_000 });
    // ten minutes paused in a hidden tab is not a stall: the first look after coming back only nudges
    expect(checkPlayback(back, sample(600_000 + HEARTBEAT_MS, 4, { paused: true })).action).toBe('play');
    expect(rebaseWatch(null, sample(5, 1))).toEqual(initialWatch(sample(5, 1)));
  });

  it('backoff table: immediate first, capped at the last step', () => {
    expect(reloadBackoff(0)).toBe(0);
    expect(reloadBackoff(-3)).toBe(0);
    expect(reloadBackoff(99)).toBe(RELOAD_BACKOFF_MS[RELOAD_BACKOFF_MS.length - 1]);
    expect(STALL_MS).toBeLessThan(HEARTBEAT_MS); // a stall is caught on the next heartbeat
  });
});
