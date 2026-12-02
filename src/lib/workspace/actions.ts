import { canArchive } from '$core/archiveLogic';
import type { TaskStatus } from '$core/taskLogic';
import { data } from '../data/data.svelte';
import { focus } from '../focus/focus.svelte';
import { focusUi } from '../focus/ui.svelte';
import { wt as t } from './wt.svelte';
import { todoUi } from '../todo/todo.svelte';
import { workspace } from './state.svelte';

/**
 * Task actions shared by the rows, cards, details, keyboard shortcuts and the bulk bar. Every destructive action shows
 * the 5 s "Undo" toast.
 */

/** "Focus on this task": select it for the timer, start a focus phase if nothing runs, and go back to the scene. */
export function focusOn(id: string): void {
  const task = data.task(id);
  if (!task) return;
  focus.setTask(id);
  focusUi.tab = 'timer';
  if (!focus.engaged) {
    if (focus.timer.phase !== 'focus') focus.setPhase('focus');
    focus.start();
  }
  workspace.close();
  todoUi.notify(t('ws.focusing', { title: task.title }));
}

export function removeTask(id: string): void {
  const task = data.task(id);
  if (!task) return;
  const undo = data.deleteTask(id);
  if (workspace.selectedId === id) workspace.point(null);
  todoUi.notify(t('todo.deleted', { title: task.title }), undo);
}

export function archiveOne(id: string): void {
  const task = data.task(id);
  if (!task || !canArchive(task)) return;
  data.archive(id);
  if (workspace.selectedId === id) workspace.point(null);
  todoUi.notify(t('todo.archived', { title: task.title }), () => data.unarchive(id));
}

/** Moves a card to another column from the "Move to" menu or the next-step button. */
export function moveTo(id: string, status: TaskStatus): void {
  const task = data.task(id);
  if (!task || task.status === status) return;
  const undo = data.moveTask(id, status, {});
  todoUi.notify(t('ws.moved', { title: task.title, column: t(`status.${status}`) }), undo);
}

/** Archives every finished seasonal task in the "Đã xong" column. */
export function archiveAllDone(ids: readonly string[]): void {
  const { count, undo } = data.bulk(ids, { type: 'archive' });
  if (count > 0) todoUi.notify(t('ws.bulk.archived', { n: count }), undo);
}
