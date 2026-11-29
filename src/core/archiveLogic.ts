/** Archive + "Tái sử dụng" (reuse) rules for seasonal tasks (pure helpers). */
import type { ChecklistItem } from './checklistLogic';
import { diffDays } from './dueLogic';
import { dateKey } from './dates';
import { matchesQuery } from './text';
import type { Task } from './taskLogic';

/** Values offered in Settings for "auto-archive done tasks after N days" (0 = off). */
export const AUTO_ARCHIVE_OPTIONS = [0, 1, 3, 7, 14, 30] as const;

/** Only finished seasonal tasks can be archived (daily tasks repeat; unfinished work stays visible). */
export function canArchive(t: Task): boolean {
  return t.kind === 'seasonal' && t.status === 'done' && t.archivedAt == null;
}

/**
 * Done seasonal tasks whose completion day is at least `days` calendar days before `today`.
 * days <= 0 disables auto-archive.
 */
export function tasksToAutoArchive(tasks: Task[], today: string, days: number): Task[] {
  if (!(days > 0)) return [];
  return tasks.filter(
    (t) =>
      canArchive(t) && t.completedAt != null && diffDays(dateKey(new Date(t.completedAt)), today) >= days,
  );
}

export interface ReuseResult {
  task: Task;
  tagIds: string[];
  items: ChecklistItem[];
}

/**
 * Fresh copy of an (archived) task: new id, status "Cần làm", no deadline / completion / archive,
 * checklist copied with everything unticked, same tags. The original stays in the archive.
 */
export function buildReuse(
  src: Task,
  tagIds: string[],
  items: ChecklistItem[],
  now: number,
  newId: () => string,
): ReuseResult {
  const id = newId();
  const task: Task = {
    ...src,
    id,
    status: 'todo',
    dueDate: null,
    completedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const ordered = [...items].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  return {
    task,
    tagIds: [...new Set(tagIds)],
    items: ordered.map((it, position) => ({
      id: newId(),
      taskId: id,
      title: it.title,
      doneOn: null,
      position,
      createdAt: now,
      updatedAt: now,
    })),
  };
}

/** Archive screen: search title + note (accent-insensitive), newest archived first. */
export function searchArchive(tasks: Task[], query: string): Task[] {
  return tasks
    .filter((t) => matchesQuery(query, t.title, t.note))
    .sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0) || b.createdAt - a.createdAt);
}
