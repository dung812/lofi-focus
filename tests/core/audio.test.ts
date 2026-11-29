import { describe, expect, it } from 'vitest';
import { clampVolume, volumeToGain } from '../../src/core/volume';
import { dbToGain, formatClock } from '../../src/core/clock';
import {
  DEFAULT_RAIN_CONFIG,
  RAIN_DEBOUNCE_MS,
  initialRain,
  nextRainCheck,
  stepRain,
  wantedRain,
  type RainState,
} from '../../src/core/rainLogic';
import { firstTrackId, nextTrackId, popHistory, prevTrackId, pushHistory } from '../../src/core/trackQueue';
import { planEviction } from '../../src/core/bufferCache';
import {
  DEFAULT_MASTER,
  DEFAULT_MUSIC,
  MIX_VERSION,
  cleanAmbience,
  defaultMix,
  parseMix,
  serializeMix,
  type MixCatalog,
} from '../../src/core/mixStorage';

describe('volume ↔ gain', () => {
  it('endpoints: 0 → silence, 100 → unity', () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(100)).toBe(1);
  });

  it('is monotonic and below the linear curve in the middle (perceptual)', () => {
    let prev = -1;
    for (let v = 0; v <= 100; v++) {
      const g = volumeToGain(v);
      expect(g).toBeGreaterThanOrEqual(prev);
      if (v > 0 && v < 100) expect(g).toBeLessThan(v / 100);
      prev = g;
    }
    expect(volumeToGain(50)).toBeCloseTo(0.25, 10);
  });

  it('clamps and sanitises input', () => {
    expect(clampVolume(-20)).toBe(0);
    expect(clampVolume(250)).toBe(100);
    expect(clampVolume(33.6)).toBe(34);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(Infinity)).toBe(0);
    expect(clampVolume('50')).toBe(0);
    expect(clampVolume(null)).toBe(0);
    expect(volumeToGain(500)).toBe(1);
    expect(volumeToGain(-5)).toBe(0);
  });
});

describe('clock helpers', () => {
  it('formatClock', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(59.4)).toBe('0:59');
    expect(formatClock(484.2)).toBe('8:04');
    expect(formatClock(3600)).toBe('1:00:00');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(-5)).toBe('0:00');
    expect(formatClock(Number.NaN)).toBe('0:00');
  });

  it('dbToGain: 0 dB is unity, ±6 dB ≈ ×2 / ×0.5, bad input is unity, range is clamped', () => {
    expect(dbToGain(undefined)).toBe(1);
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(6)).toBeCloseTo(1.995, 2);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 2);
    expect(dbToGain(Number.NaN)).toBe(1);
    expect(dbToGain(40)).toBeCloseTo(dbToGain(6), 10);
    expect(dbToGain(-40)).toBeCloseTo(dbToGain(-12), 10);
  });
});

describe('rain hysteresis', () => {
  const dry: RainState = { raining: false, pendingSince: null };
  const wet: RainState = { raining: true, pendingSince: null };

  it('wantedRain uses two thresholds', () => {
    expect(wantedRain(false, 9)).toBe(false);
    expect(wantedRain(false, 10)).toBe(true);
    expect(wantedRain(true, 5)).toBe(true);
    expect(wantedRain(true, 4)).toBe(false);
    // between the thresholds the state does not move either way
    for (const v of [5, 6, 7, 8, 9]) {
      expect(wantedRain(false, v)).toBe(false);
      expect(wantedRain(true, v)).toBe(true);
    }
  });

  it('rising: needs ≥ 10 % held for the debounce time', () => {
    let s = stepRain(dry, 12, 1000);
    expect(s).toEqual({ raining: false, pendingSince: 1000 });
    expect(nextRainCheck(s)).toBe(1000 + RAIN_DEBOUNCE_MS);
    s = stepRain(s, 12, 1399);
    expect(s.raining).toBe(false);
    s = stepRain(s, 12, 1400);
    expect(s).toEqual({ raining: true, pendingSince: null });
    expect(nextRainCheck(s)).toBeNull();
  });

  it('falling: stays raining down to 5 %, turns off only below it after the debounce', () => {
    let s = stepRain(wet, 7, 0);
    expect(s).toEqual(wet);
    s = stepRain(s, 5, 100);
    expect(s).toEqual(wet);
    s = stepRain(s, 4, 200);
    expect(s).toEqual({ raining: true, pendingSince: 200 });
    s = stepRain(s, 0, 600);
    expect(s).toEqual({ raining: false, pendingSince: null });
  });

  it('between thresholds nothing changes and any pending change is cancelled', () => {
    let s = stepRain(dry, 15, 0);
    expect(s.pendingSince).toBe(0);
    s = stepRain(s, 7, 100); // dropped back into the dead band before the debounce elapsed
    expect(s).toEqual(dry);
    s = stepRain(s, 7, 10_000);
    expect(s).toEqual(dry);
  });

  it('rapid wiggle across the threshold never flips the state', () => {
    let s = dry;
    for (let t = 0; t < 4000; t += 50) {
      const v = Math.floor(t / 50) % 2 === 0 ? 20 : 2; // 50 ms up, 50 ms down
      s = stepRain(s, v, t);
      expect(s.raining).toBe(false);
    }
  });

  it('the debounce restarts after a cancelled attempt', () => {
    let s = stepRain(dry, 20, 0);
    s = stepRain(s, 0, 300); // cancelled
    s = stepRain(s, 20, 350); // new attempt starts at 350
    s = stepRain(s, 20, 700); // only 350 ms since the new attempt
    expect(s.raining).toBe(false);
    s = stepRain(s, 20, 750);
    expect(s.raining).toBe(true);
  });

  it('a late call after a long pause completes the pending change immediately', () => {
    let s = stepRain(dry, 40, 0);
    s = stepRain(s, 40, 60_000);
    expect(s.raining).toBe(true);
  });

  it('is pure: input state is not mutated', () => {
    const input: RainState = Object.freeze({ raining: false, pendingSince: null });
    stepRain(input, 50, 0);
    expect(input).toEqual({ raining: false, pendingSince: null });
  });

  it('initialRain skips the debounce for a restored mix', () => {
    expect(initialRain(20)).toEqual({ raining: true, pendingSince: null });
    expect(initialRain(9)).toEqual({ raining: false, pendingSince: null });
    expect(DEFAULT_RAIN_CONFIG.on).toBeGreaterThan(DEFAULT_RAIN_CONFIG.off);
  });
});

describe('track queue', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const seq = (values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length]!;
  };

  it('sequential next / prev wrap around', () => {
    expect(nextTrackId(ids, 'a', false, Math.random)).toBe('b');
    expect(nextTrackId(ids, 'd', false, Math.random)).toBe('a');
    expect(prevTrackId(ids, 'a', false, [], Math.random)).toBe('d');
    expect(prevTrackId(ids, 'c', false, [], Math.random)).toBe('b');
  });

  it('shuffle never repeats the current track, for every random value', () => {
    for (const current of ids) {
      for (let r = 0; r < 1; r += 0.01) {
        expect(nextTrackId(ids, current, true, () => r)).not.toBe(current);
        expect(prevTrackId(ids, current, true, [], () => r)).not.toBe(current);
      }
    }
  });

  it('shuffle can reach every other track', () => {
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.05) seen.add(nextTrackId(ids, 'a', true, () => r)!);
    expect([...seen].sort()).toEqual(['b', 'c', 'd']);
  });

  it('a single-track list repeats (there is no alternative) and an empty list yields null', () => {
    expect(nextTrackId(['x'], 'x', true, Math.random)).toBe('x');
    expect(nextTrackId(['x'], 'x', false, Math.random)).toBe('x');
    expect(nextTrackId([], null, true, Math.random)).toBeNull();
    expect(prevTrackId([], null, false, [], Math.random)).toBeNull();
    expect(firstTrackId([], true, Math.random)).toBeNull();
  });

  it('an unknown current track (e.g. after switching mood) yields a first pick', () => {
    expect(nextTrackId(ids, 'zzz', false, Math.random)).toBe('a');
    expect(nextTrackId(ids, null, true, seq([0.99]))).toBe('d');
    expect(firstTrackId(ids, false, Math.random)).toBe('a');
    expect(firstTrackId(ids, true, seq([0.5]))).toBe('c');
  });

  it('shuffle previous walks back through history, skipping stale and current ids', () => {
    expect(prevTrackId(ids, 'c', true, ['a', 'b'], Math.random)).toBe('b');
    expect(prevTrackId(ids, 'c', true, ['a', 'gone', 'c'], Math.random)).toBe('a');
    const p = prevTrackId(ids, 'c', true, [], seq([0]));
    expect(p).toBe('a');
  });

  it('history helpers cap size, collapse repeats and pop', () => {
    expect(pushHistory(['a'], 'a')).toEqual(['a']);
    expect(pushHistory(['a'], 'b')).toEqual(['a', 'b']);
    expect(pushHistory(['a', 'b', 'c'], 'd', 3)).toEqual(['b', 'c', 'd']);
    expect(popHistory(['a', 'b', 'a', 'c'], 'a')).toEqual(['a', 'b']);
    expect(popHistory(['a'], 'z')).toEqual(['a']);
  });
});

describe('decoded buffer cache policy', () => {
  const e = (id: string, lastUsed: number) => ({ id, lastUsed });

  it('evicts nothing while within the limit', () => {
    expect(planEviction([e('a', 1), e('b', 2)], new Set(), 6)).toEqual([]);
    expect(planEviction([e('a', 1), e('b', 2)], new Set(), 2)).toEqual([]);
  });

  it('evicts least recently used first, down to the limit', () => {
    const entries = [e('a', 5), e('b', 1), e('c', 3), e('d', 2), e('e', 4)];
    expect(planEviction(entries, new Set(), 3)).toEqual(['b', 'd']);
  });

  it('never evicts audible entries, even above the limit', () => {
    const entries = [e('a', 1), e('b', 2), e('c', 3), e('d', 4)];
    expect(planEviction(entries, new Set(['a', 'b']), 2)).toEqual(['c', 'd']);
    expect(planEviction(entries, new Set(['a', 'b', 'c', 'd']), 2)).toEqual([]);
  });

  it('does not mutate its input', () => {
    const entries = Object.freeze([e('a', 2), e('b', 1)]);
    expect(planEviction(entries, new Set(), 1)).toEqual(['b']);
  });
});

describe('mix storage', () => {
  const catalog: MixCatalog = {
    moods: ['chill', 'jazz', 'sleepy'],
    trackMood: { chill1: 'chill', chill2: 'chill', jazz1: 'jazz' },
    ambienceIds: new Set(['city-rain', 'fireplace', 'wind']),
  };
  const fallback = defaultMix({ mood: 'chill', ambience: { 'city-rain': 20, fireplace: 15 } }, catalog);

  it('defaultMix applies the suggestion over global defaults and drops unknown sounds', () => {
    expect(fallback).toEqual({
      mood: 'chill',
      trackId: null,
      master: DEFAULT_MASTER,
      music: DEFAULT_MUSIC,
      shuffle: true,
      repeat: false,
      ambience: { 'city-rain': 20, fireplace: 15 },
    });
    expect(defaultMix({ mood: 'nope', ambience: { ghost: 50, wind: 9 } }, catalog)).toMatchObject({
      mood: 'chill',
      ambience: { wind: 9 },
    });
    expect(defaultMix(undefined, catalog).ambience).toEqual({});
  });

  it('round-trips', () => {
    const mix = {
      ...fallback,
      mood: 'jazz',
      trackId: 'jazz1',
      master: 55,
      music: 33,
      shuffle: false,
      repeat: true,
    };
    expect(parseMix(serializeMix(mix), catalog, fallback)).toEqual(mix);
  });

  it('serialises only audible sounds and omits an empty track id', () => {
    const json = JSON.parse(serializeMix({ ...fallback, ambience: { wind: 0, fireplace: 12 } }));
    expect(json).toEqual({
      v: MIX_VERSION,
      mood: 'chill',
      master: 70,
      music: 60,
      shuffle: true,
      repeat: false,
      ambience: { fireplace: 12 },
    });
  });

  it('missing, empty or corrupt input → null (caller applies defaults), never throws', () => {
    for (const raw of [null, undefined, '', '{', 'null', '[]', '42', '"x"', '{"v":1', 'undefined']) {
      expect(parseMix(raw as string | null, catalog, fallback), String(raw)).toBeNull();
    }
  });

  it('wrong or future version → null', () => {
    expect(parseMix(JSON.stringify({ v: 2, mood: 'jazz' }), catalog, fallback)).toBeNull();
    expect(parseMix(JSON.stringify({ v: 0, mood: 'jazz' }), catalog, fallback)).toBeNull();
    expect(parseMix(JSON.stringify({ mood: 'jazz' }), catalog, fallback)).toBeNull();
    expect(parseMix(JSON.stringify({ v: '1', mood: 'jazz' }), catalog, fallback)).toBeNull();
  });

  it('drops unknown ids, clamps numbers, falls back per field', () => {
    const raw = JSON.stringify({
      v: 1,
      mood: 'polka',
      trackId: 'chill2',
      master: 250,
      music: -3,
      shuffle: 'yes',
      ambience: { 'city-rain': 140, ghost: 50, wind: 'loud', fireplace: 0, bad: null },
    });
    expect(parseMix(raw, catalog, fallback)).toEqual({
      mood: 'chill', // unknown mood → fallback mood
      trackId: 'chill2', // belongs to the (fallback) mood
      master: 100,
      music: 0,
      shuffle: true,
      repeat: false, // older files have no "repeat": it falls back to off
      ambience: { 'city-rain': 100 },
    });
  });

  it('drops a track id that belongs to another mood or no longer exists', () => {
    expect(
      parseMix(JSON.stringify({ v: 1, mood: 'jazz', trackId: 'chill1' }), catalog, fallback)?.trackId,
    ).toBeNull();
    expect(
      parseMix(JSON.stringify({ v: 1, mood: 'jazz', trackId: 'gone' }), catalog, fallback)?.trackId,
    ).toBeNull();
    expect(
      parseMix(JSON.stringify({ v: 1, mood: 'jazz', trackId: 'jazz1' }), catalog, fallback)?.trackId,
    ).toBe('jazz1');
  });

  it('a stored empty ambience stays empty (the user silenced everything; do not re-suggest)', () => {
    const parsed = parseMix(JSON.stringify({ v: 1, mood: 'chill', ambience: {} }), catalog, fallback);
    expect(parsed?.ambience).toEqual({});
  });

  it('cleanAmbience tolerates non-objects', () => {
    expect(cleanAmbience(null, catalog)).toEqual({});
    expect(cleanAmbience([1, 2], catalog)).toEqual({});
    expect(cleanAmbience('x', catalog)).toEqual({});
  });
});
