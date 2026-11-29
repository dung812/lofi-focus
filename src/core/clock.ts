/** Formats a duration in seconds as m:ss (or h:mm:ss from one hour). Negative / NaN become 0:00. */
export function formatClock(totalSec: number): string {
  const s = Number.isFinite(totalSec) && totalSec > 0 ? Math.round(totalSec) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** dB → linear gain multiplier (0 dB = 1). Clamped to the range used for loudness trims. */
export function dbToGain(db: number | undefined, min = -12, max = 6): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 1;
  return 10 ** (Math.min(max, Math.max(min, db)) / 20);
}
