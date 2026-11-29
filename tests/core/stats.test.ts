import { test } from 'vitest';
import assert from 'node:assert/strict';
import { focusCandidates, liveTask } from '../../src/core/focusLogic';
import {
  byTag,
  computeStreak,
  deltaPct,
  periodBars,
  periodOf,
  sumRange,
  topTasks,
  type SessionRow,
} from '../../src/core/stats';
import { weekdayShortKey } from '../../src/core/dates';
import { viT } from '../helpers/tr';
import type { Period } from '../../src/core/stats';
import type { Task } from '../../src/core/taskLogic';

const at = (key: string, hour = 10, min = 0) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, hour, min).getTime();
};
const row = (key: string, min: number, taskId: string | null = null, hour = 10): SessionRow => ({
  endedAt: at(key, hour),
  durationSec: min * 60,
  taskId,
});

function task(over: Partial<Task> = {}): Task {
  return {
    id: Math.random().toString(36).slice(2),
    title: 'x',
    note: '',
    kind: 'seasonal',
    priority: 1,
    weekdays: 127,
    status: 'todo',
    dueDate: null,
    estimateMin: null,
    completedAt: null,
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

const lbl = (p: Period) => viT(p.labelKey, p.labelParams);

const NOW = new Date(2026, 10, 13, 15, 0); // Friday 13/11/2026

/* ---------- periods ---------- */

test('current week: Monday start, same-length comparison window', () => {
  const p = periodOf('week', 0, NOW);
  assert.equal(p.start, at('2026-11-09', 0));
  assert.equal(p.end, at('2026-11-16', 0));
  assert.deepEqual(
    p.days.map((d) => viT(weekdayShortKey(d.weekday))),
    ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  );
  assert.equal(p.isCurrent, true);
  assert.equal(p.elapsedDays, 5); // Mon..Fri
  assert.equal(p.prevStart, at('2026-11-02', 0));
  assert.equal(p.prevEnd, at('2026-11-07', 0)); // Mon..Fri of last week
  assert.equal(lbl(p), 'Tuần này');
  assert.equal(p.range, '09/11 – 15/11');
});

test('past week: full comparison and labels', () => {
  const p = periodOf('week', -1, NOW);
  assert.equal(lbl(p), 'Tuần trước');
  assert.equal(p.isCurrent, false);
  assert.equal(p.elapsedDays, 7);
  assert.equal(p.prevEnd, p.start);
  assert.equal(lbl(periodOf('week', -3, NOW)), 'Tuần 19/10');
});

test('months: lengths, labels, comparison cut to the same day count', () => {
  const p = periodOf('month', 0, NOW);
  assert.equal(p.days.length, 30);
  assert.equal(p.days[0].label, '1');
  assert.equal(p.elapsedDays, 13);
  assert.equal(p.prevStart, at('2026-10-01', 0));
  assert.equal(p.prevEnd, at('2026-10-14', 0));
  assert.equal(lbl(p), 'Tháng này');
  assert.equal(lbl(periodOf('month', -1, NOW)), 'Tháng trước');
  const feb = periodOf('month', -9, NOW);
  assert.equal(lbl(feb), 'Tháng 2/2026');
  assert.equal(feb.days.length, 28);
  // 31 March "to date" compared with February: window clamped to February
  const mar31 = periodOf('month', 0, new Date(2027, 2, 31, 9));
  assert.equal(mar31.prevEnd, mar31.start);
  const jan = periodOf('month', 2, NOW);
  assert.equal(lbl(jan), 'Tháng 1/2027');
});

test('bars, sums, delta', () => {
  const p = periodOf('week', 0, NOW);
  const rows = [
    row('2026-11-09', 25),
    row('2026-11-09', 25, 'a'),
    row('2026-11-13', 50),
    row('2026-11-16', 25),
    row('2026-11-05', 30),
  ];
  const bars = periodBars(rows, p, '2026-11-13');
  assert.deepEqual(
    bars.map((b) => b.minutes),
    [50, 0, 0, 0, 50, 0, 0],
  );
  assert.equal(bars[4].isToday, true);
  assert.equal(bars[0].count, 2);
  assert.deepEqual(sumRange(rows, p.start, p.end), { minutes: 100, count: 3 });
  assert.deepEqual(sumRange(rows, p.prevStart, p.prevEnd), { minutes: 30, count: 1 });
  assert.equal(deltaPct(100, 30), 233);
  assert.equal(deltaPct(10, 0), null);
  assert.equal(deltaPct(15, 30), -50);
});

test('streak counts back from today, or from yesterday if today is empty', () => {
  const rows = [row('2026-11-13', 25), row('2026-11-12', 25), row('2026-11-11', 25), row('2026-11-09', 25)];
  assert.equal(computeStreak(rows, NOW), 3);
  assert.equal(computeStreak(rows.slice(1), NOW), 2);
  assert.equal(computeStreak([row('2026-11-10', 25)], NOW), 0);
  assert.equal(computeStreak([], NOW), 0);
});

test('byTag: multi-tag counts for each tag; untagged and no-task buckets', () => {
  const rows = [
    row('2026-11-13', 25, 'a'),
    row('2026-11-13', 25, 'b'),
    row('2026-11-13', 50, 'c'),
    row('2026-11-13', 10, null),
  ];
  const tags = { a: ['t1', 't2'], b: ['t2'] };
  assert.deepEqual(byTag(rows, tags), [
    { id: 't2', kind: 'tag', minutes: 50, count: 2 }, // tie on minutes → more sessions first
    { id: null, kind: 'untagged', minutes: 50, count: 1 },
    { id: 't1', kind: 'tag', minutes: 25, count: 1 },
    { id: null, kind: 'none', minutes: 10, count: 1 },
  ]);
});

test('topTasks ranks by time, ignores sessions without a task', () => {
  const rows = [
    row('2026-11-13', 25, 'a'),
    row('2026-11-13', 25, 'a'),
    row('2026-11-13', 60, 'b'),
    row('2026-11-13', 90, null),
    row('2026-11-13', 5, 'c'),
  ];
  assert.deepEqual(topTasks(rows, 2), [
    { taskId: 'b', minutes: 60, count: 1 },
    { taskId: 'a', minutes: 50, count: 2 },
  ]);
});

/* ---------- notifications ---------- */

test('focusCandidates: open tasks only, today first, search', () => {
  const T = '2026-11-13';
  const daily = task({ id: 'd', kind: 'daily', title: 'Đọc sách', priority: 0 });
  const dailyDone = task({ id: 'dd', kind: 'daily', title: 'Uống nước' });
  const doing = task({ id: 'g', status: 'doing', title: 'Học Java', priority: 2 });
  const todo = task({ id: 't', status: 'todo', title: 'Viết báo cáo', priority: 2 });
  const backlog = task({ id: 'b', status: 'backlog', title: 'Ý tưởng', priority: 0 });
  const done = task({ id: 'x', status: 'done', title: 'Đã xong', completedAt: at(T) });
  const all = [daily, dailyDone, doing, todo, backlog, done];
  const sections = focusCandidates(all, { dd: true }, T);
  assert.deepEqual(
    sections.map((s) => [s.key, s.data.map((t) => t.id)]),
    [
      ['today', ['d', 'g']],
      ['other', ['t', 'b']],
    ],
  );
  const found = focusCandidates(all, { dd: true }, T, 'bao cao');
  assert.deepEqual(
    found.map((s) => [s.key, s.data.map((t) => t.id)]),
    [['other', ['t']]],
  );
  assert.equal(liveTask(all, 'g'), doing);
  assert.equal(liveTask(all, 'missing'), null);
  assert.equal(liveTask(all, null), null);
});

/* ---------- sessions repo (sql.js) ---------- */
