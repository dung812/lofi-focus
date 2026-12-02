import { describe, expect, it } from 'vitest';
import { ORDER_STEP, insertIndexAt, orderKey, reorderKeys } from '../../src/core/taskOrder';
import { parseDueWord, parseQuickAdd } from '../../src/core/quickAdd';
import { dueBucket, groupTasks, uniqueTasks } from '../../src/core/taskGroups';
import { shortcutAction, stepSelection, workspaceMode, type KeyInput } from '../../src/core/workspace';
import { bulkChange, recolorTag, renameTag, revertTo, setCheck, setOrder } from '../../src/core/taskOps';
import { sortTasks } from '../../src/core/taskLogic';
import { boardColumns } from '../../src/core/boardLogic';
import { buildExport, parseExport, type TaskRec, type TagRec } from '../../src/core/transferLogic';

function rec(over: Partial<TaskRec> = {}): TaskRec {
  return {
    id: Math.random().toString(36).slice(2),
    title: 'x',
    note: '',
    kind: 'seasonal',
    priority: 1,
    weekdays: 0,
    status: 'todo',
    dueDate: null,
    estimateMin: null,
    completedAt: null,
    archivedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
    tagIds: [],
    ...over,
  };
}

const tag = (id: string, name: string, color = '#FF6B57'): TagRec => ({
  id,
  name,
  color,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
});

/** applies reorderKeys and returns the ids in manual order */
function apply(list: TaskRec[], movingId: string, beforeId: string | null, extra: TaskRec[] = []): string[] {
  const all = [...list, ...extra];
  const moving = all.find((t) => t.id === movingId)!;
  const ch = reorderKeys(list, moving, beforeId);
  const next = all.map((t) => (ch[t.id] != null ? { ...t, order: ch[t.id] } : t));
  const inList = new Set([...list.map((t) => t.id), movingId]);
  return sortTasks(
    next.filter((t) => inList.has(t.id)),
    'manual',
  ).map((t) => t.id);
}

describe('manual order', () => {
  const a = rec({ id: 'a', createdAt: 1000 });
  const b = rec({ id: 'b', createdAt: 2000 });
  const c = rec({ id: 'c', createdAt: 3000 });
  const d = rec({ id: 'd', createdAt: 4000 });

  it('sorts by order, falling back to createdAt, so new tasks go to the end', () => {
    expect(sortTasks([c, a, rec({ id: 'z', createdAt: 9000 }), b], 'manual').map((t) => t.id)).toEqual([
      'a',
      'b',
      'c',
      'z',
    ]);
    expect(orderKey({ order: 5, createdAt: 9 })).toBe(5);
    expect(orderKey({ order: null, createdAt: 9 })).toBe(9);
  });

  it('moving inside a sorted list writes only the moved task', () => {
    const list = [a, b, c, d];
    const ch = reorderKeys(list, d, 'b');
    expect(Object.keys(ch)).toEqual(['d']);
    expect(ch.d).toBe(1500);
    expect(apply(list, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(apply(list, 'a', null)).toEqual(['b', 'c', 'd', 'a']);
    expect(apply(list, 'c', 'a')).toEqual(['c', 'a', 'b', 'd']);
    expect(reorderKeys(list, c, 'a').c).toBe(1000 - ORDER_STEP);
  });

  it('a task already in place, or dropped into an empty list, writes nothing', () => {
    expect(reorderKeys([a, b, c], b, 'c')).toEqual({});
    expect(reorderKeys([a, b, c], c, null)).toEqual({});
    expect(reorderKeys([], a, null)).toEqual({});
  });

  it('a task from another column lands where it was dropped', () => {
    const x = rec({ id: 'x', createdAt: 99_000 });
    expect(apply([a, b, c], 'x', 'b', [x])).toEqual(['a', 'x', 'b', 'c']);
    expect(apply([a, b, c], 'x', 'a', [x])).toEqual(['x', 'a', 'b', 'c']);
  });

  it('renumbers the list as shown when it is not in key order (another sort mode was showing)', () => {
    const shown = [c, a, d, b]; // e.g. by priority
    const ch = reorderKeys(shown, b, 'a');
    expect(Object.keys(ch).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(apply(shown, 'b', 'a')).toEqual(['c', 'b', 'a', 'd']);
  });

  it('renumbers when there is no room left between two keys', () => {
    const p = rec({ id: 'p', order: 1 });
    const q = rec({ id: 'q', order: 1 + Number.EPSILON });
    const r = rec({ id: 'r', order: 5000 });
    expect(apply([p, q, r], 'r', 'q')).toEqual(['p', 'r', 'q']);
  });

  it('many moves to the same spot keep the order right', () => {
    let list = [a, b, c, d].map((t) => ({ ...t }));
    for (let i = 0; i < 80; i++) {
      const last = list[list.length - 1]!;
      const ch = reorderKeys(list, last, list[1]!.id);
      list = sortTasks(
        list.map((t) => (ch[t.id] != null ? { ...t, order: ch[t.id] } : t)),
        'manual',
      ) as TaskRec[];
      expect(list[1]!.id).toBe(last.id);
    }
  });

  it('setOrder stamps updatedAt; the board honours manual order in "Đã xong" too', () => {
    const t = setOrder(a, 7, 5555);
    expect(t).toMatchObject({ order: 7, updatedAt: 5555 });
    const done1 = rec({ id: 'd1', status: 'done', completedAt: 10, order: 2 });
    const done2 = rec({ id: 'd2', status: 'done', completedAt: 20, order: 1 });
    expect(boardColumns([done1, done2], 'priority')[3]!.tasks.map((x) => x.id)).toEqual(['d2', 'd1']);
    expect(boardColumns([done1, done2], 'manual')[3]!.tasks.map((x) => x.id)).toEqual(['d2', 'd1']);
    const done3 = { ...done1, order: 0 };
    expect(boardColumns([done3, done2], 'manual')[3]!.tasks.map((x) => x.id)).toEqual(['d1', 'd2']);
    expect(boardColumns([done3, done2], 'priority')[3]!.tasks.map((x) => x.id)).toEqual(['d2', 'd1']);
  });

  it('insertIndexAt finds the slot under the pointer', () => {
    expect(insertIndexAt([10, 30, 50], 5)).toBe(0);
    expect(insertIndexAt([10, 30, 50], 31)).toBe(2);
    expect(insertIndexAt([10, 30, 50], 99)).toBe(3);
    expect(insertIndexAt([], 1)).toBe(0);
  });

  it('order travels in exports and backups; a bad value is dropped, old files stay valid', () => {
    const withOrder = rec({ id: 'o1', order: 12.5 });
    const without = rec({ id: 'o2' });
    const bad = { ...rec({ id: 'o3' }), order: 'x' } as unknown as TaskRec;
    const file = JSON.stringify(buildExport({ tasks: [withOrder, without, bad], tags: [], items: [] }, 1));
    const parsed = parseExport(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.tasks.find((t) => t.id === 'o1')!.order).toBe(12.5);
    expect('order' in parsed.data.tasks.find((t) => t.id === 'o2')!).toBe(false);
    expect('order' in parsed.data.tasks.find((t) => t.id === 'o3')!).toBe(false);
  });
});

describe('quick add syntax', () => {
  const today = '2026-12-02'; // a Wednesday

  it('reads tags, priority, deadline, estimate and keeps the rest as the title', () => {
    const q = parseQuickAdd('Ôn tiếng Anh #học !cao @mai ~30', today);
    expect(q).toMatchObject({
      title: 'Ôn tiếng Anh',
      tags: ['học'],
      priority: 2,
      dueDate: '2026-12-03',
      estimateMin: 30,
      kind: null,
      status: null,
    });
    expect(q.tokens.map((t) => t.type)).toEqual(['tag', 'priority', 'due', 'estimate']);
  });

  it('ignores accents, case and separators; English words work', () => {
    expect(parseQuickAdd('A !THẤP @Hôm-Nay', today)).toMatchObject({ priority: 0, dueDate: today });
    expect(parseQuickAdd('A !high @tomorrow', today)).toMatchObject({ priority: 2, dueDate: '2026-12-03' });
    expect(parseQuickAdd('A !vua', today).priority).toBe(1);
    expect(parseQuickAdd('A !!', today).priority).toBe(2);
    expect(parseQuickAdd('A !2', today).priority).toBe(1);
  });

  it('tags: several, underscores become spaces, no duplicates', () => {
    expect(parseQuickAdd('Đọc #tieng_anh #Học #học', today).tags).toEqual(['tieng anh', 'Học']);
  });

  it('kind and column', () => {
    expect(parseQuickAdd('Tập thể dục *hằng-ngày', today)).toMatchObject({
      kind: 'daily',
      title: 'Tập thể dục',
    });
    expect(parseQuickAdd('Ý tưởng *backlog', today).status).toBe('backlog');
    expect(parseQuickAdd('Viết *dang-lam', today).status).toBe('doing');
    expect(parseQuickAdd('Viết *todo', today).status).toBe('todo');
  });

  it('estimates', () => {
    expect(parseQuickAdd('A ~45p', today).estimateMin).toBe(45);
    expect(parseQuickAdd('A ~1h', today).estimateMin).toBe(60);
    expect(parseQuickAdd('A ~1h30', today).estimateMin).toBe(90);
    expect(parseQuickAdd('A ~0', today).estimateMin).toBeNull();
    expect(parseQuickAdd('A ~9999', today).title).toBe('A ~9999');
  });

  it('unknown or lone markers stay in the title', () => {
    const q = parseQuickAdd('Mua quà ! @ # gửi mail@abc.com C# !wow @đâu', today);
    expect(q.title).toBe('Mua quà ! @ # gửi mail@abc.com C# !wow @đâu');
    expect(q.tokens).toEqual([]);
    expect(parseQuickAdd('  #a  ', today).title).toBe('');
  });

  it('deadline words', () => {
    expect(parseDueWord('mốt', today)).toBe('2026-12-04');
    expect(parseDueWord('cuoi-tuan', today)).toBe('2026-12-06');
    expect(parseDueWord('tuansau', today)).toBe('2026-12-09');
    expect(parseDueWord('t4', today)).toBe(today); // the coming Wednesday is today
    expect(parseDueWord('t2', today)).toBe('2026-12-07');
    expect(parseDueWord('cn', today)).toBe('2026-12-06');
    expect(parseDueWord('fri', today)).toBe('2026-12-04');
    expect(parseDueWord('+3', today)).toBe('2026-12-05');
    expect(parseDueWord('25/12', today)).toBe('2026-12-25');
    expect(parseDueWord('1/1', today)).toBe('2027-01-01'); // already past this year
    expect(parseDueWord('5/3/27', today)).toBe('2027-03-05');
    expect(parseDueWord('31/2', today)).toBeNull();
    expect(parseDueWord('xyz', today)).toBeNull();
  });
});

describe('group by', () => {
  const today = '2026-12-02';
  const tags = { g1: tag('g1', 'Học', '#5AA9FF'), g2: tag('g2', 'Công việc') };

  it('by tag: a task with two tags shows in both, untagged last, empty groups hidden', () => {
    const a = rec({ id: 'a', tagIds: ['g1', 'g2'] });
    const b = rec({ id: 'b', tagIds: ['g1'] });
    const c = rec({ id: 'c', tagIds: ['gone'] });
    const g = groupTasks([a, b, c], 'tag', { tagById: tags, today });
    expect(g.map((x) => [x.key, x.title ?? x.titleKey, x.tasks.map((t) => t.id)])).toEqual([
      ['tag:g2', 'Công việc', ['a']],
      ['tag:g1', 'Học', ['a', 'b']],
      ['tag:none', 'ws.group.untagged', ['c']],
    ]);
    expect(g[1]!.color).toBe('#5AA9FF');
  });

  it('by deadline', () => {
    const mk = (id: string, dueDate: string | null, kind: 'daily' | 'seasonal' = 'seasonal') =>
      rec({ id, dueDate, kind });
    expect(dueBucket(mk('x', '2026-12-01'), today)).toBe('overdue');
    expect(dueBucket(mk('x', today), today)).toBe('today');
    expect(dueBucket(mk('x', '2026-12-03'), today)).toBe('tomorrow');
    expect(dueBucket(mk('x', '2026-12-09'), today)).toBe('week');
    expect(dueBucket(mk('x', '2026-12-10'), today)).toBe('later');
    expect(dueBucket(mk('x', null), today)).toBe('none');
    expect(dueBucket(mk('x', null, 'daily'), today)).toBe('daily');
    const g = groupTasks([mk('n', null), mk('o', '2026-11-01'), mk('t', today)], 'due', {
      tagById: {},
      today,
    });
    expect(g.map((x) => x.titleKey)).toEqual([
      'ws.group.due.overdue',
      'ws.group.due.today',
      'ws.group.due.none',
    ]);
  });

  it('by priority, and none', () => {
    const g = groupTasks([rec({ id: 'l', priority: 0 }), rec({ id: 'h', priority: 2 })], 'priority', {
      tagById: {},
      today,
    });
    expect(g.map((x) => x.key)).toEqual(['prio:2', 'prio:0']);
    expect(groupTasks([], 'none', { tagById: {}, today })).toEqual([]);
    expect(groupTasks([rec({ id: 'a' })], 'none', { tagById: {}, today })[0]!.tasks).toHaveLength(1);
  });

  it('uniqueTasks keeps the first of repeated ids', () => {
    const a = rec({ id: 'a' });
    expect(uniqueTasks([a, rec({ id: 'b' }), a]).map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe('task board layout and shortcuts', () => {
  it('layout mode from the viewport', () => {
    expect(workspaceMode(1440, 900)).toBe('wide');
    expect(workspaceMode(1100, 733)).toBe('medium'); // MatePad landscape
    expect(workspaceMode(891, 412)).toBe('medium'); // S24 sideways
    expect(workspaceMode(733, 1100)).toBe('narrow'); // MatePad upright
    expect(workspaceMode(412, 891)).toBe('narrow'); // S24
  });

  const key = (k: string, over: Partial<KeyInput> = {}) =>
    shortcutAction({ key: k, typing: false, onControl: false, ...over });

  it('maps keys to actions', () => {
    expect(key('n')).toEqual({ type: 'new' });
    expect(key('N')).toEqual({ type: 'new' });
    expect(key('/')).toEqual({ type: 'search' });
    expect(key('1')).toEqual({ type: 'view', view: 'today' });
    expect(key('5')).toEqual({ type: 'view', view: 'board' });
    expect(key('6')).toEqual({ type: 'view', view: 'archive' });
    expect(key('7')).toBeNull();
    expect(key('j')).toEqual({ type: 'move', delta: 1 });
    expect(key('ArrowUp')).toEqual({ type: 'move', delta: -1 });
    expect(key(' ')).toEqual({ type: 'toggleDone' });
    expect(key('Enter')).toEqual({ type: 'open' });
    expect(key('f')).toEqual({ type: 'focus' });
    expect(key('x')).toEqual({ type: 'select' });
    expect(key('?')).toEqual({ type: 'help' });
    expect(key('Delete')).toEqual({ type: 'delete' });
  });

  it('never while typing (except Escape), with modifiers, or Enter / Space on a button', () => {
    expect(key('n', { typing: true })).toBeNull();
    expect(key('Escape', { typing: true })).toEqual({ type: 'escape' });
    expect(key('n', { ctrlKey: true })).toBeNull();
    expect(key('1', { metaKey: true })).toBeNull();
    expect(key('Enter', { onControl: true })).toBeNull();
    expect(key(' ', { onControl: true })).toBeNull();
    expect(key('j', { onControl: true })).toEqual({ type: 'move', delta: 1 });
  });

  it('stepSelection moves inside the list and stops at the ends', () => {
    expect(stepSelection([], null, 1)).toBeNull();
    expect(stepSelection(['a', 'b'], null, 1)).toBe('a');
    expect(stepSelection(['a', 'b'], null, -1)).toBe('b');
    expect(stepSelection(['a', 'b'], 'a', 1)).toBe('b');
    expect(stepSelection(['a', 'b'], 'b', 1)).toBe('b');
    expect(stepSelection(['a', 'b'], 'a', -1)).toBe('a');
    expect(stepSelection(['a', 'b'], 'gone', 1)).toBe('a');
  });
});

describe('bulk actions, tag edits, undo', () => {
  const now = 50_000;

  it('status applies to seasonal tasks only and stamps completedAt', () => {
    const s = rec({ id: 's' });
    const d = rec({ id: 'd', kind: 'daily', weekdays: 127 });
    const out = bulkChange([s, d], ['s', 'd'], { type: 'status', status: 'done' }, now);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 's', status: 'done', completedAt: now, updatedAt: now });
  });

  it('priority, tags, archive and delete skip what does not apply', () => {
    const a = rec({ id: 'a', priority: 2, tagIds: ['g'] });
    const b = rec({ id: 'b', priority: 0, status: 'done' });
    const gone = rec({ id: 'z', deletedAt: 1 });
    const all = [a, b, gone];
    const ids = ['a', 'b', 'z'];
    expect(bulkChange(all, ids, { type: 'priority', priority: 2 }, now).map((t) => t.id)).toEqual(['b']);
    expect(bulkChange(all, ids, { type: 'addTag', tagId: 'g' }, now).map((t) => t.tagIds)).toEqual([['g']]);
    expect(bulkChange(all, ids, { type: 'removeTag', tagId: 'g' }, now)).toMatchObject([
      { id: 'a', tagIds: [] },
    ]);
    expect(bulkChange(all, ids, { type: 'archive' }, now)).toMatchObject([{ id: 'b', archivedAt: now }]);
    expect(bulkChange(all, ids, { type: 'delete' }, now).map((t) => [t.id, t.deletedAt])).toEqual([
      ['a', now],
      ['b', now],
    ]);
    expect(bulkChange(all, ['nope'], { type: 'delete' }, now)).toEqual([]);
  });

  it('revertTo brings back the earlier records with a fresh stamp', () => {
    const before = rec({ id: 'a', title: 'Cũ', updatedAt: 10 });
    expect(revertTo([before], now)).toEqual([{ ...before, updatedAt: now }]);
  });

  it('rename and recolour a tag; no-ops return the same record', () => {
    const g = tag('g', 'Học');
    expect(renameTag(g, '  Học   tập ', now)).toMatchObject({ name: 'Học tập', updatedAt: now });
    expect(renameTag(g, '   ', now)).toBe(g);
    expect(renameTag(g, 'Học', now)).toBe(g);
    expect(recolorTag(g, '#35D0A0', now)).toMatchObject({ color: '#35D0A0', updatedAt: now });
    expect(recolorTag(g, g.color, now)).toBe(g);
  });

  it('setCheck sets, it does not toggle', () => {
    expect(setCheck('t', '2026-12-02', true, now)).toEqual({
      key: 't:2026-12-02',
      taskId: 't',
      date: '2026-12-02',
      done: true,
      updatedAt: now,
    });
  });
});

describe('view counts and filters', () => {
  it('counts open tasks per view and the archive', async () => {
    const { viewCounts, filterActive } = await import('../../src/core/todoView');
    const today = '2026-12-02';
    const tasks = [
      rec({ id: 'd1', kind: 'daily', weekdays: 127 }),
      rec({ id: 'd2', kind: 'daily', weekdays: 127 }),
      rec({ id: 's1', status: 'doing', title: 'Học tiếng Anh', tagIds: ['g'] }),
      rec({ id: 's2', status: 'todo' }),
      rec({ id: 's3', status: 'done', completedAt: 1 }),
      rec({ id: 'b1', status: 'backlog' }),
      rec({ id: 'a1', status: 'done', archivedAt: 5 }),
      rec({ id: 'x1', deletedAt: 5 }),
    ];
    expect(viewCounts(tasks, { d1: true }, today)).toEqual({
      today: 2, // d2 + s1 (d1 is ticked)
      daily: 2,
      seasonal: 2,
      backlog: 1,
      board: 3,
      archive: 1,
    });
    expect(filterActive(tasks, 'hoc', null).map((t) => t.id)).toEqual(['s1']);
    expect(filterActive(tasks, '', 'g').map((t) => t.id)).toEqual(['s1']);
    expect(filterActive(tasks, '', null)).toHaveLength(6);
  });
});
