/**
 * Manual order of tasks (drag to reorder in a board column or a list section).
 *
 * Each task has a numeric position key: `order` when it was ever dragged, otherwise its `createdAt`. Because new tasks
 * get the newest `createdAt`, they land at the end without any write. Moving a card writes ONE record (a key halfway
 * between its new neighbours) whenever possible, which keeps sync traffic small; only when the neighbours are not in
 * key order (the list was shown in another sort mode) or there is no room left between two keys is the whole list
 * renumbered, so what the person sees is exactly what is saved.
 */
import type { Task } from './taskLogic';

/** Gap between two keys when a list is renumbered or a card is put at an end. */
export const ORDER_STEP = 1024;

export const orderKey = (t: Pick<Task, 'order' | 'createdAt'>): number => t.order ?? t.createdAt;

/**
 * New position keys after putting `moving` right before `beforeId` in `list` (null or an unknown id: at the end).
 * `list` is the destination in display order and may or may not contain `moving` (a move from another column).
 * Returns id → key for every task whose key must change; empty when nothing needs to be written.
 */
export function reorderKeys(
  list: readonly Pick<Task, 'id' | 'order' | 'createdAt'>[],
  moving: Pick<Task, 'id' | 'order' | 'createdAt'>,
  beforeId: string | null,
): Record<string, number> {
  const rest = list.filter((t) => t.id !== moving.id);
  let idx = beforeId == null ? -1 : rest.findIndex((t) => t.id === beforeId);
  if (idx < 0) idx = rest.length;
  const keys = rest.map(orderKey);
  const own = orderKey(moving);
  const increasing = keys.every((k, i) => i === 0 || k > keys[i - 1]!);

  if (increasing) {
    const prev = idx > 0 ? keys[idx - 1]! : null;
    const next = idx < keys.length ? keys[idx]! : null;
    // already between its neighbours (or alone): nothing to write
    if ((prev == null || own > prev) && (next == null || own < next)) return {};
    const k = prev == null ? next! - ORDER_STEP : next == null ? prev + ORDER_STEP : prev + (next - prev) / 2;
    if ((prev == null || k > prev) && (next == null || k < next)) return { [moving.id]: k };
  }

  // renumber the whole list in the order it is shown, starting at its smallest key
  const final = [...rest];
  final.splice(idx, 0, moving);
  const base = Math.min(...final.map(orderKey));
  const out: Record<string, number> = {};
  final.forEach((t, i) => {
    const k = base + i * ORDER_STEP;
    if (orderKey(t) !== k || t.id === moving.id) out[t.id] = k;
  });
  return out;
}

/** Position in `list` (display order) that a pointer at `y` falls before: the first item whose middle is below it. */
export function insertIndexAt(mids: readonly number[], y: number): number {
  const i = mids.findIndex((m) => y < m);
  return i < 0 ? mids.length : i;
}
