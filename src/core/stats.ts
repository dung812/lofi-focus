/** Statistics (pure, no React Native imports → unit-tested in tests/stats.test.ts). */
import { dateKey, weekdayIndex } from './dates';
import type { Translate } from './i18nPort';

export interface SessionRow {
  endedAt: number;
  durationSec: number;
  taskId: string | null;
}

/** Sessions of one task, today and all time. */
export interface TaskSessionTotals {
  todayCount: number;
  todaySec: number;
  totalCount: number;
  totalSec: number;
}

export interface DayBar {
  key: string;
  /** ngày trong tháng ('9'); ở chế độ tuần giao diện hiện tên thứ theo `weekday` */
  label: string;
  /** 0 = Thứ Hai ... 6 = Chủ nhật */
  weekday: number;
  minutes: number;
  count: number;
  isToday: boolean;
}

export type PeriodKind = 'week' | 'month';

export interface Period {
  kind: PeriodKind;
  /** 0 = current period, -1 = previous one, ... */
  offset: number;
  /** [start, end) in epoch ms, local days */
  start: number;
  end: number;
  days: { key: string; label: string; weekday: number }[];
  /** comparison window: the previous period, cut to the same number of days when this one is still running */
  prevStart: number;
  prevEnd: number;
  isCurrent: boolean;
  /** days used for "per day" averages (up to today for the current period) */
  elapsedDays: number;
  /** key i18n + tham số của nhãn: 'period.thisWeek', 'period.lastMonth', 'period.week' {date}, 'period.month' {m,y} */
  labelKey: string;
  labelParams?: Record<string, string | number>;
  /** '09/11 – 15/11' */
  range: string;
}

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const ddmm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function periodOf(kind: PeriodKind, offset: number, now: Date = new Date()): Period {
  const today = day0(now);
  let start: Date;
  let end: Date;
  let prevStart: Date;
  if (kind === 'week') {
    start = plusDays(today, -weekdayIndex(today) + offset * 7);
    end = plusDays(start, 7);
    prevStart = plusDays(start, -7);
  } else {
    start = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
  }
  const days: { key: string; label: string; weekday: number }[] = [];
  for (let d = start; d < end; d = plusDays(d, 1)) {
    days.push({ key: dateKey(d), label: String(d.getDate()), weekday: weekdayIndex(d) });
  }
  const isCurrent = today >= start && today < end;
  const elapsedDays = isCurrent
    ? Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1
    : days.length;
  const prevEnd = isCurrent
    ? new Date(Math.min(plusDays(prevStart, elapsedDays).getTime(), start.getTime()))
    : start;

  let labelKey: string;
  let labelParams: Record<string, string | number> | undefined;
  if (kind === 'week') {
    labelKey = offset === 0 ? 'period.thisWeek' : offset === -1 ? 'period.lastWeek' : 'period.week';
    if (offset < -1 || offset > 0) labelParams = { date: ddmm(start) };
  } else {
    labelKey = offset === 0 ? 'period.thisMonth' : offset === -1 ? 'period.lastMonth' : 'period.month';
    if (offset < -1 || offset > 0) labelParams = { m: start.getMonth() + 1, y: start.getFullYear() };
  }

  return {
    kind,
    offset,
    start: start.getTime(),
    end: end.getTime(),
    days,
    prevStart: prevStart.getTime(),
    prevEnd: prevEnd.getTime(),
    isCurrent,
    elapsedDays,
    labelKey,
    labelParams,
    range: `${ddmm(start)} – ${ddmm(plusDays(end, -1))}`,
  };
}

/** seconds and count per local day key */
function perDay(rows: SessionRow[]): Map<string, { sec: number; count: number }> {
  const m = new Map<string, { sec: number; count: number }>();
  for (const r of rows) {
    const k = dateKey(new Date(r.endedAt));
    const e = m.get(k) ?? { sec: 0, count: 0 };
    e.sec += r.durationSec;
    e.count += 1;
    m.set(k, e);
  }
  return m;
}

export function periodBars(rows: SessionRow[], period: Period, todayKey: string): DayBar[] {
  const m = perDay(rows);
  return period.days.map((d) => {
    const e = m.get(d.key);
    return {
      key: d.key,
      label: d.label,
      weekday: d.weekday,
      minutes: Math.round((e?.sec ?? 0) / 60),
      count: e?.count ?? 0,
      isToday: d.key === todayKey,
    };
  });
}

/** Total minutes (rounded) and sessions of rows ending in [from, to). */
export function sumRange(rows: SessionRow[], from: number, to: number): { minutes: number; count: number } {
  let sec = 0;
  let count = 0;
  for (const r of rows) {
    if (r.endedAt >= from && r.endedAt < to) {
      sec += r.durationSec;
      count += 1;
    }
  }
  return { minutes: Math.round(sec / 60), count };
}

/** % change; null when there is nothing to compare with. */
export function deltaPct(cur: number, prev: number): number | null {
  return prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
}

/** Consecutive days with at least one session, ending today (or yesterday if today has none yet). */
export function computeStreak(rows: SessionRow[], now: Date = new Date()): number {
  const m = perDay(rows);
  const has = (back: number) => (m.get(dateKey(plusDays(day0(now), -back)))?.count ?? 0) > 0;
  let streak = 0;
  let i = has(0) ? 0 : 1;
  while (has(i)) {
    streak++;
    i++;
  }
  return streak;
}

/** Sessions to load for the streak: this many days back. */
export const STREAK_WINDOW_DAYS = 400;

export interface TagSlice {
  /** tag id; null for the two special buckets */
  id: string | null;
  kind: 'tag' | 'untagged' | 'none';
  minutes: number;
  count: number;
}

/**
 * Focus time per tag. A task with several tags counts fully for each of them (so the tag rows can
 * add up to more than the total). Sessions of tasks without tags go to 'untagged', sessions
 * without a task to 'none'. Sorted by minutes, then count.
 */
export function byTag(rows: SessionRow[], taskTags: Record<string, string[]>): TagSlice[] {
  const acc = new Map<string, { id: string | null; kind: TagSlice['kind']; sec: number; count: number }>();
  const add = (key: string, id: string | null, kind: TagSlice['kind'], sec: number) => {
    const e = acc.get(key) ?? { id, kind, sec: 0, count: 0 };
    e.sec += sec;
    e.count += 1;
    acc.set(key, e);
  };
  for (const r of rows) {
    if (!r.taskId) {
      add('none', null, 'none', r.durationSec);
      continue;
    }
    const tags = [...new Set(taskTags[r.taskId] ?? [])];
    if (tags.length === 0) add('untagged', null, 'untagged', r.durationSec);
    else tags.forEach((t) => add(`t:${t}`, t, 'tag', r.durationSec));
  }
  return [...acc.values()]
    .map((e) => ({ id: e.id, kind: e.kind, minutes: Math.round(e.sec / 60), count: e.count }))
    .sort((a, b) => b.minutes - a.minutes || b.count - a.count);
}

/** Tasks with the most focus time (sessions without a task are ignored). */
export function topTasks(
  rows: SessionRow[],
  limit = 5,
): { taskId: string; minutes: number; count: number }[] {
  const acc = new Map<string, { sec: number; count: number }>();
  for (const r of rows) {
    if (!r.taskId) continue;
    const e = acc.get(r.taskId) ?? { sec: 0, count: 0 };
    e.sec += r.durationSec;
    e.count += 1;
    acc.set(r.taskId, e);
  }
  return [...acc.entries()]
    .map(([taskId, e]) => ({ taskId, minutes: Math.round(e.sec / 60), count: e.count, sec: e.sec }))
    .sort((a, b) => b.sec - a.sec || b.count - a.count)
    .slice(0, limit)
    .map(({ taskId, minutes, count }) => ({ taskId, minutes, count }));
}

/** 75 -> "1 giờ 15", 40 -> "40 phút" */
export function formatDuration(min: number, t: Translate): string {
  if (min < 60) return t('duration.min', { m: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? t('duration.hour', { h }) : t('duration.hourM', { h, m });
}
