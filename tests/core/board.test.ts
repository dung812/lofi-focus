import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  BOARD_STATUSES,
  PHONE_PEEK,
  boardColumns,
  boardGeometry,
  MIN_COL_W,
  columnAtX,
  edgeDirection,
  nextStatus,
  offsetForColumn,
} from '../../src/core/boardLogic';
import type { Task } from '../../src/core/taskLogic';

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

test('boardColumns: 4 columns by status, seasonal only, sort applied, done newest first', () => {
  const a = task({ id: 'a', status: 'todo', priority: 0, createdAt: 1 });
  const b = task({ id: 'b', status: 'todo', priority: 2, createdAt: 2 });
  const c = task({ id: 'c', status: 'doing' });
  const d1 = task({ id: 'd1', status: 'done', completedAt: 100 });
  const d2 = task({ id: 'd2', status: 'done', completedAt: 300 });
  const daily = task({ id: 'x', kind: 'daily', status: 'todo' });
  const cols = boardColumns([a, b, c, d1, d2, daily], 'priority');
  assert.deepEqual(
    cols.map((col) => [col.status, col.titleKey, col.tasks.map((t) => t.id)]),
    [
      ['backlog', 'status.backlog', []],
      ['todo', 'status.todo', ['b', 'a']],
      ['doing', 'status.doing', ['c']],
      ['done', 'status.done', ['d2', 'd1']],
    ],
  );
  assert.deepEqual(
    boardColumns([a, b], 'newest')[1].tasks.map((t) => t.id),
    ['b', 'a'],
  );
});

test('nextStatus walks backlog → todo → doing → done', () => {
  assert.deepEqual(BOARD_STATUSES.map(nextStatus), ['todo', 'doing', 'done', null]);
});

test('phone geometry: one column per page with a peek of the next', () => {
  const g = boardGeometry(412);
  assert.equal(g.paged, true);
  assert.equal(g.colW, 412 - 40 - PHONE_PEEK);
  assert.equal(g.step, g.colW + g.gap);
  // finger positions → columns, with and without scroll
  assert.equal(columnAtX(30, 0, g), 0);
  assert.equal(columnAtX(g.padding + g.colW + 2, 0, g), 0, 'left half of the gap still belongs to column 0');
  assert.equal(columnAtX(g.padding + g.colW + g.gap / 2 + 1, 0, g), 1);
  assert.equal(columnAtX(30, g.step, g), 1);
  assert.equal(columnAtX(30, g.step * 3, g), 3);
  assert.equal(columnAtX(-500, 0, g), 0);
  assert.equal(columnAtX(5000, 0, g), 3);
});

test('tablet geometry: 4 columns side by side when they fit, else scroll', () => {
  const land = boardGeometry(1196); // MatePad landscape minus the 84 px rail
  assert.equal(land.paged, false);
  assert.ok(land.colW >= MIN_COL_W);
  // the board window on a 1100 px wide tablet (rail + paddings leave ~940 px) still shows all four columns
  assert.equal(boardGeometry(940 + 40).paged, false);
  assert.ok(land.colW * 4 + land.gap * 3 <= 1196 - 40);
  const port = boardGeometry(800);
  assert.equal(port.paged, true);
  assert.equal(port.colW, MIN_COL_W);
  // column boundaries: the gap is split between neighbours
  const x1 = port.padding + port.colW + port.gap / 2 + 1;
  assert.equal(columnAtX(x1, 0, port), 1);
  assert.equal(columnAtX(x1 - 2, 0, port), 0);
});

test('offsetForColumn clamps to the last reachable page; edgeDirection', () => {
  const g = boardGeometry(412);
  assert.equal(offsetForColumn(1, g, 412), g.step);
  assert.equal(offsetForColumn(-1, g, 412), 0);
  const contentW = g.padding * 2 + g.colW * 4 + g.gap * 3;
  assert.equal(offsetForColumn(3, g, 412), Math.min(3 * g.step, contentW - 412));
  assert.equal(offsetForColumn(9, g, 412), contentW - 412);
  assert.equal(offsetForColumn(2, boardGeometry(1196), 1196), 0, 'nothing to scroll when all fit');
  assert.equal(edgeDirection(10, 412), -1);
  assert.equal(edgeDirection(200, 412), 0);
  assert.equal(edgeDirection(400, 412), 1);
});
