/**
 * Statistics on top of core/stats.ts: the overview numbers for one period, plus the "Details" extras (12-week heatmap,
 * hour-of-day distribution, longest streak, average per active day). Pure; everything derives from the session list.
 */
import { addDays, diffDays } from './dueLogic';
import { dateKey, weekdayIndex } from './dates';
import {
  byTag,
  computeStreak,
  deltaPct,
  periodBars,
  periodOf,
  sumRange,
  topTasks,
  type DayBar,
  type Period,
  type PeriodKind,
  type SessionRow,
  type TagSlice,
} from './stats';

export const rowsInRange = (rows: readonly SessionRow[], from: number, to: number): SessionRow[] =>
  rows.filter((r) => r.endedAt >= from && r.endedAt < to);

export const totalMinutes = (rows: readonly SessionRow[]): number =>
  Math.round(rows.reduce((s, r) => s + r.durationSec, 0) / 60);

export interface Overview {
  period: Period;
  bars: DayBar[];
  cur: { minutes: number; count: number };
  /** the comparison window (previous period) */
  prev: { minutes: number; count: number };
  /** % change, null when there is nothing to compare with */
  delta: number | null;
  tags: TagSlice[];
  tops: { taskId: string; minutes: number; count: number }[];
  today: { minutes: number; count: number };
  streak: number;
  total: { minutes: number; count: number };
}

/** Everything the Stats tab shows for `kind` shifted by `offset` periods (0 = current, -1 = previous, …). */
export function overview(
  rows: readonly SessionRow[],
  taskTags: Record<string, string[]>,
  kind: PeriodKind,
  offset: number,
  now: Date,
): Overview {
  const period = periodOf(kind, offset, now);
  const all = rows as SessionRow[];
  const inPeriod = rowsInRange(all, period.start, period.end);
  const todayKey = dateKey(now);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const cur = sumRange(all, period.start, period.end);
  const prev = sumRange(all, period.prevStart, period.prevEnd);
  return {
    period,
    bars: periodBars(inPeriod, period, todayKey),
    cur,
    prev,
    delta: deltaPct(cur.minutes, prev.minutes),
    tags: byTag(inPeriod, taskTags),
    tops: topTasks(inPeriod, 5),
    today: sumRange(all, startOfToday, startOfToday + 86_400_000),
    streak: computeStreak(all, now),
    total: { minutes: totalMinutes(all), count: all.length },
  };
}

/* ---------------------------------------------------------------- details */

function secondsByDay(rows: readonly SessionRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = dateKey(new Date(r.endedAt));
    m.set(k, (m.get(k) ?? 0) + r.durationSec);
  }
  return m;
}

export const activeDays = (rows: readonly SessionRow[]): number => secondsByDay(rows).size;

/** Longest run of consecutive days with at least one session, over all of the history. */
export function longestStreak(rows: readonly SessionRow[]): number {
  const keys = [...secondsByDay(rows).keys()].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of keys) {
    run = prev !== null && diffDays(prev, k) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

/** Average focus minutes on the days that have at least one session (0 when there are none). */
export function avgMinutesPerActiveDay(rows: readonly SessionRow[]): number {
  const days = activeDays(rows);
  return days === 0 ? 0 : Math.round(totalMinutes(rows) / days);
}

/** Minutes per hour of the day (index 0–23), attributing each session to the hour of its midpoint. */
export function hourDistribution(rows: readonly SessionRow[]): number[] {
  const sec = new Array<number>(24).fill(0);
  for (const r of rows) sec[new Date(r.endedAt - r.durationSec * 500).getHours()] += r.durationSec;
  return sec.map((s) => Math.round(s / 60));
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatCell {
  key: string;
  minutes: number;
  level: HeatLevel;
  /** after today */
  future: boolean;
}

/** 0 = none, then ≤ 30, ≤ 60, ≤ 120 and more than 120 minutes. */
export function heatLevel(minutes: number): HeatLevel {
  if (minutes <= 0) return 0;
  if (minutes <= 30) return 1;
  if (minutes <= 60) return 2;
  if (minutes <= 120) return 3;
  return 4;
}

/** `weeks` columns (oldest first), each Monday → Sunday; the last column is the current week. */
export function heatmap(rows: readonly SessionRow[], now: Date, weeks = 12): HeatCell[][] {
  const perDay = secondsByDay(rows);
  const today = dateKey(now);
  const monday = addDays(today, -weekdayIndex(now));
  const first = addDays(monday, -7 * (weeks - 1));
  const out: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const key = addDays(first, w * 7 + d);
      const minutes = Math.round((perDay.get(key) ?? 0) / 60);
      col.push({ key, minutes, level: heatLevel(minutes), future: key > today });
    }
    out.push(col);
  }
  return out;
}
