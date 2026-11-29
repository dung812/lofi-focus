/** What the Todo list shows for a view / search / tag filter / sort (pure; composes the Cà Chua list logic). */
import { buildReuse } from './archiveLogic';
import { searchArchive } from './archiveLogic';
import { filterByTag } from './tagLogic';
import { buildSections, type ListView, type SortMode, type TaskSection } from './taskLogic';
import { matchesQuery } from './text';
import type { ItemRec, TaskRec } from './transferLogic';

export interface TodoQuery {
  view: ListView;
  query: string;
  tagId: string | null;
  sort: SortMode;
}

/** Tasks that appear in lists: not deleted, not archived. */
export const activeTasks = (all: readonly TaskRec[]): TaskRec[] =>
  all.filter((t) => t.deletedAt == null && t.archivedAt == null);

export const archivedTasks = (all: readonly TaskRec[]): TaskRec[] =>
  all.filter((t) => t.deletedAt == null && t.archivedAt != null);

export const taskTagMap = (tasks: readonly TaskRec[]): Record<string, string[]> =>
  Object.fromEntries(tasks.map((t) => [t.id, t.tagIds]));

export function todoSections(
  all: readonly TaskRec[],
  checks: Record<string, true>,
  todayKey: string,
  q: TodoQuery,
): TaskSection[] {
  const active = activeTasks(all);
  const searched = q.query.trim() ? active.filter((t) => matchesQuery(q.query, t.title, t.note)) : active;
  const tagged = filterByTag(searched, taskTagMap(searched), q.tagId);
  return buildSections(q.view, tagged, checks, todayKey, q.sort);
}

export function archiveList(all: readonly TaskRec[], query: string): TaskRec[] {
  return searchArchive(archivedTasks(all), query) as TaskRec[];
}

/** A fresh copy of an archived task (and its checklist), as store records. */
export function reuseTask(
  src: TaskRec,
  items: readonly ItemRec[],
  now: number,
  newId: () => string,
): { task: TaskRec; items: ItemRec[] } {
  const r = buildReuse(src, src.tagIds, [...items], now, newId);
  return {
    task: { ...r.task, deletedAt: null, tagIds: r.tagIds },
    items: r.items.map((i) => ({ ...i, deletedAt: null })),
  };
}
