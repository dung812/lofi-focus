import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildReuse, canArchive, searchArchive, tasksToAutoArchive } from '../../src/core/archiveLogic';
import {
  applyDiffInMemory,
  checklistProgress,
  diffChecklist,
  isItemDone,
  moveItem,
  toDraft,
  toggledDoneOn,
  type ChecklistItem,
} from '../../src/core/checklistLogic';
import {
  addDays,
  diffDays,
  dueState,
  formatDue,
  formatLongDate,
  isValidDateKey,
  monthGrid,
  quickDueOptions,
  shiftMonth,
  shortDate,
} from '../../src/core/dueLogic';
import {
  TAG_COLORS,
  filterByTag,
  nextTagColor,
  normalizeTagName,
  sortTags,
  tagUsage,
  tagsOf,
  validateTagName,
  type Tag,
} from '../../src/core/tagLogic';
import { buildSections, sortTasks, type Task } from '../../src/core/taskLogic';
import { viT, enT } from '../helpers/tr';
import { foldVi, matchesQuery } from '../../src/core/text';

const T = '2026-11-13'; // a Friday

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

const tag = (id: string, name: string, color: string = TAG_COLORS[0]): Tag => ({
  id,
  name,
  color,
  createdAt: 0,
  updatedAt: 0,
});

function item(id: string, over: Partial<ChecklistItem> = {}): ChecklistItem {
  return { id, taskId: 't', title: id, doneOn: null, position: 0, createdAt: 0, updatedAt: 0, ...over };
}

/* ---------- text ---------- */

test('foldVi / matchesQuery are accent-insensitive', () => {
  assert.equal(foldVi('Tiếng Việt ĐẸP'), 'tieng viet dep');
  assert.ok(matchesQuery('tieng viet', 'Luyện nói Tiếng Việt'));
  assert.ok(matchesQuery('VIỆT luyện', 'Luyện nói Tiếng Việt'));
  assert.ok(matchesQuery('', 'anything'));
  assert.ok(!matchesQuery('java', 'Học Python', 'ghi chú'));
  assert.ok(matchesQuery('ghi chu', 'Học Python', 'Ghi chú'));
});

/* ---------- tags ---------- */

test('tag names: trimmed, unique (case and accent insensitive), not empty', () => {
  const tags = [tag('a', 'Học tập')];
  assert.equal(normalizeTagName('  Công   việc '), 'Công việc');
  assert.equal(validateTagName('   ', tags), 'tag.error.empty');
  assert.equal(viT('tag.error.empty'), 'Tên tag không được để trống.');
  assert.equal(enT('tag.error.empty'), "Tag name can't be empty.");
  assert.equal(validateTagName('hoc tap', tags), 'tag.error.duplicate');
  assert.equal(validateTagName('HỌC TẬP', tags, 'a'), null, 'renaming itself is fine');
  assert.equal(validateTagName('Sức khỏe', tags), null);
  assert.equal(normalizeTagName('x'.repeat(40)).length, 24);
});

test('nextTagColor picks the least used palette color', () => {
  assert.equal(nextTagColor([]), TAG_COLORS[0]);
  assert.equal(nextTagColor([tag('a', 'a', TAG_COLORS[0])]), TAG_COLORS[1]);
  const all = TAG_COLORS.map((c, i) => tag(String(i), String(i), c));
  assert.equal(nextTagColor([...all, tag('x', 'x', TAG_COLORS[0])]), TAG_COLORS[1]);
});

test('filterByTag / tagsOf / tagUsage / sortTags', () => {
  const t1 = task({ id: 't1' });
  const t2 = task({ id: 't2' });
  const map = { t1: ['b', 'a'], t2: ['b', 'gone'] };
  const byId = { a: tag('a', 'Zeta'), b: tag('b', 'Alpha') };
  assert.deepEqual(filterByTag([t1, t2], map, null), [t1, t2]);
  assert.deepEqual(filterByTag([t1, t2], map, 'a'), [t1]);
  assert.deepEqual(
    tagsOf('t1', map, byId).map((t) => t.name),
    ['Alpha', 'Zeta'],
  );
  assert.deepEqual(
    tagsOf('t2', map, byId).map((t) => t.id),
    ['b'],
    'unknown ids are skipped',
  );
  assert.deepEqual(tagUsage(map), { b: 2, a: 1, gone: 1 });
  assert.deepEqual(
    sortTags([tag('1', 'Đọc'), tag('2', 'Ăn'), tag('3', 'Bơi')]).map((t) => t.name),
    ['Ăn', 'Bơi', 'Đọc'],
  );
});

/* ---------- checklist ---------- */

test('daily checklist items reset by day; seasonal stay done', () => {
  const it = { doneOn: '2026-11-12' };
  assert.equal(isItemDone(it, 'daily', T), false, 'ticked yesterday → open today');
  assert.equal(isItemDone({ doneOn: T }, 'daily', T), true);
  assert.equal(isItemDone(it, 'seasonal', T), true);
  assert.equal(isItemDone({ doneOn: null }, 'seasonal', T), false);
  assert.equal(toggledDoneOn(it, 'daily', T), T);
  assert.equal(toggledDoneOn({ doneOn: T }, 'daily', T), null);
  assert.equal(toggledDoneOn(it, 'seasonal', T), null);
  assert.deepEqual(checklistProgress([it, { doneOn: T }, { doneOn: null }], 'daily', T), [1, 3]);
  assert.deepEqual(checklistProgress([it, { doneOn: T }, { doneOn: null }], 'seasonal', T), [2, 3]);
});

test('moveItem', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
  const same = ['a', 'b'];
  assert.equal(moveItem(same, 0, -1), same);
  assert.equal(moveItem(same, 1, 1), same);
});

test('diffChecklist only touches what changed; applyDiffInMemory mirrors the DB', () => {
  const saved = [
    item('a', { position: 0 }),
    item('b', { position: 1 }),
    item('c', { position: 2, doneOn: T }),
  ];
  const draft = toDraft(saved);
  assert.deepEqual(diffChecklist(saved, draft), { insert: [], update: [], remove: [] });

  const next = [
    draft[0],
    { ...draft[2], doneOn: null },
    { id: 'n', title: '  new   one ', doneOn: null },
    { id: 'e', title: ' ', doneOn: null },
  ];
  const d = diffChecklist(saved, next);
  assert.deepEqual(d.insert, [{ id: 'n', title: 'new one', doneOn: null, position: 2 }]);
  assert.deepEqual(d.update, [{ id: 'c', title: 'c', doneOn: null, position: 1 }]);
  assert.deepEqual(d.remove, ['b']);

  const mem = applyDiffInMemory(saved, d, 't', 99);
  assert.deepEqual(
    mem.map((i) => [i.id, i.position, i.doneOn]),
    [
      ['a', 0, null],
      ['c', 1, null],
      ['n', 2, null],
    ],
  );
  assert.equal(mem[2].createdAt, 99);
});

/* ---------- deadlines ---------- */

test('date arithmetic across month / year ends', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(diffDays('2026-11-13', '2026-11-20'), 7);
  assert.equal(diffDays('2026-11-13', '2026-10-31'), -13);
  assert.equal(diffDays('2026-12-31', '2027-01-01'), 1);
  assert.ok(isValidDateKey('2028-02-29'));
  assert.ok(!isValidDateKey('2026-02-29'));
  assert.ok(!isValidDateKey('2026-1-5'));
});

test('dueState / formatDue', () => {
  assert.equal(dueState('2026-11-10', T), 'overdue');
  assert.equal(dueState(T, T), 'today');
  assert.equal(dueState('2026-11-15', T), 'soon');
  assert.equal(dueState('2026-11-16', T), 'later');
  assert.equal(formatDue('2026-11-12', T, viT), 'Quá hạn 1 ngày');
  assert.equal(formatDue('2026-11-10', T, viT), 'Quá hạn 3 ngày');
  assert.equal(formatDue(T, T, viT), 'Hạn hôm nay');
  assert.equal(formatDue('2026-11-14', T, viT), 'Hạn ngày mai');
  assert.equal(formatDue('2026-11-20', T, viT), 'Hạn 20/11');
  assert.equal(shortDate('2027-01-05', T), '05/01/2027');
  assert.equal(formatLongDate('2026-11-13', viT), 'Thứ Sáu, 13/11/2026');
  assert.equal(formatLongDate('2026-11-15', viT), 'Chủ nhật, 15/11/2026');
});

test('monthGrid: 6 Monday-first weeks covering the month', () => {
  const g = monthGrid(2026, 10); // November 2026 starts on a Sunday
  assert.equal(g.length, 6);
  g.forEach((w) => assert.equal(w.length, 7));
  assert.equal(g[0][0].key, '2026-10-26'); // Monday before
  assert.equal(g[0][6].key, '2026-11-01');
  assert.equal(g[0][6].inMonth, true);
  assert.equal(g[0][5].inMonth, false);
  const keys = g
    .flat()
    .filter((c) => c.inMonth)
    .map((c) => c.key);
  assert.equal(keys.length, 30);
  assert.equal(keys[29], '2026-11-30');
  // consecutive days
  const flat = g.flat();
  for (let i = 1; i < flat.length; i++) assert.equal(diffDays(flat[i - 1].key, flat[i].key), 1);
});

test('shiftMonth / quickDueOptions', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month0: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month0: 11 });
  assert.deepEqual(shiftMonth(2026, 5, -18), { year: 2024, month0: 11 });
  const fri = quickDueOptions(T).map((q) => q.key);
  assert.deepEqual(fri, [T, '2026-11-14', '2026-11-15', '2026-11-20']);
  const sun = quickDueOptions('2026-11-15').map((q) => q.key);
  assert.equal(sun[2], '2026-11-22', 'on Sunday "Cuối tuần" means next Sunday');
});

test('sort by deadline: nearest first, none last', () => {
  const a = task({ id: 'a', dueDate: '2026-11-20' });
  const b = task({ id: 'b', dueDate: null, priority: 2 });
  const c = task({ id: 'c', dueDate: '2026-11-14' });
  const d = task({ id: 'd', dueDate: null, priority: 0 });
  assert.deepEqual(
    sortTasks([a, b, c, d], 'due').map((t) => t.id),
    ['c', 'a', 'b', 'd'],
  );
});

test('"Hôm nay" shows due/overdue seasonal tasks, not future ones', () => {
  const overdue = task({ id: 'o', dueDate: '2026-11-10' });
  const today = task({ id: 't', dueDate: T, status: 'backlog' });
  const future = task({ id: 'f', dueDate: '2026-11-14' });
  const sections = buildSections('today', [overdue, today, future], {}, T, 'due');
  const ids = sections.flatMap((s) => s.data.map((t) => t.id));
  assert.deepEqual(ids, ['o', 't']);
});

/* ---------- archive ---------- */

const day = (key: string, hour = 12) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, hour).getTime();
};

test('canArchive: only finished, not-yet-archived seasonal tasks', () => {
  assert.ok(canArchive(task({ status: 'done' })));
  assert.ok(!canArchive(task({ status: 'doing' })));
  assert.ok(!canArchive(task({ kind: 'daily', status: 'done' })));
  assert.ok(!canArchive(task({ status: 'done', archivedAt: 1 })));
});

test('tasksToAutoArchive counts calendar days since completion', () => {
  const d0 = task({ id: 'd0', status: 'done', completedAt: day(T, 23) });
  const d3 = task({ id: 'd3', status: 'done', completedAt: day('2026-11-10', 1) });
  const d2 = task({ id: 'd2', status: 'done', completedAt: day('2026-11-11', 23) });
  const open = task({ id: 'x', status: 'doing', completedAt: null });
  const all = [d0, d3, d2, open];
  assert.deepEqual(tasksToAutoArchive(all, T, 0), []);
  assert.deepEqual(
    tasksToAutoArchive(all, T, 3).map((t) => t.id),
    ['d3'],
  );
  assert.deepEqual(
    tasksToAutoArchive(all, T, 2).map((t) => t.id),
    ['d3', 'd2'],
  );
  assert.deepEqual(
    tasksToAutoArchive(all, T, 1).map((t) => t.id),
    ['d3', 'd2'],
  );
});

test('buildReuse: fresh copy, unticked checklist, same tags', () => {
  const src = task({
    id: 'src',
    title: 'Báo cáo',
    status: 'done',
    dueDate: '2026-11-01',
    completedAt: 5,
    archivedAt: 6,
    estimateMin: 45,
    note: 'n',
  });
  let n = 0;
  const r = buildReuse(
    src,
    ['g1', 'g1', 'g2'],
    [item('b', { position: 1, doneOn: T }), item('a', { position: 0, doneOn: T })],
    100,
    () => `new${++n}`,
  );
  assert.equal(r.task.id, 'new1');
  assert.deepEqual(
    [
      r.task.title,
      r.task.note,
      r.task.status,
      r.task.dueDate,
      r.task.completedAt,
      r.task.archivedAt,
      r.task.estimateMin,
      r.task.createdAt,
    ],
    ['Báo cáo', 'n', 'todo', null, null, null, 45, 100],
  );
  assert.deepEqual(r.tagIds, ['g1', 'g2']);
  assert.deepEqual(
    r.items.map((i) => [i.id, i.taskId, i.title, i.doneOn, i.position]),
    [
      ['new2', 'new1', 'a', null, 0],
      ['new3', 'new1', 'b', null, 1],
    ],
  );
});

test('searchArchive: accent-insensitive, newest archived first', () => {
  const a = task({ id: 'a', title: 'Học tiếng Anh', archivedAt: 1 });
  const b = task({ id: 'b', title: 'Viết báo cáo', note: 'tiếng việt', archivedAt: 3 });
  const c = task({ id: 'c', title: 'Sửa xe', archivedAt: 2 });
  assert.deepEqual(
    searchArchive([a, b, c], '').map((t) => t.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    searchArchive([a, b, c], 'tieng').map((t) => t.id),
    ['b', 'a'],
  );
  assert.deepEqual(
    searchArchive([a, b, c], 'xe').map((t) => t.id),
    ['c'],
  );
});

/* ---------- tick ring sectors (Phase 1 animation fix) ---------- */
