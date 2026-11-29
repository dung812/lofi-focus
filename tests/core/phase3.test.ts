import { describe, expect, it } from 'vitest';
import { DEFAULT_POMODORO, normalizePomodoro, toTimerConfig } from '../../src/core/pomodoroSettings';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/settingsStorage';
import {
  LATE_MS,
  completePhase,
  pausePhase,
  recover,
  resetPhase,
  selectPhase,
  skipPhase,
  startPhase,
  tick,
} from '../../src/core/timerMachine';
import { idleState, remainingAt, type TimerState } from '../../src/core/timerLogic';
import {
  buildSessionRec,
  groupByDay,
  liveSessions,
  toRows,
  totalsByTask,
  type SessionRec,
} from '../../src/core/sessionLogic';
import {
  checksOn,
  deleteTag,
  newTag,
  newTask,
  patchTask,
  restoreTask,
  softDeleteTask,
  toItemRecs,
  toggleCheck,
  type CheckRec,
} from '../../src/core/taskOps';
import { activeTasks, archiveList, reuseTask, todoSections } from '../../src/core/todoView';
import { dateKey } from '../../src/core/dates';
import type { ItemRec, TaskRec } from '../../src/core/transferLogic';

const MIN = 60_000;
const cfg = toTimerConfig(DEFAULT_POMODORO);
const T0 = new Date(2026, 10, 20, 9, 0, 0).getTime();

describe('pomodoro settings', () => {
  it('defaults match the plan: 25 / 5 / 15, long break every 4', () => {
    expect(cfg).toEqual({ focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4 });
    expect(DEFAULT_POMODORO.autoStart).toBe(false);
    expect(DEFAULT_POMODORO.notify).toBe(false); // needs a permission prompt, so never on by default
  });

  it('clamps to the ranges (focus 1–180, short 1–60, long 1–90, every 2–10)', () => {
    const p = normalizePomodoro({ focusMin: 999, shortMin: 0, longMin: -4, longEvery: 50 });
    expect(p).toMatchObject({ focusMin: 180, shortMin: 1, longMin: 1, longEvery: 10 });
    expect(normalizePomodoro({ focusMin: 25.6 }).focusMin).toBe(26);
    expect(normalizePomodoro({ longEvery: 1 }).longEvery).toBe(2);
  });

  it('bad fields fall back one by one; garbage gives defaults', () => {
    expect(normalizePomodoro({ focusMin: 'x', chime: 'yes', autoArchiveDays: 5, shortMin: 10 })).toEqual({
      ...DEFAULT_POMODORO,
      shortMin: 10,
    });
    for (const raw of [null, undefined, 3, 'a', []]) expect(normalizePomodoro(raw)).toEqual(DEFAULT_POMODORO);
    expect(normalizePomodoro({ autoArchiveDays: 7 }).autoArchiveDays).toBe(7);
  });
});

describe('settings storage (v1 → v3 migration)', () => {
  it('nothing stored → defaults', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('a v1 file (no keepAwake, no pomodoro) keeps what it had and gains defaults', () => {
    const s = parseSettings({ v: 1, timeOfDay: 'day', batterySaver: true });
    expect(s).toMatchObject({
      v: 3,
      timeOfDay: 'day',
      batterySaver: true,
      keepAwake: false,
      autoImmersive: true,
      pomodoro: DEFAULT_POMODORO,
    });
  });

  it('a v2 file keeps keepAwake', () => {
    expect(parseSettings({ v: 2, timeOfDay: 'night', batterySaver: false, keepAwake: true }).keepAwake).toBe(
      true,
    );
  });

  it('a v3 file round-trips and bad values are repaired', () => {
    const s = parseSettings({
      v: 3,
      timeOfDay: 'weird',
      autoImmersive: false,
      pomodoro: { focusMin: 50, longEvery: 'many' },
    });
    expect(s.timeOfDay).toBe('night');
    expect(s.autoImmersive).toBe(false);
    expect(s.pomodoro.focusMin).toBe(50);
    expect(s.pomodoro.longEvery).toBe(4);
  });
});

describe('timer machine', () => {
  const running = (phase: 'focus' | 'short' | 'long', cycle = 0, start = T0): TimerState =>
    startPhase(idleState(phase, cycle, cfg), start);

  it('start sets endAt from the clock; pause freezes the remaining time; resume continues from it', () => {
    let s = running('focus');
    expect(s.endAt).toBe(T0 + 25 * MIN);
    s = pausePhase(s, T0 + 10 * MIN);
    expect(s.status).toBe('paused');
    expect(s.remainingMs).toBe(15 * MIN);
    s = startPhase(s, T0 + 30 * MIN);
    expect(s.endAt).toBe(T0 + 45 * MIN);
    expect(s.startedAt).toBe(T0); // the phase keeps its original start
    expect(remainingAt(s, T0 + 40 * MIN)).toBe(5 * MIN);
  });

  it('nothing happens before the phase is due', () => {
    const s = running('focus');
    const t = tick(s, T0 + 25 * MIN - 1, cfg, false);
    expect(t.state).toBe(s);
    expect(t.session).toBeNull();
    expect(t.completed).toBeNull();
  });

  it('a completed focus phase records exactly one session and moves to a short break (idle)', () => {
    const t = tick(running('focus'), T0 + 25 * MIN, cfg, false);
    expect(t.completed).toBe('focus');
    expect(t.session).toEqual({ startedAt: T0, endedAt: T0 + 25 * MIN, durationSec: 1500 });
    expect(t.state).toMatchObject({
      phase: 'short',
      status: 'idle',
      cycle: 1,
      remainingMs: 5 * MIN,
      endAt: null,
    });
    expect(t.lateMs).toBe(0);
  });

  it('breaks never record a session; a finished break goes back to focus', () => {
    const t = tick(running('short', 1), T0 + 5 * MIN, cfg, false);
    expect(t.session).toBeNull();
    expect(t.completed).toBe('short');
    expect(t.state).toMatchObject({ phase: 'focus', status: 'idle', cycle: 1 });
  });

  it('the long break comes after longEvery focus sessions and resets the cycle', () => {
    let s = idleState('focus', 0, cfg);
    const seen: string[] = [];
    let now = T0;
    for (let i = 0; i < 4; i++) {
      s = startPhase(s, now);
      now += s.durationMs;
      s = tick(s, now, cfg, false).state;
      seen.push(s.phase);
      if (s.phase !== 'long') {
        s = startPhase(s, now);
        now += s.durationMs;
        s = tick(s, now, cfg, false).state;
        seen.push(s.phase);
      }
    }
    expect(seen).toEqual(['short', 'focus', 'short', 'focus', 'short', 'focus', 'long']);
    expect(s.cycle).toBe(4);
    s = startPhase(s, now);
    const after = tick(s, now + 15 * MIN, cfg, false);
    expect(after.state).toMatchObject({ phase: 'focus', cycle: 0 });
  });

  it('a custom longEvery of 2 is honoured', () => {
    const c = { ...cfg, longEvery: 2 };
    const s = startPhase(idleState('focus', 1, c), T0);
    expect(tick(s, T0 + 25 * MIN, c, false).state.phase).toBe('long');
  });

  it('auto-start starts the next phase at once when on time', () => {
    const t = tick(running('focus'), T0 + 25 * MIN + 400, cfg, true);
    expect(t.state).toMatchObject({
      phase: 'short',
      status: 'running',
      endAt: T0 + 25 * MIN + 400 + 5 * MIN,
    });
  });

  it('auto-start does not fire after a long absence (the user was not there)', () => {
    const t = tick(running('focus'), T0 + 25 * MIN + LATE_MS + 1, cfg, true);
    expect(t.state.status).toBe('idle');
    expect(t.lateMs).toBe(LATE_MS + 1);
  });

  it('the session ends at the planned endAt even when noticed late', () => {
    const t = tick(running('focus'), T0 + 40 * MIN, cfg, false);
    expect(t.session?.endedAt).toBe(T0 + 25 * MIN);
    expect(t.lateMs).toBe(15 * MIN);
  });

  it('a paused-and-resumed focus phase still records its full focus time', () => {
    let s = running('focus');
    s = pausePhase(s, T0 + 10 * MIN);
    s = startPhase(s, T0 + 20 * MIN);
    const t = tick(s, T0 + 35 * MIN, cfg, false);
    expect(t.session).toEqual({ startedAt: T0, endedAt: T0 + 35 * MIN, durationSec: 1500 });
  });

  it('skip and reset never record a session; skipping focus does not count towards the long break', () => {
    const s = running('focus', 2);
    const skipped = skipPhase(s, cfg);
    expect(skipped).toMatchObject({ phase: 'short', status: 'idle', cycle: 2 });
    const reset = resetPhase(pausePhase(s, T0 + 5 * MIN), cfg);
    expect(reset).toMatchObject({
      phase: 'focus',
      status: 'idle',
      cycle: 2,
      remainingMs: 25 * MIN,
      endAt: null,
    });
    expect(skipPhase(running('short', 2), cfg).phase).toBe('focus');
    expect(skipPhase(running('long', 4), cfg)).toMatchObject({ phase: 'focus', cycle: 0 });
  });

  it('phase tabs only switch while idle', () => {
    const idle = idleState('focus', 1, cfg);
    expect(selectPhase(idle, 'long', cfg)).toMatchObject({ phase: 'long', cycle: 1, remainingMs: 15 * MIN });
    const run = running('focus');
    expect(selectPhase(run, 'long', cfg)).toBe(run);
  });

  it('recover: a phase that ended while the app was closed completes silently and records its session', () => {
    const r = recover(running('focus'), T0 + 70 * MIN, cfg);
    expect(r.completed).toBe('focus');
    expect(r.session).toMatchObject({ endedAt: T0 + 25 * MIN, durationSec: 1500 });
    expect(r.lateMs).toBe(45 * MIN);
    expect(r.state).toMatchObject({ phase: 'short', status: 'idle' });
  });

  it('recover leaves a still-running, paused or idle phase alone', () => {
    const s = running('focus');
    expect(recover(s, T0 + MIN, cfg).state).toBe(s);
    const p = pausePhase(s, T0 + MIN);
    expect(recover(p, T0 + 999 * MIN, cfg).completed).toBeNull();
    const i = idleState('long', 3, cfg);
    expect(recover(i, T0, cfg).state).toBe(i);
  });

  it('drift check: remaining time comes from the clock, so a 25 min phase is exact after any number of ticks', () => {
    const s = running('focus');
    let seen = 0;
    for (let now = T0; now <= T0 + 25 * MIN; now += 250) {
      seen = remainingAt(s, now);
    }
    expect(seen).toBe(0);
    expect(remainingAt(s, T0 + 25 * MIN - 1500)).toBe(1500);
  });

  it('completePhase directly: focus with no startedAt still gets a sane start', () => {
    const s: TimerState = { ...running('focus'), startedAt: null };
    const t = completePhase(s, T0 + 25 * MIN, cfg, null);
    expect(t.session!.startedAt).toBe(T0);
  });
});

describe('sessions', () => {
  const draft = { startedAt: T0, endedAt: T0 + 25 * MIN, durationSec: 1500 };

  it('buildSessionRec stamps id, task and updatedAt', () => {
    expect(buildSessionRec(draft, 't1', T0 + 26 * MIN, 'sid')).toEqual({
      id: 'sid',
      taskId: 't1',
      ...draft,
      updatedAt: T0 + 26 * MIN,
      deletedAt: null,
    });
    expect(buildSessionRec(draft, null, 1, 'x').taskId).toBeNull();
  });

  const rec = (
    id: string,
    taskId: string | null,
    endedAt: number,
    sec = 1500,
    deletedAt: number | null = null,
  ): SessionRec => ({
    id,
    taskId,
    startedAt: endedAt - sec * 1000,
    endedAt,
    durationSec: sec,
    updatedAt: endedAt,
    deletedAt,
  });

  it('totals per task: today and overall, deleted sessions and free sessions ignored', () => {
    const today = dateKey(new Date(T0));
    const all = [
      rec('a', 't1', T0),
      rec('b', 't1', T0 - 2 * 86_400_000),
      rec('c', 't2', T0, 600),
      rec('d', null, T0),
      rec('e', 't1', T0, 1500, T0 + 5),
    ];
    const totals = totalsByTask(all, today);
    expect(totals.t1).toEqual({ todayCount: 1, todaySec: 1500, totalCount: 2, totalSec: 3000 });
    expect(totals.t2).toEqual({ todayCount: 1, todaySec: 600, totalCount: 1, totalSec: 600 });
    expect(Object.keys(totals).sort()).toEqual(['t1', 't2']);
    expect(liveSessions(all)).toHaveLength(4);
    expect(toRows(liveSessions(all))[0]).toEqual({ endedAt: T0, durationSec: 1500, taskId: 't1' });
  });

  it('groupByDay: newest day first, newest session first', () => {
    const d1 = T0;
    const d0 = T0 - 86_400_000;
    const groups = groupByDay([rec('1', null, d0), rec('2', null, d1 + 1000), rec('3', null, d1)]);
    expect(groups.map((g) => g.sessions.map((s) => s.id))).toEqual([['2', '3'], ['1']]);
    expect(groups[0]!.day > groups[1]!.day).toBe(true);
  });
});

describe('task operations', () => {
  const mk = (over = {}) => newTask({ title: '  Học   tiếng Anh ', ...over }, T0, 'id1')!;

  it('newTask cleans the title, applies defaults and rejects an empty title', () => {
    const t = mk();
    expect(t).toMatchObject({
      id: 'id1',
      title: 'Học tiếng Anh',
      kind: 'seasonal',
      status: 'todo',
      priority: 1,
      weekdays: 0,
      dueDate: null,
      completedAt: null,
      archivedAt: null,
      deletedAt: null,
      createdAt: T0,
      updatedAt: T0,
      tagIds: [],
    });
    expect(newTask({ title: '   ' }, T0, 'x')).toBeNull();
    expect(newTask({ title: 'x'.repeat(500) }, T0, 'x')!.title).toHaveLength(200);
  });

  it('daily tasks get a weekday mask and no due date; seasonal ones the opposite', () => {
    const d = mk({ kind: 'daily', dueDate: '2026-11-30' });
    expect(d.weekdays).toBe(127);
    expect(d.dueDate).toBeNull();
    const s = mk({ kind: 'seasonal', weekdays: 5, dueDate: '2026-11-30' });
    expect(s.weekdays).toBe(0);
    expect(s.dueDate).toBe('2026-11-30');
  });

  it('patchTask stamps updatedAt, sets / clears completedAt on status changes and keeps the rest', () => {
    const t = mk();
    const done = patchTask(t, { status: 'done' }, T0 + 5);
    expect(done).toMatchObject({ status: 'done', completedAt: T0 + 5, updatedAt: T0 + 5, title: t.title });
    const again = patchTask(done, { priority: 2 }, T0 + 9);
    expect(again.completedAt).toBe(T0 + 5); // unchanged status keeps the original completion time
    const reopened = patchTask(done, { status: 'doing' }, T0 + 10);
    expect(reopened.completedAt).toBeNull();
    expect(patchTask(t, { title: '   ' }, T0 + 1).title).toBe(t.title);
    expect(patchTask(t, { priority: 9 }, T0 + 1).priority).toBe(2);
    expect(patchTask(t, { kind: 'daily' }, T0 + 1)).toMatchObject({
      kind: 'daily',
      weekdays: 127,
      dueDate: null,
    });
  });

  it('delete is a tombstone that can be undone', () => {
    const t = mk();
    const del = softDeleteTask(t, T0 + 1);
    expect(del).toMatchObject({ deletedAt: T0 + 1, updatedAt: T0 + 1 });
    expect(restoreTask(del, T0 + 2)).toMatchObject({ deletedAt: null, updatedAt: T0 + 2 });
  });

  it('daily ticks: toggle on and off, and only today counts', () => {
    const today = '2026-11-20';
    let r: CheckRec = toggleCheck(undefined, 't1', today, 1);
    expect(r).toEqual({ key: 't1:2026-11-20', taskId: 't1', date: today, done: true, updatedAt: 1 });
    const other = toggleCheck(undefined, 't2', '2026-11-19', 1);
    expect(checksOn([r, other], today)).toEqual({ t1: true });
    r = toggleCheck(r, 't1', today, 2);
    expect(r.done).toBe(false);
    expect(checksOn([r], today)).toEqual({});
    expect(toggleCheck(r, 't1', today, 3).done).toBe(true);
  });

  it('tags: new tag picks a distinct colour; deleting one strips it from the tasks that carried it', () => {
    const a = newTag(' Học ', [], T0, 'g1')!;
    const b = newTag('Việc nhà', [a], T0, 'g2')!;
    expect(a.name).toBe('Học');
    expect(b.color).not.toBe(a.color);
    expect(newTag('  ', [], T0, 'x')).toBeNull();
    const t1 = mk({ tagIds: ['g1', 'g2'] });
    const t2 = { ...mk({ tagIds: ['g2'] }), id: 'id2' };
    const res = deleteTag(a, [t1, t2], T0 + 9);
    expect(res.tag.deletedAt).toBe(T0 + 9);
    expect(res.tasks).toHaveLength(1);
    expect(res.tasks[0]).toMatchObject({ id: 'id1', tagIds: ['g2'], updatedAt: T0 + 9 });
  });

  it('checklist diff → records: inserts, updates and tombstones', () => {
    const saved: ItemRec[] = [
      {
        id: 'i1',
        taskId: 'id1',
        title: 'a',
        doneOn: null,
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      {
        id: 'i2',
        taskId: 'id1',
        title: 'b',
        doneOn: null,
        position: 1,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ];
    const out = toItemRecs(
      saved,
      'id1',
      {
        insert: [{ id: 'i3', title: 'c', doneOn: null, position: 2 }],
        update: [{ id: 'i1', title: 'a2', doneOn: '2026-11-20', position: 0 }],
        remove: ['i2'],
      },
      99,
    );
    expect(out.find((i) => i.id === 'i3')).toMatchObject({ taskId: 'id1', createdAt: 99, deletedAt: null });
    expect(out.find((i) => i.id === 'i1')).toMatchObject({
      title: 'a2',
      doneOn: '2026-11-20',
      updatedAt: 99,
    });
    expect(out.find((i) => i.id === 'i2')).toMatchObject({ deletedAt: 99 });
  });
});

describe('todo view', () => {
  const today = '2026-11-20'; // a Friday → weekday index 4
  const base = (over: Partial<TaskRec> & { id: string; title: string }): TaskRec => ({
    ...newTask({ title: over.title }, T0, over.id)!,
    ...over,
  });
  const daily = base({ id: 'd1', title: 'Tập thể dục', kind: 'daily', weekdays: 127 });
  const dailyOff = base({ id: 'd2', title: 'Chạy bộ thứ Hai', kind: 'daily', weekdays: 1 });
  const doing = base({ id: 's1', title: 'Viết báo cáo', status: 'doing', tagIds: ['work'] });
  const backlog = base({ id: 's2', title: 'Đọc sách', status: 'backlog' });
  const dueToday = base({ id: 's3', title: 'Nộp hồ sơ', dueDate: today, tagIds: ['work'] });
  const deleted = base({ id: 'x1', title: 'Đã xoá', deletedAt: 1 });
  const archived = base({ id: 'x2', title: 'Cũ', status: 'done', archivedAt: 5 });
  const all = [daily, dailyOff, doing, backlog, dueToday, deleted, archived];
  const q = (over = {}) => ({
    view: 'today' as const,
    query: '',
    tagId: null,
    sort: 'priority' as const,
    ...over,
  });

  it('lists never contain deleted or archived tasks', () => {
    expect(activeTasks(all).map((t) => t.id)).toEqual(['d1', 'd2', 's1', 's2', 's3']);
  });

  it('Today: daily tasks scheduled today + doing + due today', () => {
    const ids = todoSections(all, {}, today, q()).flatMap((s) => s.data.map((t) => t.id));
    expect(ids.sort()).toEqual(['d1', 's1', 's3']);
  });

  it('search ignores accents and case; tag filter narrows', () => {
    const search = todoSections(all, {}, today, q({ view: 'seasonal', query: 'DOC SACH' }));
    expect(search.flatMap((s) => s.data.map((t) => t.id))).toEqual([]); // backlog is not in the "seasonal" view
    const back = todoSections(all, {}, today, q({ view: 'backlog', query: 'doc sach' }));
    expect(back[0]!.data.map((t) => t.id)).toEqual(['s2']);
    const tagged = todoSections(all, {}, today, q({ view: 'seasonal', tagId: 'work' }));
    expect(tagged.flatMap((s) => s.data.map((t) => t.id)).sort()).toEqual(['s1', 's3']);
  });

  it('a daily task ticked today sorts below the open ones', () => {
    const open = base({ id: 'd3', title: 'Uống nước', kind: 'daily', weekdays: 127 });
    const sections = todoSections([daily, open], { d1: true }, today, q());
    expect(sections[0]!.data.map((t) => t.id)).toEqual(['d3', 'd1']);
  });

  it('archive list: search + newest archived first; reuse makes a fresh todo copy with unticked items', () => {
    const a2 = base({ id: 'x3', title: 'Dự án', status: 'done', archivedAt: 9, tagIds: ['t'] });
    expect(archiveList([...all, a2], '').map((t) => t.id)).toEqual(['x3', 'x2']);
    expect(archiveList([...all, a2], 'du an').map((t) => t.id)).toEqual(['x3']);
    const items: ItemRec[] = [
      {
        id: 'i1',
        taskId: 'x3',
        title: 'a',
        doneOn: '2026-11-01',
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ];
    let n = 0;
    const { task, items: copy } = reuseTask(a2, items, T0, () => `n${++n}`);
    expect(task).toMatchObject({
      id: 'n1',
      status: 'todo',
      archivedAt: null,
      deletedAt: null,
      tagIds: ['t'],
      title: 'Dự án',
    });
    expect(copy).toEqual([
      expect.objectContaining({ id: 'n2', taskId: 'n1', doneOn: null, deletedAt: null }),
    ]);
  });
});
