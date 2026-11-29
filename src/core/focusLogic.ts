/** Choosing the task being worked on (pure helpers, unit-tested). */
import { buildSections, isDoneToday, sortTasks, type Task, type TaskSection } from './taskLogic';
import { matchesQuery } from './text';

/**
 * Candidates for the Focus screen picker: open tasks only (not done today), "Hôm nay" (section.today) first in the
 * same order as the Today list, then every other open task by priority. `query` filters both
 * (accent-insensitive, title + note).
 */
export function focusCandidates(
  tasks: Task[],
  checks: Record<string, true>,
  todayKey: string,
  query = '',
): TaskSection[] {
  const open = tasks.filter((t) => !isDoneToday(t, checks) && matchesQuery(query, t.title, t.note));
  const todayIds = new Set(
    buildSections('today', tasks, checks, todayKey, 'priority')
      .flatMap((s) => s.data)
      .map((t) => t.id),
  );
  const ordered = buildSections('today', open, checks, todayKey, 'priority').flatMap((s) => s.data);
  const others = sortTasks(
    open.filter((t) => !todayIds.has(t.id)),
    'priority',
  );
  return [
    { key: 'today', titleKey: 'section.today', data: ordered },
    { key: 'other', titleKey: 'section.other', data: others },
  ].filter((s) => s.data.length > 0);
}

/** The selected task if it is still live (not deleted / archived), else null. */
export function liveTask(tasks: Task[], taskId: string | null): Task | null {
  if (!taskId) return null;
  return tasks.find((t) => t.id === taskId) ?? null;
}
