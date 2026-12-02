/**
 * Kanban board for seasonal tasks (pure helpers, unit-tested in tests/board.test.ts).
 * Columns map 1:1 to the existing `status` (backlog | todo | doing | done): moving a card is just
 * a status change. Inside a column cards follow the list sort mode ('manual' = the dragged order, `order`);
 * "Đã xong" shows the most recently finished first unless the sort is manual.
 */
import { sortTasks, statusKey, type SortMode, type Task, type TaskStatus } from './taskLogic';

export const BOARD_STATUSES: TaskStatus[] = ['backlog', 'todo', 'doing', 'done'];

export interface BoardColumn {
  status: TaskStatus;
  /** key i18n của tên cột (cùng key với trạng thái) */
  titleKey: string;
  tasks: Task[];
}

export function boardColumns(tasks: Task[], sort: SortMode): BoardColumn[] {
  const seasonal = tasks.filter((t) => t.kind === 'seasonal');
  return BOARD_STATUSES.map((status) => {
    const inCol = seasonal.filter((t) => t.status === status);
    const ordered =
      status === 'done' && sort !== 'manual'
        ? [...inCol].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0) || b.updatedAt - a.updatedAt)
        : sortTasks(inCol, sort);
    return { status, titleKey: statusKey(status), tasks: ordered };
  });
}

/** The "one step forward" move offered on each card (none for done). */
export function nextStatus(s: TaskStatus): TaskStatus | null {
  const i = BOARD_STATUSES.indexOf(s);
  return i >= 0 && i < BOARD_STATUSES.length - 1 ? BOARD_STATUSES[i + 1] : null;
}

export interface BoardGeometry {
  /** horizontal padding of the board content */
  padding: number;
  gap: number;
  colW: number;
  count: number;
  /** true when the columns do not all fit: horizontal scroll with snapping per column */
  paged: boolean;
  /** scroll distance from one column to the next */
  step: number;
}

export const PHONE_PEEK = 28;
export const MIN_COL_W = 216;

/**
 * Phone (< 600 dp): one column per page, the next one peeking at the right edge.
 * Wider: four columns side by side when they fit with at least MIN_COL_W each, otherwise
 * MIN_COL_W columns scrolling horizontally.
 */
export function boardGeometry(width: number, count = BOARD_STATUSES.length): BoardGeometry {
  const padding = 20;
  const gap = 12;
  const avail = Math.max(0, width - padding * 2);
  if (width < 600) {
    const colW = Math.max(200, Math.round(avail - PHONE_PEEK));
    return { padding, gap, colW, count, paged: true, step: colW + gap };
  }
  const fit = Math.floor((avail - gap * (count - 1)) / count);
  const colW = Math.max(MIN_COL_W, fit);
  const paged = colW * count + gap * (count - 1) > avail + 0.5;
  return { padding, gap, colW, count, paged, step: colW + gap };
}

/** Column under `x` (relative to the board's left edge on screen), given the horizontal scroll. */
export function columnAtX(x: number, scrollX: number, g: BoardGeometry): number {
  const cx = x + scrollX - g.padding + g.gap / 2;
  const i = Math.floor(cx / g.step);
  return Math.min(g.count - 1, Math.max(0, i));
}

/** Scroll offset that shows column `i` at the left (clamped to the last reachable page). */
export function offsetForColumn(i: number, g: BoardGeometry, viewportW: number): number {
  const contentW = g.padding * 2 + g.colW * g.count + g.gap * (g.count - 1);
  const max = Math.max(0, contentW - viewportW);
  return Math.min(max, Math.max(0, i * g.step));
}

/** While dragging near an edge of a paged board: -1 scroll left, 1 scroll right, 0 stay. */
export function edgeDirection(x: number, viewportW: number, edge = 40): -1 | 0 | 1 {
  if (x < edge) return -1;
  if (x > viewportW - edge) return 1;
  return 0;
}
