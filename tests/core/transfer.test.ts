import { test } from 'vitest';
import assert from 'node:assert/strict';
import { viT } from '../helpers/tr';
import type { Task } from '../../src/core/taskLogic';
import {
  EXPORT_VERSION,
  buildExport,
  exportFileName,
  isNoop,
  parseExport,
  planImport,
  type Snapshot,
  type TaskRec,
} from '../../src/core/transferLogic';

function task(over: Partial<Task> = {}): Task {
  return {
    id: 't' + Math.random().toString(36).slice(2),
    title: 'Việc',
    note: '',
    kind: 'seasonal',
    priority: 1,
    weekdays: 127,
    status: 'todo',
    dueDate: null,
    estimateMin: null,
    completedAt: null,
    archivedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...over,
  };
}
const rec = (over: Partial<TaskRec> = {}): TaskRec => ({ ...task(), deletedAt: null, tagIds: [], ...over });
const snap = (s: Partial<Snapshot>): Snapshot => ({ tasks: [], tags: [], items: [], ...s });

/* ---------- file format ---------- */

test('export file: format, version, counts exclude tombstones; file name', () => {
  const f = buildExport(snap({ tasks: [rec({ id: 'a' }), rec({ id: 'b', deletedAt: 9 })] }), 123);
  assert.equal(f.format, 'cachua-todo');
  assert.equal(f.version, EXPORT_VERSION);
  assert.deepEqual(f.counts, { tasks: 1, tags: 0, checklist: 0 });
  assert.equal(f.tasks.length, 2, 'tombstones travel too');
  assert.equal(exportFileName(new Date(2026, 10, 14, 9, 5)), 'cachua-viec-20261114-0905.json');
});

test('parseExport rejects foreign, broken or newer files and drops malformed records', () => {
  assert.equal(parseExport('{oops').ok, false);
  const notOurs = parseExport(JSON.stringify({ format: 'other', version: 1 }));
  assert.ok(!notOurs.ok && notOurs.error === 'transfer.error.foreign');
  assert.match(viT('transfer.error.foreign'), /Cà Chua/);
  const newer = parseExport(JSON.stringify({ format: 'cachua-todo', version: EXPORT_VERSION + 1 }));
  assert.ok(!newer.ok && newer.error === 'transfer.error.newer');
  assert.match(viT('transfer.error.newer'), /mới hơn/);
  const good = rec({ id: 'ok', dueDate: '2026-11-20', tagIds: ['g', 'g', 5 as unknown as string] });
  const r = parseExport(
    JSON.stringify({
      format: 'cachua-todo',
      version: 1,
      exportedAt: 7,
      tasks: [good, { id: 'bad', title: 'x' }, { ...good, id: 'bad2', dueDate: '20/11' }, null],
      tags: [
        { id: 'g', name: 'A', color: '#fff', createdAt: 1, updatedAt: 1, deletedAt: null },
        { id: 'g2' },
      ],
      checklist: [
        {
          id: 'i',
          taskId: 'ok',
          title: 'x',
          doneOn: null,
          position: 0,
          createdAt: 1,
          updatedAt: 1,
          deletedAt: null,
        },
      ],
    }),
  );
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.dropped, 4);
  assert.deepEqual(
    r.data.tasks.map((t) => [t.id, t.tagIds]),
    [['ok', ['g']]],
  );
  assert.equal(r.data.tags.length, 1);
  assert.equal(r.data.items.length, 1);
  assert.equal(r.exportedAt, 7);
});

/* ---------- merge rules (pure) ---------- */

test('planImport: new, newer, older, equal, deletions', () => {
  const local = snap({
    tasks: [
      rec({ id: 'same', updatedAt: 10 }),
      rec({ id: 'older-here', updatedAt: 10, title: 'cũ' }),
      rec({ id: 'newer-here', updatedAt: 30, title: 'mới hơn' }),
      rec({ id: 'to-delete', updatedAt: 10 }),
      rec({ id: 'deleted-here', updatedAt: 40, deletedAt: 40 }),
    ],
  });
  const incoming = snap({
    tasks: [
      rec({ id: 'same', updatedAt: 10 }),
      rec({ id: 'older-here', updatedAt: 20, title: 'sửa ở máy kia' }),
      rec({ id: 'newer-here', updatedAt: 20, title: 'bản cũ' }),
      rec({ id: 'to-delete', updatedAt: 25, deletedAt: 25 }),
      rec({ id: 'deleted-here', updatedAt: 30, title: 'sửa trước khi xóa' }),
      rec({ id: 'brand-new', updatedAt: 5 }),
      rec({ id: 'new-tombstone', updatedAt: 5, deletedAt: 5 }),
    ],
  });
  const p = planImport(local, incoming);
  assert.deepEqual(
    p.tasks.insert.map((t) => t.id),
    ['brand-new', 'new-tombstone'],
  );
  assert.deepEqual(
    p.tasks.update.map((t) => t.id),
    ['older-here', 'to-delete'],
  );
  assert.deepEqual(
    {
      added: p.summary.added,
      updated: p.summary.updated,
      deleted: p.summary.deleted,
      skipped: p.summary.skipped,
    },
    { added: 1, updated: 1, deleted: 1, skipped: 3 },
  );
  assert.equal(isNoop(planImport(local, local)), true);
});

test('planImport: same-name tags merge, tag links remapped, deleted tags dropped from links', () => {
  const local = snap({
    tags: [
      { id: 'L1', name: 'Học tập', color: '#5AA9FF', createdAt: 1, updatedAt: 1, deletedAt: null },
      { id: 'L2', name: 'Cũ', color: '#fff', createdAt: 1, updatedAt: 1, deletedAt: null },
    ],
  });
  const incoming = snap({
    tags: [
      { id: 'R1', name: 'hoc tap', color: '#FF6B57', createdAt: 2, updatedAt: 2, deletedAt: null },
      { id: 'R2', name: 'Sức khỏe', color: '#35D0A0', createdAt: 2, updatedAt: 2, deletedAt: null },
      { id: 'L2', name: 'Cũ', color: '#fff', createdAt: 1, updatedAt: 9, deletedAt: 9 },
    ],
    tasks: [rec({ id: 'x', tagIds: ['R1', 'R2', 'L2', 'nowhere'] })],
  });
  const p = planImport(local, incoming);
  assert.deepEqual(
    p.tags.insert.map((t) => t.id),
    ['R2'],
  );
  assert.deepEqual(
    p.tags.update.map((t) => t.id),
    ['L2'],
  );
  assert.deepEqual(p.tasks.insert[0].tagIds, ['L1', 'R2']);
  assert.equal(p.summary.tagsMerged, 1);
  assert.equal(p.summary.tagsAdded, 1);
});

test('planImport: checklist items need their task; per-item last write wins', () => {
  const local = snap({
    tasks: [rec({ id: 'a' })],
    items: [
      {
        id: 'i1',
        taskId: 'a',
        title: 'one',
        doneOn: null,
        position: 0,
        createdAt: 1,
        updatedAt: 5,
        deletedAt: null,
      },
    ],
  });
  const incoming = snap({
    items: [
      {
        id: 'i1',
        taskId: 'a',
        title: 'one',
        doneOn: '2026-11-14',
        position: 0,
        createdAt: 1,
        updatedAt: 9,
        deletedAt: null,
      },
      {
        id: 'i2',
        taskId: 'a',
        title: 'two',
        doneOn: null,
        position: 1,
        createdAt: 1,
        updatedAt: 9,
        deletedAt: null,
      },
      {
        id: 'orphan',
        taskId: 'missing',
        title: 'x',
        doneOn: null,
        position: 0,
        createdAt: 1,
        updatedAt: 9,
        deletedAt: null,
      },
    ],
  });
  const p = planImport(local, incoming);
  assert.deepEqual(
    p.items.update.map((i) => i.doneOn),
    ['2026-11-14'],
  );
  assert.deepEqual(
    p.items.insert.map((i) => i.id),
    ['i2'],
  );
});

/* ---------- two devices (sql.js) ---------- */
