import { parseQuickAdd } from '$core/quickAdd';
import type { TaskKind, TaskStatus } from '$core/taskLogic';
import type { TaskRec } from '$core/transferLogic';
import { data } from '../data/data.svelte';
import { today } from '../data/today.svelte';

/**
 * Creates a task from one line of quick-add text (`#tag !cao @mai ~30 *backlog`, see core/quickAdd.ts). What the text
 * says wins over the defaults of the place it was typed in (the open view, a board column). Returns null when the
 * line has no title left.
 */
export function createFromText(
  text: string,
  defaults: { kind: TaskKind; status: TaskStatus },
): TaskRec | null {
  const q = parseQuickAdd(text, today.key);
  if (!q.title) return null;
  const kind = q.kind ?? (q.status ? 'seasonal' : defaults.kind);
  return data.addTask({
    title: q.title,
    kind,
    status: q.status ?? defaults.status,
    priority: q.priority ?? undefined,
    dueDate: kind === 'seasonal' ? q.dueDate : null,
    estimateMin: q.estimateMin,
    tagIds: q.tags.length ? data.ensureTags(q.tags) : [],
  });
}
