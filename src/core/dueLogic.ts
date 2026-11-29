/** Deadlines for seasonal tasks + month grid for the in-app date picker (pure helpers). */
import { dateKey, parseDateKey, weekdayIndex, weekdayLongKey } from './dates';
import type { Translate } from './i18nPort';

export type DueState = 'overdue' | 'today' | 'soon' | 'later';

/** 'soon' = due within this many days after today */
export const DUE_SOON_DAYS = 2;

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** key + n days (local calendar; DST-safe because it goes through Date's y/m/d fields). */
export function addDays(key: string, n: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** Whole calendar days from `a` to `b` (b - a). */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return dateKey(parseDateKey(key)) === key;
}

export function dueState(dueDate: string, today: string): DueState {
  const d = diffDays(today, dueDate);
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  if (d <= DUE_SOON_DAYS) return 'soon';
  return 'later';
}

/** 'dd/MM', plus '/yyyy' when not in the current year of `today`. */
export function shortDate(key: string, today: string): string {
  const [y, m, d] = key.split('-');
  return y === today.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
}

/** Label for a task row / form. */
export function formatDue(dueDate: string, today: string, t: Translate): string {
  const d = diffDays(today, dueDate);
  if (d < 0) return d === -1 ? t('due.overdue1') : t('due.overdueN', { n: -d });
  if (d === 0) return t('due.today');
  if (d === 1) return t('due.tomorrow');
  return t('due.on', { date: shortDate(dueDate, today) });
}

/** Long label for the date picker header, e.g. 'Thứ Sáu, 20/11/2026'. */
export function formatLongDate(key: string, t: Translate): string {
  const d = parseDateKey(key);
  return `${t(weekdayLongKey(d.getDay()))}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function monthLabel(year: number, month0: number, t: Translate): string {
  return t('month.label', { month: t(`month.name.${month0}`), y: year });
}

export interface DayCell {
  key: string;
  day: number;
  inMonth: boolean;
}

/** 6 weeks × 7 days, Monday first, covering the given month (month0 = 0..11). */
export function monthGrid(year: number, month0: number): DayCell[][] {
  const first = new Date(year, month0, 1);
  const start = new Date(year, month0, 1 - weekdayIndex(first));
  const weeks: DayCell[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: DayCell[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
      row.push({ key: dateKey(d), day: d.getDate(), inMonth: d.getMonth() === month0 });
    }
    weeks.push(row);
  }
  return weeks;
}

/** Shift (year, month0) by delta months. */
export function shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number } {
  const t = year * 12 + month0 + delta;
  return { year: Math.floor(t / 12), month0: ((t % 12) + 12) % 12 };
}

/** Quick choices in the picker: today, tomorrow, the coming Sunday ("cuối tuần"), +7 days. */
export function quickDueOptions(today: string): { labelKey: string; key: string }[] {
  const wd = weekdayIndex(parseDateKey(today)); // 0 = Mon ... 6 = Sun
  const toSunday = wd === 6 ? 7 : 6 - wd;
  return [
    { labelKey: 'due.quick.today', key: today },
    { labelKey: 'due.quick.tomorrow', key: addDays(today, 1) },
    { labelKey: 'due.quick.weekend', key: addDays(today, toSunday) },
    { labelKey: 'due.quick.nextWeek', key: addDays(today, 7) },
  ];
}
