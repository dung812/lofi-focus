/**
 * Volume helpers. UI works in integer percent (0–100); the audio graph works in linear gain.
 * A square law is a cheap perceptual curve: the lower half of a slider is usable instead of "almost loud".
 */

export const VOLUME_MIN = 0;
export const VOLUME_MAX = 100;

/** Coerces anything into an integer percent in 0–100. NaN / ±Infinity / non-numbers become 0. */
export function clampVolume(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return VOLUME_MIN;
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, Math.round(v)));
}

/** Percent → linear gain in 0–1. `gain = (v / 100)²`; 0 → 0 (silence), 100 → 1 (unity). */
export function volumeToGain(v: number): number {
  const x = clampVolume(v) / VOLUME_MAX;
  return x * x;
}
