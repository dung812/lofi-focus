import type { Translate } from './i18nPort';

/** Thứ trong tuần: index 0 = Thứ Hai ... 6 = Chủ nhật. Bitmask: bit i ứng với index i. */
export const weekdayShortKey = (index: number) => `weekday.short.${index}`;
/** getDay() của JS (0 = Chủ nhật) -> key tên đầy đủ. */
export const weekdayLongKey = (jsDay: number) => `weekday.long.${jsDay}`;

export const ALL_DAYS = 127;
export const WEEKDAYS_MON_FRI = 31;

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** 'YYYY-MM-DD' theo giờ địa phương */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** getDay() (0=CN) -> index (0=T2) */
export function weekdayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export function isScheduledOn(mask: number, d: Date): boolean {
  return (mask & (1 << weekdayIndex(d))) !== 0;
}

export function toggleDay(mask: number, index: number): number {
  return mask ^ (1 << index);
}

export function describeWeekdays(mask: number, t: Translate): string {
  if (mask === ALL_DAYS) return t('weekday.everyDay');
  if (mask === WEEKDAYS_MON_FRI) return t('weekday.monFri');
  const days: string[] = [];
  for (let i = 0; i < 7; i++) if (mask & (1 << i)) days.push(t(weekdayShortKey(i)));
  return days.join(' ');
}

export function formatHeaderDate(d: Date, t: Translate): string {
  return `${t(weekdayLongKey(d.getDay()))}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ms -> 'MM:SS' (làm tròn lên theo giây để hiện 25:00 lúc bắt đầu) */
export function formatMmSs(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${pad(m)}:${pad(s)}`;
}

/** 90 -> '1 giờ 30 phút', 25 -> '25 phút' (hoặc '1 h 30 min', '25 min' ở tiếng Anh) */
export function formatMinutes(min: number, t: Translate): string {
  if (min < 60) return t('duration.min', { m: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? t('duration.hour', { h }) : t('duration.hourMin', { h, m });
}

export function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
