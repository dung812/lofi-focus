/**
 * Original ambient sounds, made by code. Pure DSP: no DOM, no clock, no files, no randomness except a seeded generator, so
 * every sound is the same on every device and in every test. The audio engine turns the numbers into a looping AudioBuffer
 * (see lib/audio/engine.ts, sources written `synth:<id>`).
 *
 * Why: the 15 recordings that came with the lofi.co set are only licensed for personal use. These replace them in builds that
 * are deployed. They are synthetic (filtered noise, resonators, random events), so they sound like stylised ambience, not like a
 * recording; a sound that is not good enough can be replaced by a real recording under a licence that allows it, one at a time,
 * by giving that ambience a file `src` instead of a `synth:` one.
 *
 * Seamless loops by construction: noise is processed circularly (a filter runs over the loop twice and the second pass is kept),
 * every modulation has a whole number of cycles per loop, and random events (crackles, drops, thunder, birds, cars) wrap around
 * the end of the buffer.
 */
import type { SynthId } from './synthIds.ts';

export const SYNTH_RATE = 24_000;
export const SYNTH_SECONDS = 30;

export { SYNTH_IDS, isSynthId, parseSynthSrc, synthSrc, type SynthId } from './synthIds.ts';

/** Loudness every sound is scaled to (RMS, full scale = 1); the engine's volume curve does the rest. */
export const TARGET_RMS = 0.07;

/* ------------------------------------------------------------------ toolkit */

type Rnd = () => number;
const TAU = Math.PI * 2;

/** Small seeded generator (mulberry32): uniform in [0, 1). */
export function seeded(seed: number): Rnd {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Env {
  n: number;
  rate: number;
  rnd: Rnd;
  /** 0 = left (or mono), 1 = right. Most recipes ignore it: each channel is simply a different seed. */
  channel: number;
}

const range = (rnd: Rnd, lo: number, hi: number) => lo + (hi - lo) * rnd();
const int = (rnd: Rnd, lo: number, hi: number) => Math.floor(range(rnd, lo, hi + 1));
const sq = (v: number) => v * v;

function white(e: Env): Float32Array {
  const x = new Float32Array(e.n);
  for (let i = 0; i < e.n; i++) x[i] = e.rnd() * 2 - 1;
  return x;
}

export function rms(x: Float32Array): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, x.length));
}

/** `x * (target / rms(x))`, in place; silence stays silence. */
function norm(x: Float32Array, target = 1): Float32Array {
  const r = rms(x);
  if (r > 1e-9) {
    const k = target / r;
    for (let i = 0; i < x.length; i++) x[i] = x[i]! * k;
  }
  return x;
}

/** Sum of weighted parts (all the same length). */
function mix(parts: [Float32Array, number][]): Float32Array {
  const out = new Float32Array(parts[0]![0].length);
  for (const [p, w] of parts) for (let i = 0; i < out.length; i++) out[i] = out[i]! + p[i]! * w;
  return out;
}

/** Multiplies `x` by a periodic envelope `f(i)` (in place). */
function shape(x: Float32Array, f: (i: number) => number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * f(i);
  return x;
}

type Mode = 'lp' | 'bp' | 'hp';
const CONTROL = 16; // filter coefficients are updated every 16 samples

/**
 * Resonant filter (state variable, zero-delay form) with a cutoff that may move: `fc` is a number or a function of the sample
 * index. Circular: it runs over the loop twice and keeps the second pass, so the end flows into the start without a click.
 */
function svf(
  x: Float32Array,
  mode: Mode,
  fc: number | ((i: number) => number),
  q: number,
  rate: number,
): Float32Array {
  const n = x.length;
  const out = new Float32Array(n);
  const k = 1 / q;
  let ic1 = 0;
  let ic2 = 0;
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      if (i % CONTROL === 0 || (pass === 0 && i === 0)) {
        const f = Math.min(typeof fc === 'number' ? fc : fc(i), rate * 0.45);
        const g = Math.tan((Math.PI * Math.max(10, f)) / rate);
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      }
      const v0 = x[i]!;
      const v3 = v0 - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      if (pass === 1) out[i] = mode === 'lp' ? v2 : mode === 'bp' ? v1 : v0 - k * v1 - v2;
    }
  }
  return out;
}

/** Adds a short waveform at `at`, wrapping around the end of the loop. */
function addEvent(out: Float32Array, at: number, wave: Float32Array, gain: number): void {
  const n = out.length;
  for (let j = 0; j < wave.length; j++) {
    const i = (at + j) % n;
    out[i] = out[i]! + wave[j]! * gain;
  }
}

/** A decaying burst of noise with a bright edge (a crackle, a drop). */
function burst(rnd: Rnd, samples: number, tauSamples: number): Float32Array {
  const w = new Float32Array(samples);
  let prev = 0;
  for (let j = 0; j < samples; j++) {
    const v = (rnd() * 2 - 1) * Math.exp(-j / tauSamples) * Math.min(1, j / 3);
    w[j] = v - 0.85 * prev;
    prev = v;
  }
  return w;
}

/** A pure tone with a falling / rising pitch and a smooth envelope (a bird note, a drip). */
function note(
  rate: number,
  f0: number,
  f1: number,
  seconds: number,
  harmonic = 0.2,
  vibrato = 0,
): Float32Array {
  const len = Math.max(8, Math.round(seconds * rate));
  const w = new Float32Array(len);
  let phase = 0;
  for (let j = 0; j < len; j++) {
    const t = j / len;
    const f = f0 + (f1 - f0) * t + vibrato * Math.sin(TAU * 38 * t * seconds);
    phase += (TAU * f) / rate;
    const env = Math.pow(Math.sin(Math.PI * t), 0.9);
    w[j] = env * (Math.sin(phase) + harmonic * Math.sin(2 * phase));
  }
  return w;
}

/** Slow, periodic random-looking gain: `cycles` whole cycles per loop. */
const lfo = (n: number, cycles: number, phase: number) => (i: number) =>
  Math.sin((TAU * cycles * i) / n + phase);

/** Remove DC, scale to the common loudness and softly limit the peaks. */
function finish(x: Float32Array): Float32Array {
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i]!;
  mean /= x.length;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! - mean;
  norm(x, TARGET_RMS);
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    // soft limit above 0.6: peaks bend towards 0.95 instead of clipping
    x[i] = Math.abs(v) <= 0.6 ? v : Math.sign(v) * (0.6 + 0.35 * Math.tanh((Math.abs(v) - 0.6) / 0.35));
  }
  return x;
}

/* ------------------------------------------------------------------ recipes */

interface RainOptions {
  hp: number;
  lp: number;
  dropsPerSecond: number;
  dropLevel: number;
}

/** Rain: a bed of band-limited noise, a mid layer, and many small drops. */
function rainBed(e: Env, o: RainOptions): Float32Array {
  const { n, rate, rnd } = e;
  const bed = norm(svf(svf(white(e), 'hp', o.hp, 0.7, rate), 'lp', o.lp, 0.7, rate));
  const mid = norm(svf(white(e), 'bp', 1600, 0.6, rate));
  const swell = lfo(n, 3, rnd() * TAU);
  const swell2 = lfo(n, 7, rnd() * TAU);
  const body = shape(
    mix([
      [bed, 1],
      [mid, 0.45],
    ]),
    (i) => 1 + 0.1 * swell(i) + 0.06 * swell2(i),
  );
  const drops = new Float32Array(n);
  const count = Math.round(o.dropsPerSecond * (n / rate));
  for (let d = 0; d < count; d++) {
    const len = int(rnd, 40, 180);
    addEvent(drops, int(rnd, 0, n - 1), burst(rnd, len, len / 4), 0.1 + 0.9 * sq(rnd()));
  }
  norm(drops);
  return mix([
    [norm(body), 1],
    [drops, o.dropLevel],
  ]);
}

function cityRain(e: Env): Float32Array {
  const { n, rate } = e;
  const rain = rainBed(e, { hp: 600, lp: 8000, dropsPerSecond: 30, dropLevel: 0.35 });
  const hiss = shape(
    norm(svf(white(e), 'bp', 260, 0.7, rate)),
    (i) => 0.8 + 0.2 * Math.sin((TAU * 5 * i) / n),
  );
  const rumble = norm(svf(white(e), 'lp', 90, 0.7, rate));
  return finish(
    mix([
      [rain, 1],
      [hiss, 0.28],
      [rumble, 0.2],
    ]),
  );
}

function forestRain(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const rain = rainBed(e, { hp: 450, lp: 5200, dropsPerSecond: 20, dropLevel: 0.45 });
  const drips = new Float32Array(n);
  for (let d = 0; d < Math.round(1.6 * (n / rate)); d++) {
    const f = range(rnd, 1500, 3200);
    addEvent(
      drips,
      int(rnd, 0, n - 1),
      note(rate, f, f * range(rnd, 0.8, 0.95), range(rnd, 0.03, 0.07), 0.1),
      0.3 + 0.7 * rnd(),
    );
  }
  const rustle = shape(
    norm(svf(white(e), 'bp', 2500, 0.4, rate)),
    (i) => 0.7 + 0.3 * Math.sin((TAU * 9 * i) / n),
  );
  return finish(
    mix([
      [rain, 1],
      [norm(drips), 0.25],
      [rustle, 0.12],
    ]),
  );
}

function fan(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const air = norm(
    mix([
      [svf(white(e), 'bp', 900, 0.5, rate), 1],
      [svf(white(e), 'lp', 2600, 0.7, rate), 0.6],
    ]),
  );
  // two motor hums whose frequencies fit a whole number of cycles in the loop (90 Hz and 120 Hz for 30 s)
  const secs = n / rate;
  const hum = new Float32Array(n);
  const amps = [1, 0.55, 0.35, 0.2, 0.1];
  const f1 = Math.round(90 * secs) / secs;
  const f2 = Math.round(120 * secs) / secs;
  const phases = amps.map(() => rnd() * TAU);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let h = 0; h < amps.length; h++)
      v += amps[h]! * Math.sin((TAU * f1 * (h + 1) * i) / rate + phases[h]!);
    hum[i] = v + 0.25 * Math.sin((TAU * f2 * i) / rate + phases[0]!);
  }
  const flutter = lfo(n, 15, rnd() * TAU);
  return finish(
    shape(
      mix([
        [air, 1],
        [norm(hum), 0.5],
      ]),
      (i) => 1 + 0.04 * flutter(i),
    ),
  );
}

/** A fire: a low rumble, a soft roar, and crackles of very different sizes. */
function fire(
  e: Env,
  o: { rumble: number; roar: number; small: number; big: number; crackle: number; hiss: number },
): Float32Array {
  const { n, rate, rnd } = e;
  const m1 = lfo(n, 5, rnd() * TAU);
  const m2 = lfo(n, 11, rnd() * TAU);
  const m3 = lfo(n, 9, rnd() * TAU);
  const rumble = shape(norm(svf(white(e), 'lp', 180, 0.7, rate)), (i) => 1 + 0.25 * m1(i) + 0.15 * m2(i));
  const roar = shape(norm(svf(white(e), 'bp', 550, 0.4, rate)), (i) => 0.6 + 0.4 * (0.5 + 0.5 * m3(i)));
  const crackles = new Float32Array(n);
  for (let c = 0; c < Math.round(o.small * (n / rate)); c++) {
    const len = int(rnd, 30, 260);
    addEvent(crackles, int(rnd, 0, n - 1), burst(rnd, len, len / 5), 0.04 + 0.9 * Math.pow(rnd(), 3));
  }
  for (let c = 0; c < Math.round(o.big * (n / rate)); c++) {
    const len = int(rnd, 200, 900);
    addEvent(crackles, int(rnd, 0, n - 1), burst(rnd, len, len / 6), 0.5 + 0.8 * rnd());
  }
  const hiss = shape(norm(svf(white(e), 'hp', 4000, 0.7, rate)), (i) => 0.5 + 0.5 * (0.5 + 0.5 * m2(i)));
  return finish(
    mix([
      [rumble, o.rumble],
      [roar, o.roar],
      [norm(crackles), o.crackle],
      [hiss, o.hiss],
    ]),
  );
}

/** Gusts: a smooth, periodic, never-quite-regular strength between 0 and 1. */
function gusts(n: number, rnd: Rnd): Float32Array {
  const g = new Float32Array(n);
  const a = lfo(n, 3, rnd() * TAU);
  const b = lfo(n, 7, rnd() * TAU);
  const c = lfo(n, 2, rnd() * TAU);
  for (let i = 0; i < n; i++)
    g[i] = Math.min(
      1,
      Math.pow(0.5 + 0.5 * a(i), 1.5) * (0.72 + 0.28 * b(i)) * 0.8 + 0.2 * (0.5 + 0.5 * c(i)),
    );
  return g;
}

function wind(
  e: Env,
  o: { base: number; span: number; howl: number; howlHz: number; hiss: number; rumble: number },
): Float32Array {
  const { n, rate, rnd } = e;
  const g = gusts(n, rnd);
  const body = shape(
    norm(svf(white(e), 'lp', (i) => o.base + o.span * g[i]!, 0.9, rate)),
    (i) => 0.25 + 0.9 * g[i]!,
  );
  const sweep = lfo(n, 4, rnd() * TAU);
  const howl = shape(
    norm(svf(white(e), 'bp', (i) => o.howlHz + 0.4 * o.howlHz * sweep(i), 9, rate)),
    (i) => g[i]! * g[i]!,
  );
  const hiss = shape(norm(svf(white(e), 'hp', 3500, 0.7, rate)), (i) => g[i]!);
  const rumble = shape(norm(svf(white(e), 'lp', 120, 0.7, rate)), (i) => 0.3 + 0.7 * g[i]!);
  return finish(
    mix([
      [body, 1],
      [howl, o.howl],
      [hiss, o.hiss],
      [rumble, o.rumble],
    ]),
  );
}

function swell(n: number, cycles: number, phase: number, sharp: number): (i: number) => number {
  return (i) => Math.pow(0.5 + 0.5 * Math.sin((TAU * cycles * i) / n + phase), sharp);
}

/** Waves: noise that opens and closes with a swell, a hiss of foam at the crest. */
function sea(
  e: Env,
  o: { k1: number; k2: number; base: number; span: number; foam: number; rumble: number },
): Float32Array {
  const { n, rate, rnd } = e;
  const s1 = swell(n, o.k1, rnd() * TAU, 2.4);
  const s2 = swell(n, o.k2, rnd() * TAU, 2.6);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.min(1.2, s1(i) + 0.55 * s2(i));
  const body = shape(
    norm(svf(white(e), 'lp', (i) => o.base + o.span * s[i]!, 0.8, rate)),
    (i) => 0.25 + 0.9 * s[i]!,
  );
  const foam = shape(norm(svf(white(e), 'hp', 2500, 0.7, rate)), (i) => Math.pow(s[i]!, 3));
  const rumble = shape(norm(svf(white(e), 'lp', 120, 0.7, rate)), (i) => 0.3 + 0.7 * s[i]!);
  return finish(
    mix([
      [body, 1],
      [foam, o.foam],
      [rumble, o.rumble],
    ]),
  );
}

function river(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const flow = norm(svf(white(e), 'bp', 1800, 0.35, rate));
  const babble = new Float32Array(n);
  for (let v = 0; v < 6; v++) {
    const f = range(rnd, 350, 3200);
    const m1 = lfo(n, int(rnd, 20, 120), rnd() * TAU);
    const m2 = lfo(n, int(rnd, 20, 120), rnd() * TAU);
    const part = shape(
      norm(svf(white(e), 'bp', f, 5, rate)),
      (i) => (0.5 + 0.5 * m1(i)) * (0.5 + 0.5 * m2(i)),
    );
    for (let i = 0; i < n; i++) babble[i] = babble[i]! + part[i]!;
  }
  const rumble = norm(svf(white(e), 'lp', 150, 0.7, rate));
  return finish(
    mix([
      [flow, 1],
      [norm(babble), 0.6],
      [rumble, 0.3],
    ]),
  );
}

function summerStorm(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const rain = rainBed(e, { hp: 500, lp: 9000, dropsPerSecond: 40, dropLevel: 0.4 });
  const wind = norm(svf(white(e), 'lp', 300, 0.7, rate));
  const thunder = new Float32Array(n);
  for (let t = 0; t < 3; t++) {
    const len = Math.round(range(rnd, 6, 9) * rate);
    const rumbleSrc = new Float32Array(len);
    let brown = 0;
    for (let j = 0; j < len; j++) {
      brown = 0.985 * brown + (rnd() * 2 - 1) * 0.1;
      rumbleSrc[j] = brown;
    }
    const low = svf(rumbleSrc, 'lp', range(rnd, 90, 150), 0.8, rate);
    const attack = range(rnd, 0.2, 0.5) * rate;
    const tau = range(rnd, 2.2, 3) * rate;
    const wob = range(rnd, 0.4, 1.1);
    for (let j = 0; j < len; j++) {
      const env =
        Math.min(1, j / attack) * Math.exp(-j / tau) * (0.7 + 0.3 * Math.sin((TAU * wob * j) / rate));
      low[j] = low[j]! * env;
    }
    norm(low);
    addEvent(thunder, int(rnd, 0, n - 1), low, 0.8 + 0.6 * rnd());
    if (t === 0) addEvent(thunder, int(rnd, 0, n - 1), burst(rnd, Math.round(0.25 * rate), 0.06 * rate), 1.5);
  }
  return finish(
    mix([
      [rain, 1],
      [wind, 0.25],
      [norm(thunder), 0.75],
    ]),
  );
}

/** A few bird phrases (several notes each) spread over the loop. */
function birdPhrases(e: Env, phrases: number, gain: number): Float32Array {
  const { n, rate, rnd } = e;
  const out = new Float32Array(n);
  for (let p = 0; p < phrases; p++) {
    const base = range(rnd, 2200, 5200);
    const count = int(rnd, 2, 7);
    const noteSecs = range(rnd, 0.05, 0.14);
    const gap = range(rnd, 0.04, 0.12);
    const sweep = range(rnd, -0.35, 0.3) * base;
    const trill = rnd() < 0.3 ? range(rnd, 25, 55) : 0;
    let at = int(rnd, 0, n - 1);
    const level = gain * range(rnd, 0.25, 1);
    for (let c = 0; c < count; c++) {
      const f0 = base * (1 + 0.12 * Math.sin(c * 1.7)) + (rnd() - 0.5) * 300;
      addEvent(out, at, note(rate, f0, f0 + sweep, noteSecs, 0.22, trill), level);
      at += Math.round((noteSecs + gap) * rate);
    }
  }
  return out;
}

function birds(e: Env): Float32Array {
  const { rate } = e;
  const rustle = norm(svf(white(e), 'bp', 3200, 0.5, rate));
  const song = birdPhrases(e, 11, 1);
  return finish(
    mix([
      [rustle, 0.12],
      [norm(song), 1],
    ]),
  );
}

function forest(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const g = gusts(n, rnd);
  const leaves = shape(norm(svf(white(e), 'bp', 900, 0.4, rate)), (i) => 0.3 + 0.7 * g[i]! * 0.7);
  const rustle = shape(norm(svf(white(e), 'hp', 3000, 0.7, rate)), (i) => 0.15 + 0.5 * g[i]!);
  const far = svf(birdPhrases(e, 5, 1), 'lp', 4200, 0.7, rate);
  const drone = norm(svf(white(e), 'lp', 120, 0.7, rate));
  return finish(
    mix([
      [leaves, 1],
      [rustle, 0.15],
      [norm(far), 0.45],
      [drone, 0.3],
    ]),
  );
}

const VOWELS: [number, number][] = [
  [730, 1090],
  [530, 1840],
  [270, 2290],
  [570, 840],
  [300, 870],
  [660, 1720],
];

/** A crowd murmur: several voices made of a pulse train through two moving formants, in syllables and phrases. */
function people(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const crowd = new Float32Array(n);
  const voices = 5;
  for (let v = 0; v < voices; v++) {
    const f1 = new Float32Array(n);
    const f2 = new Float32Array(n);
    const amp = new Float32Array(n);
    let i = 0;
    while (i < n) {
      if (rnd() < 0.18) i += Math.round(range(rnd, 0.25, 0.9) * rate); // a pause between phrases
      const len = Math.round(range(rnd, 0.09, 0.23) * rate);
      const [a, b] = VOWELS[int(rnd, 0, VOWELS.length - 1)]!;
      const level = range(rnd, 0.4, 1);
      for (let j = 0; j < len && i + j < n; j++) {
        const t = j / len;
        f1[i + j] = a * (1 + 0.08 * (rnd() - 0.5));
        f2[i + j] = b * (1 + 0.08 * (rnd() - 0.5));
        amp[i + j] = level * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.7);
      }
      i += len;
    }
    for (let j = 0; j < n; j++)
      if (f1[j]! === 0) {
        f1[j] = 500;
        f2[j] = 1500;
      }
    const base = range(rnd, 95, 240);
    const drift = lfo(n, int(rnd, 3, 9), rnd() * TAU);
    const src = new Float32Array(n);
    let phase = 0;
    for (let j = 0; j < n; j++) {
      phase += (base * (1 + 0.06 * drift(j))) / rate;
      const saw = 2 * (phase - Math.floor(phase)) - 1;
      src[j] = (saw * 0.85 + (rnd() * 2 - 1) * 0.25) * amp[j]!;
    }
    const a = svf(src, 'bp', (j) => f1[j]!, 7, rate);
    const b = svf(src, 'bp', (j) => f2[j]!, 9, rate);
    const voice = norm(
      mix([
        [a, 1],
        [b, 0.6],
      ]),
    );
    const gain = range(rnd, 0.5, 1);
    for (let j = 0; j < n; j++) crowd[j] = crowd[j]! + voice[j]! * gain;
  }
  const room = norm(svf(white(e), 'bp', 500, 0.4, rate));
  const muffled = svf(norm(crowd), 'lp', 3200, 0.7, rate);
  return finish(
    mix([
      [norm(muffled), 1],
      [room, 0.18],
    ]),
  );
}

function traffic(e: Env): Float32Array {
  const { n, rate, rnd } = e;
  const m1 = lfo(n, 4, rnd() * TAU);
  const rumble = shape(norm(svf(white(e), 'lp', 140, 0.7, rate)), (i) => 1 + 0.2 * m1(i));
  const road = shape(
    norm(svf(white(e), 'bp', 700, 0.4, rate)),
    (i) => 0.7 + 0.3 * Math.sin((TAU * 9 * i) / n),
  );
  const cars = new Float32Array(n);
  for (let c = 0; c < 10; c++) {
    const len = Math.round(range(rnd, 3, 6) * rate);
    const rising = rnd() < 0.5;
    const lo = range(rnd, 350, 600);
    const hi = range(rnd, 900, 1500);
    const src = new Float32Array(len);
    for (let j = 0; j < len; j++) src[j] = rnd() * 2 - 1;
    const sweep = svf(
      src,
      'bp',
      (j) => (rising ? lo + (hi - lo) * (j / len) : hi - (hi - lo) * (j / len)),
      1.2,
      rate,
    );
    const engineHz = range(rnd, 60, 110);
    let phase = 0;
    for (let j = 0; j < len; j++) {
      const env = Math.pow(Math.sin((Math.PI * j) / len), 1.5);
      phase += (TAU * engineHz * (1 + 0.3 * (rising ? j / len : 1 - j / len))) / rate;
      sweep[j] = (sweep[j]! + 0.25 * Math.sin(phase)) * env;
    }
    norm(sweep);
    addEvent(cars, int(rnd, 0, n - 1), sweep, range(rnd, 0.4, 1));
  }
  return finish(
    mix([
      [rumble, 1],
      [road, 0.5],
      [norm(cars), 0.7],
    ]),
  );
}

/**
 * Pentatonic set of metal tubes (D major pentatonic, D5 to B5 and D6): calm, no note clashes with another.
 * Each tube is placed in the stereo field, as if the chimes hung a little to one side of the listener.
 */
const CHIME_TUBES: { hz: number; pan: number }[] = [
  { hz: 587.33, pan: -0.45 },
  { hz: 659.26, pan: 0.3 },
  { hz: 739.99, pan: -0.15 },
  { hz: 880.0, pan: 0.5 },
  { hz: 987.77, pan: -0.35 },
  { hz: 1174.66, pan: 0.15 },
];
/** Vibration modes of a tube free at both ends (Euler-Bernoulli beam): far from harmonic, which is what makes it ring "metal". */
const TUBE_MODES: { ratio: number; amp: number }[] = [
  { ratio: 1, amp: 1 },
  { ratio: 2.756, amp: 0.42 },
  { ratio: 5.404, amp: 0.18 },
  { ratio: 8.933, amp: 0.06 },
];
/** Seed of the strikes: the same for both channels, so a tube hit is heard in both ears (louder on its own side). */
const CHIME_SEED = 0x51c4e5;

/**
 * One tube ringing after a hit: `low` is the fundamental, `high` the upper modes plus the click of the clapper (a harder hit
 * brings out more of it). Every mode is two slightly detuned partials, which gives the slow shimmer of a real tube.
 */
function tubeRing(rate: number, hz: number, rnd: Rnd): { low: Float32Array; high: Float32Array } {
  const tau0 = 3.2 * Math.sqrt(880 / hz); // seconds, lower tubes ring longer
  const len = Math.round(tau0 * 5 * rate);
  const low = new Float32Array(len);
  const high = new Float32Array(len);
  for (const [m, mode] of TUBE_MODES.entries()) {
    const f = hz * mode.ratio;
    if (f > rate * 0.45) continue;
    const tau = (tau0 / Math.pow(mode.ratio, 0.9)) * rate;
    const beat = range(rnd, 0.3, 1.4);
    const p1 = rnd() * TAU;
    const p2 = rnd() * TAU;
    const out = m === 0 ? low : high;
    for (let j = 0; j < len; j++) {
      const env = Math.exp(-j / tau) * Math.min(1, j / 24); // 1 ms attack: no click from the sine itself
      const v =
        Math.sin((TAU * (f - beat / 2) * j) / rate + p1) +
        0.8 * Math.sin((TAU * (f + beat / 2) * j) / rate + p2);
      out[j] = out[j]! + mode.amp * env * v;
    }
  }
  // the clapper: a few milliseconds of bright noise
  const click = svf(burst(rnd, Math.round(0.006 * rate), 0.0012 * rate), 'hp', 2500, 0.7, rate);
  for (let j = 0; j < click.length; j++) high[j] = high[j]! + 0.35 * click[j]!;
  return { low, high };
}

/** Wind chimes on a porch: tubes struck more often when the breeze picks up, over a faint breeze. */
function windChimes(e: Env): Float32Array {
  const { n, rate, channel } = e;
  const shared = seeded(CHIME_SEED); // strikes and tubes: identical in both channels
  const g = gusts(n, shared);
  const tubes = CHIME_TUBES.map((t) => ({ ...t, ...tubeRing(rate, t.hz, shared) }));
  const chimes = new Float32Array(n);
  const step = Math.round(0.01 * rate);
  let last = -1;
  let quietUntil = 0;
  for (let i = 0; i < n; i += step) {
    // strikes per second: a few in a lull, a cluster when a gust passes
    const perSecond = 0.2 + 3.2 * g[i]! * g[i]!;
    if (i < quietUntil || shared() >= perSecond * (step / rate)) continue;
    let k = int(shared, 0, tubes.length - 1);
    if (k === last) k = (k + 1 + int(shared, 0, tubes.length - 2)) % tubes.length;
    last = k;
    quietUntil = i + Math.round(range(shared, 0.06, 0.18) * rate); // the clapper needs a moment to swing back
    const t = tubes[k]!;
    const v = 0.3 + 0.7 * shared();
    // equal-power pan: channel 0 is the left
    const angle = ((t.pan + 1) / 4) * Math.PI;
    const side = channel === 0 ? Math.cos(angle) : Math.sin(angle);
    const at = i + int(shared, 0, step - 1);
    addEvent(chimes, at, t.low, v * side);
    addEvent(chimes, at, t.high, Math.pow(v, 1.6) * side);
  }
  // a faint breeze under them, different in each ear
  const breeze = shape(
    norm(svf(white(e), 'lp', (i) => 300 + 700 * g[i]!, 0.8, rate)),
    (i) => 0.3 + 0.7 * g[i]!,
  );
  return finish(
    mix([
      [norm(chimes), 1],
      [breeze, 0.1],
    ]),
  );
}

/* ------------------------------------------------------------------- public */

interface Recipe {
  make: (e: Env) => Float32Array;
  stereo: boolean;
}

const RECIPES: Record<SynthId, Recipe> = {
  'city-traffic': { make: traffic, stereo: false },
  'city-rain': { make: cityRain, stereo: true },
  'people-talking': { make: people, stereo: false },
  fireplace: {
    make: (e) => fire(e, { rumble: 1, roar: 0.35, small: 7, big: 0.5, crackle: 0.5, hiss: 0.05 }),
    stereo: false,
  },
  campfire: {
    make: (e) => fire(e, { rumble: 0.35, roar: 0.25, small: 12, big: 0.9, crackle: 0.9, hiss: 0.1 }),
    stereo: false,
  },
  fan: { make: fan, stereo: false },
  'wind-chimes': { make: windChimes, stereo: true },
  forest: { make: forest, stereo: true },
  'forest-rain': { make: forestRain, stereo: true },
  birds: { make: birds, stereo: true },
  wind: {
    make: (e) => wind(e, { base: 350, span: 900, howl: 0.25, howlHz: 480, hiss: 0.05, rumble: 0.3 }),
    stereo: true,
  },
  river: { make: river, stereo: true },
  waves: {
    make: (e) => sea(e, { k1: 3, k2: 4, base: 250, span: 2600, foam: 0.6, rumble: 0.3 }),
    stereo: true,
  },
  ocean: {
    make: (e) => sea(e, { k1: 2, k2: 3, base: 180, span: 1500, foam: 0.25, rumble: 0.5 }),
    stereo: true,
  },
  'summer-storm': { make: summerStorm, stereo: true },
  blizzard: {
    make: (e) => wind(e, { base: 700, span: 2200, howl: 0.45, howlHz: 900, hiss: 0.12, rumble: 0.3 }),
    stereo: true,
  },
};

export interface RenderedSound {
  rate: number;
  /** one channel (mono) or two (stereo), each `rate * SYNTH_SECONDS` samples long */
  channels: Float32Array[];
}

const seedOf = (id: string, channel: number) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h ^ Math.imul(channel + 1, 0x9e3779b1)) | 0;
};

/** Makes one ambient sound, ready to loop. The same id always gives the same samples. */
export function renderAmbience(id: SynthId, rate = SYNTH_RATE, seconds = SYNTH_SECONDS): RenderedSound {
  const recipe = RECIPES[id];
  const n = Math.round(rate * seconds);
  const count = recipe.stereo ? 2 : 1;
  const channels: Float32Array[] = [];
  for (let c = 0; c < count; c++)
    channels.push(recipe.make({ n, rate, rnd: seeded(seedOf(id, c)), channel: c }));
  return { rate, channels };
}
