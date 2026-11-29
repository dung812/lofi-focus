import { describe, expect, it } from 'vitest';
import {
  activeDays,
  avgMinutesPerActiveDay,
  heatLevel,
  heatmap,
  hourDistribution,
  longestStreak,
  overview,
  rowsInRange,
  totalMinutes,
} from '../../src/core/statsExtra';
import { periodOf, type SessionRow } from '../../src/core/stats';
import {
  BACKUP_FORMAT,
  applyBackupPlan,
  backupFileName,
  buildBackup,
  csvField,
  emptyBackup,
  isBackupNoop,
  parseBackup,
  planBackupImport,
  reviveOverTombstones,
  sessionsToCsv,
  type BackupData,
} from '../../src/core/backup';
import { newTask } from '../../src/core/taskOps';
import type { SessionRec } from '../../src/core/sessionLogic';
import type { ItemRec, TagRec, TaskRec } from '../../src/core/transferLogic';

const DAY = 86_400_000;
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const row = (endedAt: number, min = 25, taskId: string | null = null): SessionRow => ({
  endedAt,
  durationSec: min * 60,
  taskId,
});

describe('overview numbers', () => {
  const now = new Date(2026, 10, 20, 15, 0); // Friday 20 Nov 2026
  const rows = [
    row(at(2026, 11, 20, 9), 25, 't1'), // today
    row(at(2026, 11, 19, 9), 50, 't1'),
    row(at(2026, 11, 17, 9), 25, 't2'), // this week (Tue)
    row(at(2026, 11, 12, 9), 100, 't1'), // previous week
    row(at(2026, 10, 1, 9), 25, null), // long ago
  ];
  const tags = { t1: ['g1'], t2: [] };

  it('current week: totals, bars, delta, today, streak, all-time', () => {
    const o = overview(rows, tags, 'week', 0, now);
    expect(o.cur).toEqual({ minutes: 100, count: 3 });
    expect(o.prev).toEqual({ minutes: 100, count: 1 });
    expect(o.delta).toBe(0);
    expect(o.today).toEqual({ minutes: 25, count: 1 });
    expect(o.streak).toBe(2); // 19th and 20th
    expect(o.total).toEqual({ minutes: 225, count: 5 });
    expect(o.bars).toHaveLength(7);
    expect(o.bars.find((b) => b.isToday)?.minutes).toBe(25);
    expect(o.tags.map((t) => [t.kind, t.id, t.minutes])).toEqual([
      ['tag', 'g1', 75],
      ['untagged', null, 25],
    ]);
    expect(o.tops).toEqual([
      { taskId: 't1', minutes: 75, count: 2 },
      { taskId: 't2', minutes: 25, count: 1 },
    ]);
  });

  it('previous week and a month view', () => {
    const prev = overview(rows, tags, 'week', -1, now);
    expect(prev.cur).toEqual({ minutes: 100, count: 1 });
    expect(prev.period.isCurrent).toBe(false);
    const month = overview(rows, tags, 'month', 0, now);
    expect(month.cur.minutes).toBe(200);
    expect(month.bars).toHaveLength(30);
    const oct = overview(rows, tags, 'month', -1, now);
    expect(oct.cur).toEqual({ minutes: 25, count: 1 });
    expect(oct.tags[0]!.kind).toBe('none'); // a session without a task
  });

  it('comparison across a month and a year boundary', () => {
    const jan = new Date(2027, 0, 10, 12);
    // the previous month is cut to the same number of days as the running one (1–10 Dec vs 1–10 Jan)
    const r = [row(at(2026, 12, 5), 60), row(at(2026, 12, 20), 500), row(at(2027, 1, 5), 120)];
    const o = overview(r, {}, 'month', 0, jan);
    expect(o.cur.minutes).toBe(120);
    expect(o.prev.minutes).toBe(60); // December of the previous year
    expect(o.delta).toBe(100);
    expect(periodOf('week', -1, new Date(2027, 0, 3)).start).toBe(new Date(2026, 11, 21).getTime());
  });

  it('empty history is all zeros with no delta', () => {
    const o = overview([], {}, 'week', 0, now);
    expect(o.cur).toEqual({ minutes: 0, count: 0 });
    expect(o.delta).toBeNull();
    expect(o.streak).toBe(0);
    expect(o.tags).toEqual([]);
  });

  it('rowsInRange / totalMinutes', () => {
    expect(rowsInRange(rows, at(2026, 11, 19, 0), at(2026, 11, 21, 0))).toHaveLength(2);
    expect(totalMinutes(rows)).toBe(225);
  });
});

describe('details', () => {
  const now = new Date(2026, 10, 20, 15, 0);
  const rows = [
    row(at(2026, 11, 20, 9), 30),
    row(at(2026, 11, 19, 21), 30),
    row(at(2026, 11, 18, 9), 60),
    row(at(2026, 11, 10, 9), 25), // a gap before the 18th
    row(at(2026, 11, 9, 9), 25),
    row(at(2026, 11, 8, 9), 25),
    row(at(2026, 11, 7, 9), 25),
    row(at(2026, 11, 6, 9), 25),
  ];

  it('longest streak, active days, average per active day', () => {
    expect(longestStreak(rows)).toBe(5); // 6th … 10th
    expect(activeDays(rows)).toBe(8);
    expect(avgMinutesPerActiveDay(rows)).toBe(Math.round(245 / 8));
    expect(longestStreak([])).toBe(0);
    expect(avgMinutesPerActiveDay([])).toBe(0);
  });

  it('hour distribution uses the midpoint of each session', () => {
    const h = hourDistribution([row(at(2026, 11, 20, 10, 10), 20), row(at(2026, 11, 20, 23, 0), 60)]);
    expect(h).toHaveLength(24);
    expect(h[10]).toBe(20); // ended 10:10, 20 min → midpoint 10:00
    expect(h[22]).toBe(60); // ended 23:00, 60 min → midpoint 22:30
    expect(h.reduce((a, b) => a + b, 0)).toBe(80);
  });

  it('heatmap: 12 Monday-first weeks ending with the current week, levels and future cells', () => {
    const map = heatmap(rows, now);
    expect(map).toHaveLength(12);
    for (const col of map) expect(col).toHaveLength(7);
    const flat = map.flat();
    expect(flat[0]!.key).toBe('2026-08-31'); // Monday, 11 weeks before this week's Monday (16 Nov)
    const fri = flat.find((c) => c.key === '2026-11-20')!;
    expect(fri).toMatchObject({ minutes: 30, level: 1, future: false });
    expect(flat.find((c) => c.key === '2026-11-18')).toMatchObject({ minutes: 60, level: 2 });
    expect(flat.find((c) => c.key === '2026-11-21')!.future).toBe(true); // Saturday after "today"
    expect(map[11]![0]!.key).toBe('2026-11-16');
  });

  it('heat levels', () => {
    expect([0, 1, 30, 31, 60, 61, 120, 121].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
  });
});

describe('performance', () => {
  it('stats over 10 000 sessions take well under 100 ms', () => {
    const now = new Date(2026, 10, 20, 15, 0);
    const rows: SessionRow[] = Array.from({ length: 10_000 }, (_, i) =>
      row(
        now.getTime() - (i % 400) * DAY - (i % 24) * 3_600_000,
        15 + (i % 40),
        i % 7 === 0 ? null : `t${i % 50}`,
      ),
    );
    const tags = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`t${i}`, [`g${i % 6}`]]));
    overview(rows, tags, 'month', 0, now); // warm up
    const t0 = performance.now();
    const o = overview(rows, tags, 'month', 0, now);
    heatmap(rows, now);
    hourDistribution(rows);
    longestStreak(rows);
    const ms = performance.now() - t0;
    expect(o.total.count).toBe(10_000);
    expect(ms).toBeLessThan(100);
  });
});

describe('backup file', () => {
  const task = (id: string, over: Partial<TaskRec> = {}): TaskRec => ({
    ...newTask({ title: `Việc ${id}`, tagIds: ['g1'] }, 1000, id)!,
    ...over,
  });
  const tag: TagRec = {
    id: 'g1',
    name: 'Học',
    color: '#5AA9FF',
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
  const item: ItemRec = {
    id: 'i1',
    taskId: 'a',
    title: 'Mục',
    doneOn: null,
    position: 0,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
  const sess = (id: string, over: Partial<SessionRec> = {}): SessionRec => ({
    id,
    taskId: 'a',
    startedAt: at(2026, 11, 20, 9),
    endedAt: at(2026, 11, 20, 9, 25),
    durationSec: 1500,
    updatedAt: 5,
    deletedAt: null,
    ...over,
  });
  const data: BackupData = {
    tasks: [task('a'), task('b', { deletedAt: 9, updatedAt: 9 })],
    tags: [tag],
    items: [item],
    checks: [{ key: 'a:2026-11-20', taskId: 'a', date: '2026-11-20', done: true, updatedAt: 3 }],
    sessions: [sess('s1'), sess('s2', { taskId: null, deletedAt: 7, updatedAt: 7 })],
    presets: [],
  };

  it('buildBackup counts only live records and keeps tombstones in the lists', () => {
    const f = buildBackup(data, 123, { pomodoro: { focusMin: 25 } });
    expect(f).toMatchObject({
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: 123,
      counts: { tasks: 1, tags: 1, checklist: 1, dailyChecks: 1, sessions: 1 },
    });
    expect(f.tasks).toHaveLength(2);
    expect(f.sessions).toHaveLength(2);
    expect(backupFileName(new Date(2026, 10, 20, 15, 30))).toBe('lofi-focus-20261120-1530.json');
  });

  it('export → parse gives back the same data', () => {
    const res = parseBackup(JSON.stringify(buildBackup(data, 1)));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.kind).toBe('lofi');
    expect(res.dropped).toBe(0);
    expect(res.data).toEqual(data);
  });

  it('export → wipe → import restores everything; importing twice changes nothing', () => {
    const parsed = parseBackup(JSON.stringify(buildBackup(data, 1)));
    if (!parsed.ok) throw new Error('parse');
    const plan = planBackupImport(emptyBackup(), parsed.data);
    expect(plan.summary).toMatchObject({
      added: 1,
      tagsAdded: 1,
      itemsAdded: 1,
      sessionsAdded: 1,
      checksAdded: 1,
    });
    const restored = applyBackupPlan(emptyBackup(), plan);
    const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
    expect(sortById(restored.tasks)).toEqual(sortById(data.tasks));
    expect(sortById(restored.sessions)).toEqual(sortById(data.sessions));
    expect(restored.checks).toEqual(data.checks);
    expect(restored.tags).toEqual(data.tags);
    expect(restored.items).toEqual(data.items);

    const again = planBackupImport(restored, parsed.data);
    expect(isBackupNoop(again)).toBe(true); // idempotent
    expect(applyBackupPlan(restored, again)).toEqual(restored);
  });

  it('merge rules: newer wins, ties and older keep the local copy, tombstones travel', () => {
    const local: BackupData = {
      ...emptyBackup(),
      sessions: [sess('s1', { updatedAt: 10 }), sess('s2', { updatedAt: 10 })],
    };
    const incoming: BackupData = {
      ...emptyBackup(),
      sessions: [
        sess('s1', { updatedAt: 20, deletedAt: 20 }), // newer: a deletion made elsewhere
        sess('s2', { updatedAt: 10, durationSec: 60 }), // tie → local stays
        sess('s3'), // new
      ],
    };
    const plan = planBackupImport(local, incoming);
    expect(plan.sessions.update.map((s) => s.id)).toEqual(['s1']);
    expect(plan.sessions.insert.map((s) => s.id)).toEqual(['s3']);
    const after = applyBackupPlan(local, plan);
    expect(after.sessions.find((s) => s.id === 's1')!.deletedAt).toBe(20);
    expect(after.sessions.find((s) => s.id === 's2')!.durationSec).toBe(1500);
    expect(plan.summary).toMatchObject({ sessionsAdded: 1, sessionsUpdated: 1 });
  });

  it('daily ticks merge by key; an untick (newer) wins', () => {
    const local: BackupData = {
      ...emptyBackup(),
      checks: [{ key: 'a:2026-11-20', taskId: 'a', date: '2026-11-20', done: true, updatedAt: 1 }],
    };
    const incoming: BackupData = {
      ...emptyBackup(),
      checks: [{ key: 'a:2026-11-20', taskId: 'a', date: '2026-11-20', done: false, updatedAt: 2 }],
    };
    const after = applyBackupPlan(local, planBackupImport(local, incoming));
    expect(after.checks[0]!.done).toBe(false);
  });

  it('bad input never throws and maps to error keys', () => {
    expect(parseBackup('not json')).toEqual({ ok: false, error: 'transfer.error.notJson' });
    expect(parseBackup('[1]')).toEqual({ ok: false, error: 'transfer.error.badFormat' });
    expect(parseBackup('null')).toEqual({ ok: false, error: 'transfer.error.badFormat' });
    expect(parseBackup('{"format":"other"}')).toEqual({ ok: false, error: 'backup.error.foreign' });
    expect(parseBackup(`{"format":"${BACKUP_FORMAT}"}`)).toEqual({
      ok: false,
      error: 'transfer.error.noVersion',
    });
    expect(parseBackup(`{"format":"${BACKUP_FORMAT}","version":99}`)).toEqual({
      ok: false,
      error: 'transfer.error.newer',
    });
  });

  it('malformed records are dropped and counted, the rest is kept', () => {
    const f = buildBackup(data, 1);
    const broken = {
      ...f,
      sessions: [...f.sessions, { id: 'x' }, 5, { ...f.sessions[0], id: 'y', durationSec: -3 }],
      dailyChecks: [...f.dailyChecks, { taskId: 'a', date: 'nope', done: true, updatedAt: 1 }],
    };
    const res = parseBackup(JSON.stringify(broken));
    expect(res.ok && res.dropped).toBe(4);
    expect(res.ok && res.data.sessions).toHaveLength(2);
  });

  it('a Cà Chua export is accepted as the old todo-only format', () => {
    const cachua = {
      format: 'cachua-todo',
      version: 1,
      exportedAt: 5,
      tasks: [{ ...task('c1'), tagIds: [] }],
      tags: [],
      checklist: [],
    };
    const res = parseBackup(JSON.stringify(cachua));
    expect(res.ok && res.kind).toBe('cachua');
    if (!res.ok) return;
    expect(res.data.sessions).toEqual([]);
    const plan = planBackupImport(data, res.data);
    expect(plan.summary.added).toBe(1);
    expect(plan.summary.sessionsAdded).toBe(0);
  });
});

describe('CSV', () => {
  it('quotes commas, quotes and newlines; defuses formula starts', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('line1\nline2')).toBe('"line1\nline2"');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField('-5')).toBe("'-5");
    expect(csvField(25)).toBe('25');
  });

  it('sessions → CSV: BOM, header, oldest first, deleted left out, task titles resolved', () => {
    const mk = (id: string, endedAt: number, over: Partial<SessionRec> = {}): SessionRec => ({
      id,
      taskId: 't1',
      startedAt: endedAt - 1_500_000,
      endedAt,
      durationSec: 1500,
      updatedAt: endedAt,
      deletedAt: null,
      ...over,
    });
    const csv = sessionsToCsv(
      [
        mk('b', at(2026, 11, 20, 10, 30)),
        mk('a', at(2026, 11, 19, 9, 25)),
        mk('c', at(2026, 11, 20, 11, 0), { deletedAt: 1 }),
        mk('d', at(2026, 11, 21, 8, 0), { taskId: null, durationSec: 90 }),
      ],
      (id) => (id === 't1' ? 'Việc "A", quan trọng' : ''),
    );
    expect(csv.startsWith('﻿date,start,end,minutes,task,task_id,session_id\r\n')).toBe(true);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('2026-11-19,09:00,09:25,25,"Việc ""A"", quan trọng",t1,a');
    expect(lines[2]).toContain('2026-11-20,10:05,10:30,25');
    expect(lines[3]).toBe('2026-11-21,07:35,08:00,1.5,,,d');
  });
});

describe('restore over tombstones', () => {
  const s = (over: Partial<SessionRec>): SessionRec => ({
    id: 's1',
    taskId: null,
    startedAt: 1,
    endedAt: 2,
    durationSec: 60,
    updatedAt: 5,
    deletedAt: null,
    ...over,
  });

  it('without it a local deletion beats an older backup; with it the backup wins and can sync later', () => {
    const local: BackupData = { ...emptyBackup(), sessions: [s({ deletedAt: 100, updatedAt: 100 })] };
    const backup: BackupData = { ...emptyBackup(), sessions: [s({})] };
    expect(isBackupNoop(planBackupImport(local, backup))).toBe(true);

    const revived = reviveOverTombstones(local, backup, 200);
    const plan = planBackupImport(local, revived);
    expect(plan.sessions.update).toHaveLength(1);
    const after = applyBackupPlan(local, plan);
    expect(after.sessions[0]).toMatchObject({ deletedAt: null, updatedAt: 200 });
    expect(isBackupNoop(planBackupImport(after, revived))).toBe(true); // and a second import is still a no-op
  });

  it('only live records over tombstones are touched', () => {
    const local: BackupData = {
      ...emptyBackup(),
      sessions: [s({ deletedAt: 100, updatedAt: 100 }), s({ id: 'live' })],
    };
    const backup: BackupData = {
      ...emptyBackup(),
      sessions: [
        s({ id: 'live', updatedAt: 3 }),
        s({ id: 'gone', deletedAt: 9, updatedAt: 9 }),
        s({ id: 's1', deletedAt: 8, updatedAt: 8 }),
      ],
    };
    const r = reviveOverTombstones(local, backup, 500);
    expect(r.sessions.map((x) => [x.id, x.updatedAt])).toEqual([
      ['live', 3],
      ['gone', 9],
      ['s1', 8], // a tombstone stays a tombstone
    ]);
  });
});
