/**
 * Automatic day / night: the scene follows the device clock. Pure (the caller passes the date).
 * Day is 06:00 up to (not including) 18:00 local time, night is the rest.
 */
export const DAY_START_HOUR = 6;
export const NIGHT_START_HOUR = 18;

export type TimeOfDay = 'day' | 'night';

export function timeOfDayAt(now: Date): TimeOfDay {
  const h = now.getHours();
  return h >= DAY_START_HOUR && h < NIGHT_START_HOUR ? 'day' : 'night';
}

/** Milliseconds from `now` until the next 06:00 or 18:00 (always > 0). */
export function msUntilSwitch(now: Date): number {
  const next = new Date(now);
  const h = now.getHours();
  if (h < DAY_START_HOUR) next.setHours(DAY_START_HOUR, 0, 0, 0);
  else if (h < NIGHT_START_HOUR) next.setHours(NIGHT_START_HOUR, 0, 0, 0);
  else {
    next.setDate(next.getDate() + 1);
    next.setHours(DAY_START_HOUR, 0, 0, 0);
  }
  return Math.max(1, next.getTime() - now.getTime());
}
