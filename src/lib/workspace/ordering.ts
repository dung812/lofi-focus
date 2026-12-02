import { reorderKeys } from '$core/taskOrder';
import type { Task, TaskStatus } from '$core/taskLogic';
import { data } from '../data/data.svelte';
import { wt as t } from './wt.svelte';
import { todoUi } from '../todo/todo.svelte';
import { workspace } from './state.svelte';

/** Keys that keep a list exactly as it is shown now (nothing when it already is in key order). */
export function freezeKeys(list: readonly Task[]): Record<string, number> {
  return list.length ? reorderKeys(list, list[list.length - 1]!, null) : {};
}

/**
 * A card was dropped (board column or list section).
 *  - same zone: reorder. If the sort was not "My order", switch to it and keep every other list as it was shown, so
 *    nothing jumps except the card that was moved.
 *  - another zone: change the column (`target.status`); the drop position counts only in "My order".
 * `lists` are all the zones of the view in display order (unfiltered), `target` is one of them.
 */
export function applyDrop(
  id: string,
  beforeId: string | null,
  target: { status: TaskStatus | null; list: readonly Task[] },
  sameZone: boolean,
  lists: readonly (readonly Task[])[],
): void {
  const task = data.task(id);
  if (!task) return;
  const switching = sameZone && workspace.sort !== 'manual';
  let keys: Record<string, number> = {};
  if (sameZone || workspace.sort === 'manual') {
    if (switching) for (const l of lists) if (l !== target.list) Object.assign(keys, freezeKeys(l));
    keys = { ...keys, ...reorderKeys(target.list, task, beforeId) };
  }
  const status = !sameZone && target.status && task.status !== target.status ? target.status : null;
  if (!status && !keys[id] && !switching) return;
  const undo = data.moveTask(id, status, keys);
  if (switching) {
    workspace.setSort('manual');
    todoUi.notify(t('ws.sort.switched'), undo);
  } else if (status) {
    todoUi.notify(t('ws.moved', { title: task.title, column: t(`status.${status}`) }), undo);
  }
}

/**
 * Keyboard reorder (drag handle + Arrow up / down): one step past the next visible neighbour. `visible` is the list as
 * shown (maybe filtered), `full` the same list unfiltered (one of `lists`).
 */
export function nudge(
  id: string,
  delta: 1 | -1,
  visible: readonly Task[],
  full: readonly Task[],
  lists: readonly (readonly Task[])[],
): void {
  const i = visible.findIndex((x) => x.id === id);
  const to = i + delta;
  if (i < 0 || to < 0 || to >= visible.length) return;
  // moving up: before the neighbour; moving down: before the one after the neighbour (or at the end)
  const before = delta < 0 ? visible[to]!.id : (visible[to + 1]?.id ?? null);
  applyDrop(id, before, { status: null, list: full }, true, lists);
}
