/**
 * "Group by" for the task list in the task board (Bảng việc): by tag, by deadline or by priority. Pure.
 * The input is already sorted (and done tasks last); every group keeps that order.
 */
import { diffDays } from './dueLogic';
import { sortTags, type Tag } from './tagLogic';
import type { Task } from './taskLogic';

export type GroupMode = 'none' | 'tag' | 'due' | 'priority';
export const GROUP_MODES: GroupMode[] = ['none', 'tag', 'due', 'priority'];

export interface TaskGroup<T> {
  key: string;
  /** i18n key of the heading; absent when `title` is a user text (a tag name) or there is no heading */
  titleKey?: string;
  /** a tag name */
  title?: string;
  /** a tag colour */
  color?: string;
  tasks: T[];
}

export type DueBucket = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none' | 'daily';
const DUE_ORDER: DueBucket[] = ['overdue', 'today', 'tomorrow', 'week', 'later', 'none', 'daily'];

export function dueBucket(t: Pick<Task, 'kind' | 'dueDate'>, today: string): DueBucket {
  if (t.kind === 'daily') return 'daily';
  if (!t.dueDate) return 'none';
  const d = diffDays(today, t.dueDate);
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d <= 7) return 'week';
  return 'later';
}

/** Removes repeated tasks (a task can sit in two sections of a view), keeping the first. */
export function uniqueTasks<T extends { id: string }>(tasks: readonly T[]): T[] {
  const seen = new Set<string>();
  return tasks.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
}

export function groupTasks<T extends Task & { tagIds: string[] }>(
  tasks: readonly T[],
  mode: GroupMode,
  opts: { tagById: Record<string, Tag>; today: string },
): TaskGroup<T>[] {
  if (mode === 'none') return tasks.length ? [{ key: 'all', tasks: [...tasks] }] : [];

  if (mode === 'tag') {
    // a task with two tags shows under both (like the "by tag" statistics)
    const groups: TaskGroup<T>[] = sortTags(Object.values(opts.tagById)).map((tag) => ({
      key: `tag:${tag.id}`,
      title: tag.name,
      color: tag.color,
      tasks: tasks.filter((t) => t.tagIds.includes(tag.id)),
    }));
    groups.push({
      key: 'tag:none',
      titleKey: 'ws.group.untagged',
      tasks: tasks.filter((t) => !t.tagIds.some((id) => opts.tagById[id])),
    });
    return groups.filter((g) => g.tasks.length > 0);
  }

  if (mode === 'due') {
    return DUE_ORDER.map((b) => ({
      key: `due:${b}`,
      titleKey: `ws.group.due.${b}`,
      tasks: tasks.filter((t) => dueBucket(t, opts.today) === b),
    })).filter((g) => g.tasks.length > 0);
  }

  return [2, 1, 0]
    .map((p) => ({
      key: `prio:${p}`,
      titleKey: `ws.group.priority.${p}`,
      tasks: tasks.filter((t) => t.priority === p),
    }))
    .filter((g) => g.tasks.length > 0);
}
