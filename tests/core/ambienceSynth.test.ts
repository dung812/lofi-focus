import { describe, expect, it } from 'vitest';
import {
  SYNTH_IDS,
  SYNTH_RATE,
  SYNTH_SECONDS,
  TARGET_RMS,
  isSynthId,
  renderAmbience,
  rms,
  seeded,
  type SynthId,
} from '../../src/core/ambienceSynth';

/* The sounds are rendered once and shared by the tests (rendering all of them takes a few seconds). */
const cache = new Map<SynthId, ReturnType<typeof renderAmbience>>();
const sound = (id: SynthId) => {
  let s = cache.get(id);
  if (!s) cache.set(id, (s = renderAmbience(id)));
  return s;
};

const N = SYNTH_RATE * SYNTH_SECONDS;

/** Power spectrum averaged over a few windows (radix-2 FFT, Hann window). */
function spectrum(
  x: Float32Array,
  size = 16384,
  windows = 8,
): { power: Float64Array; hz: (bin: number) => number } {
  const power = new Float64Array(size / 2);
  const step = Math.floor((x.length - size) / (windows - 1));
  for (let w = 0; w < windows; w++) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < size; i++)
      re[i] = x[w * step + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j]!, re[i]!];
        [im[i], im[j]] = [im[j]!, im[i]!];
      }
    }
    for (let len = 2; len <= size; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      for (let i = 0; i < size; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(ang * k);
          const wi = Math.sin(ang * k);
          const a = i + k;
          const b = a + len / 2;
          const tr = re[b]! * wr - im[b]! * wi;
          const ti = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - tr;
          im[b] = im[a]! - ti;
          re[a] = re[a]! + tr;
          im[a] = im[a]! + ti;
        }
      }
    }
    for (let i = 0; i < size / 2; i++) power[i] = power[i]! + re[i]! * re[i]! + im[i]! * im[i]!;
  }
  return { power, hz: (bin) => (bin * SYNTH_RATE) / size };
}

const band = (s: ReturnType<typeof spectrum>, lo: number, hi: number) => {
  let sum = 0;
  for (let i = 1; i < s.power.length; i++) if (s.hz(i) >= lo && s.hz(i) < hi) sum += s.power[i]!;
  return sum;
};

const total = (s: ReturnType<typeof spectrum>) => band(s, 20, SYNTH_RATE / 2);

describe('ambient sounds made by code: every sound', () => {
  it('there are 16, and the type guard knows them', () => {
    expect(SYNTH_IDS).toHaveLength(16);
    expect(isSynthId('fan')).toBe(true);
    expect(isSynthId('lofi')).toBe(false);
  });

  for (const id of SYNTH_IDS) {
    it(`${id}: a full loop, finite, at the common loudness, no DC, soft peaks, a loop with no click at the seam`, () => {
      const { rate, channels } = sound(id);
      expect(rate).toBe(SYNTH_RATE);
      expect([1, 2]).toContain(channels.length);
      for (const ch of channels) {
        expect(ch.length).toBe(N);
        let peak = 0;
        let sum = 0;
        let bad = 0;
        for (let i = 0; i < ch.length; i++) {
          const v = ch[i]!;
          if (!Number.isFinite(v)) bad++;
          peak = Math.max(peak, Math.abs(v));
          sum += v;
        }
        expect(bad).toBe(0);
        expect(rms(ch)).toBeGreaterThan(TARGET_RMS * 0.7);
        expect(rms(ch)).toBeLessThan(TARGET_RMS * 1.02);
        expect(peak).toBeLessThanOrEqual(0.96);
        expect(peak).toBeGreaterThan(0.1); // not flat
        expect(Math.abs(sum / ch.length)).toBeLessThan(0.002);
        // the jump from the last sample to the first is no bigger than the usual sample-to-sample step
        let d2 = 0;
        for (let i = 1; i < ch.length; i++) d2 += (ch[i]! - ch[i - 1]!) ** 2;
        const step = Math.sqrt(d2 / (ch.length - 1));
        expect(Math.abs(ch[0]! - ch[ch.length - 1]!)).toBeLessThan(6 * step + 1e-4);
      }
    });
  }

  it('the same sound is identical every time, and stereo channels are different recordings', () => {
    const again = renderAmbience('wind');
    const first = sound('wind');
    for (let i = 0; i < N; i += 997) expect(again.channels[0]![i]).toBe(first.channels[0]![i]);
    let dot = 0;
    for (let i = 0; i < N; i++) dot += first.channels[0]![i]! * first.channels[1]![i]!;
    const corr = dot / (N * rms(first.channels[0]!) * rms(first.channels[1]!));
    expect(Math.abs(corr)).toBeLessThan(0.3);
    expect(seeded(1)()).toBe(seeded(1)());
    expect(seeded(1)()).not.toBe(seeded(2)());
  });

  it('a shorter loop works too (used by tests and low-memory cases)', () => {
    const s = renderAmbience('fireplace', 8000, 4);
    expect(s.channels[0]!.length).toBe(32_000);
    expect(rms(s.channels[0]!)).toBeGreaterThan(0.03);
  });
});

describe('ambient sounds made by code: each one sounds like what it is called (spectrum and shape)', () => {
  const spec = (id: SynthId) => spectrum(sound(id).channels[0]!);

  it('rain is bright: far more energy above 1.5 kHz than below 300 Hz (city rain, forest rain)', () => {
    for (const id of ['city-rain', 'forest-rain'] as const) {
      const s = spec(id);
      expect(band(s, 1500, 10000) / band(s, 20, 300), id).toBeGreaterThan(2.5);
    }
  });

  it('a storm is rain plus thunder: a solid part of its energy is still the bright rain', () => {
    const s = spec('summer-storm');
    expect(band(s, 1500, 10000) / total(s)).toBeGreaterThan(0.25);
  });

  it('forest rain is darker than city rain (softer on leaves)', () => {
    const city = spec('city-rain');
    const forest = spec('forest-rain');
    expect(band(forest, 6000, 12000) / total(forest)).toBeLessThan(band(city, 6000, 12000) / total(city));
  });

  it('the fan has a motor hum: a clear peak at 90 Hz', () => {
    const s = spectrum(sound('fan').channels[0]!, 32768, 4);
    const at = Math.round((90 * 32768) / SYNTH_RATE);
    const peak = Math.max(s.power[at - 1]!, s.power[at]!, s.power[at + 1]!);
    const around = [
      ...s.power.slice(Math.round((250 * 32768) / SYNTH_RATE), Math.round((600 * 32768) / SYNTH_RATE)),
    ].sort((a, b) => a - b);
    expect(peak / around[Math.floor(around.length / 2)]!).toBeGreaterThan(50);
  });

  it('wind is low and mid, not hissy; a blizzard is higher and more strained than a breeze', () => {
    const w = spec('wind');
    expect(band(w, 100, 1500) / band(w, 4000, 10000)).toBeGreaterThan(4);
    const b = spec('blizzard');
    const centroid = (s: ReturnType<typeof spectrum>) => {
      let num = 0;
      let den = 0;
      for (let i = 1; i < s.power.length; i++) {
        num += s.hz(i) * s.power[i]!;
        den += s.power[i]!;
      }
      return num / den;
    };
    expect(centroid(b)).toBeGreaterThan(centroid(w));
  });

  it('people talking sits in the voice band (150 Hz to 3.5 kHz holds nearly everything)', () => {
    const s = spec('people-talking');
    expect(band(s, 150, 3500) / total(s)).toBeGreaterThan(0.9);
  });

  it('traffic is low: more below 400 Hz than above 2 kHz', () => {
    const s = spec('city-traffic');
    expect(band(s, 20, 400)).toBeGreaterThan(band(s, 2000, 12000));
  });

  it('fires crackle: the signal has sharp spikes (high kurtosis of the sample-to-sample change)', () => {
    for (const id of ['fireplace', 'campfire'] as const) {
      const x = sound(id).channels[0]!;
      let m2 = 0;
      let m4 = 0;
      const d = new Float64Array(x.length - 1);
      for (let i = 1; i < x.length; i++) d[i - 1] = x[i]! - x[i - 1]!;
      for (const v of d) m2 += v * v;
      m2 /= d.length;
      for (const v of d) m4 += v ** 4;
      m4 /= d.length;
      expect(m4 / (m2 * m2), id).toBeGreaterThan(6);
    }
  });

  it('birds are sparse and high: peaks well above the average, energy between 1.5 and 7 kHz', () => {
    const x = sound('birds').channels[0]!;
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    expect(peak / rms(x)).toBeGreaterThan(3);
    const s = spec('birds');
    expect(band(s, 1500, 7000) / total(s)).toBeGreaterThan(0.6);
  });

  it('waves come and go: the loudness over 0.25 s windows varies by a large factor', () => {
    for (const id of ['waves', 'ocean'] as const) {
      const x = sound(id).channels[0]!;
      const win = SYNTH_RATE / 4;
      const levels: number[] = [];
      for (let i = 0; i + win <= x.length; i += win) levels.push(rms(x.subarray(i, i + win)));
      levels.sort((a, b) => a - b);
      expect(levels[levels.length - 2]! / levels[1]!, id).toBeGreaterThan(2.5);
    }
  });

  it('wind chimes ring at the pitches of the tubes, sparsely, the same strikes in both ears', () => {
    const { channels } = sound('wind-chimes');
    const [left, right] = channels as [Float32Array, Float32Array];
    let peak = 0;
    for (const v of left) peak = Math.max(peak, Math.abs(v));
    expect(peak / rms(left)).toBeGreaterThan(4); // struck now and then, not a steady tone
    const size = 32768;
    const s = spectrum(left, size, 4);
    const at = (hz: number) => {
      const b = Math.round((hz * size) / SYNTH_RATE);
      return Math.max(s.power[b - 1]!, s.power[b]!, s.power[b + 1]!);
    };
    const floor = [
      ...s.power.slice(Math.round((2000 * size) / SYNTH_RATE), Math.round((2500 * size) / SYNTH_RATE)),
    ].sort((a, b) => a - b)[Math.round((250 * size) / SYNTH_RATE)]!;
    for (const hz of [587.33, 659.26, 739.99, 880, 987.77, 1174.66])
      expect(at(hz) / floor, `${hz} Hz`).toBeGreaterThan(100);
    expect(band(s, 500, 12000) / total(s)).toBeGreaterThan(0.95); // nothing but the chimes (no breeze under them)
    // the two ears hear the same chimes (correlated), unlike the independent channels of rain or wind
    let dot = 0;
    for (let i = 0; i < N; i++) dot += left[i]! * right[i]!;
    expect(dot / (N * rms(left) * rms(right))).toBeGreaterThan(0.5);
  });

  it('a storm has thunder: short, loud, low rumbles that the rain alone does not have', () => {
    const x = sound('summer-storm').channels[0]!;
    // crude low-pass by averaging 100 samples, then the loudness over 0.5 s windows
    const lowAvg = new Float32Array(Math.floor(x.length / 100));
    for (let i = 0; i < lowAvg.length; i++) {
      let s = 0;
      for (let j = 0; j < 100; j++) s += x[i * 100 + j]!;
      lowAvg[i] = s / 100;
    }
    const win = Math.floor(SYNTH_RATE / 100 / 2);
    const levels: number[] = [];
    for (let i = 0; i + win <= lowAvg.length; i += win) levels.push(rms(lowAvg.subarray(i, i + win)));
    levels.sort((a, b) => a - b);
    expect(levels[levels.length - 1]! / levels[Math.floor(levels.length / 2)]!).toBeGreaterThan(2.5);
  });
});
