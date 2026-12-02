/**
 * Creating and changing tasks, tags and daily ticks as pure functions (the data store only persists the results).
 * Every change stamps `updatedAt`; deletion is a tombstone (`deletedAt`), so it can be undone and later synced.
 */
import { ALL_DAYS } from './dates';
import { cleanText } from './text';
import type { ChecklistItem } from './checklistLogic';
import { canArchive } from './archiveLogic';
import { nextTagColor, normalizeTagName, type Tag } from './tagLogic';
import type { TaskKind, TaskStatus } from './taskLogic';
import type { ItemRec, TagRec, TaskRec } from './transferLogic';

export const TITLE_MAX = 200;
export const NOTE_MAX = 2000;
export const ESTIMATE_MAX = 1440;

export interface TaskInput {
  title: string;
  note?: string;
  kind?: TaskKind;
  priority?: number;
  weekdays?: number;
  status?: TaskStatus;
  dueDate?: string | null;
  estimateMin?: number | null;
  tagIds?: string[];
}

const clampInt = (v: unknown, min: number, max: number, dflt: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt;

export function cleanTitle(title: string): string {
  return cleanText(title).slice(0, TITLE_MAX);
}

/** A new task; null when the title is empty after cleaning. */
export function newTask(input: TaskInput, now: number, id: string): TaskRec | null {
  const title = cleanTitle(input.title);
  if (!title) return null;
  const kind: TaskKind = input.kind === 'daily' ? 'daily' : 'seasonal';
  const status: TaskStatus = input.status ?? 'todo';
  return {
    id,
    title,
    note: (input.note ?? '').slice(0, NOTE_MAX),
    kind,
    priority: clampInt(input.priority, 0, 2, 1),
    weekdays: kind === 'daily' ? clampInt(input.weekdays, 1, ALL_DAYS, ALL_DAYS) : 0,
    status,
    dueDate: kind === 'seasonal' ? (input.dueDate ?? null) : null,
    estimateMin: input.estimateMin == null ? null : clampInt(input.estimateMin, 1, ESTIMATE_MAX, 25),
    completedAt: status === 'done' ? now : null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    tagIds: [...new Set(input.tagIds ?? [])],
  };
}

/** Applies edits. Moving to / from "done" stamps / clears `completedAt`; a title that cleans to empty is ignored. */
export function patchTask(t: TaskRec, patch: Partial<TaskInput>, now: number): TaskRec {
  const next: TaskRec = { ...t };
  if (patch.title !== undefined) {
    const title = cleanTitle(patch.title);
    if (title) next.title = title;
  }
  if (patch.note !== undefined) next.note = patch.note.slice(0, NOTE_MAX);
  if (patch.kind !== undefined) next.kind = patch.kind;
  if (patch.priority !== undefined) next.priority = clampInt(patch.priority, 0, 2, t.priority);
  if (patch.weekdays !== undefined)
    next.weekdays = clampInt(patch.weekdays, 1, ALL_DAYS, t.weekdays || ALL_DAYS);
  if (patch.dueDate !== undefined) next.dueDate = patch.dueDate;
  if (patch.estimateMin !== undefined)
    next.estimateMin = patch.estimateMin === null ? null : clampInt(patch.estimateMin, 1, ESTIMATE_MAX, 25);
  if (patch.tagIds !== undefined) next.tagIds = [...new Set(patch.tagIds)];
  if (patch.status !== undefined && patch.status !== t.status) {
    next.status = patch.status;
    next.completedAt = patch.status === 'done' ? now : null;
  }
  if (next.kind === 'daily') {
    next.dueDate = null;
    if (!next.weekdays) next.weekdays = ALL_DAYS;
  } else {
    next.weekdays = 0;
  }
  next.updatedAt = now;
  return next;
}

export const softDeleteTask = (t: TaskRec, now: number): TaskRec => ({
  ...t,
  deletedAt: now,
  updatedAt: now,
});
export const restoreTask = (t: TaskRec, now: number): TaskRec => ({ ...t, deletedAt: null, updatedAt: now });
export const archiveTask = (t: TaskRec, now: number): TaskRec => ({ ...t, archivedAt: now, updatedAt: now });
export const unarchiveTask = (t: TaskRec, now: number): TaskRec => ({
  ...t,
  archivedAt: null,
  updatedAt: now,
});

/* ---------- tags ---------- */

export function newTag(name: string, existing: Tag[], now: number, id: string): TagRec | null {
  const clean = normalizeTagName(name);
  if (!clean) return null;
  return { id, name: clean, color: nextTagColor(existing), createdAt: now, updatedAt: now, deletedAt: null };
}

export function renameTag(tag: TagRec, name: string, now: number): TagRec {
  const clean = normalizeTagName(name);
  return clean && clean !== tag.name ? { ...tag, name: clean, updatedAt: now } : tag;
}

export const recolorTag = (tag: TagRec, color: string, now: number): TagRec =>
  color === tag.color ? tag : { ...tag, color, updatedAt: now };

/** Deleting a tag removes it from every task that carried it (those tasks are returned, stamped). */
export function deleteTag(
  tag: TagRec,
  tasks: readonly TaskRec[],
  now: number,
): { tag: TagRec; tasks: TaskRec[] } {
  const touched = tasks
    .filter((t) => t.deletedAt == null && t.tagIds.includes(tag.id))
    .map((t) => ({ ...t, tagIds: t.tagIds.filter((id) => id !== tag.id), updatedAt: now }));
  return { tag: { ...tag, deletedAt: now, updatedAt: now }, tasks: touched };
}

/** Puts a task at a manual position (see core/taskOrder.ts). */
export const setOrder = (t: TaskRec, order: number, now: number): TaskRec => ({
  ...t,
  order,
  updatedAt: now,
});

/**
 * Undo of any change: the earlier version of the records, stamped `now` so it also wins over the change in a sync
 * (putting back the old `updatedAt` would let the newer version come back from another device).
 */
export const revertTo = <T extends { updatedAt: number }>(prev: readonly T[], now: number): T[] =>
  prev.map((p) => ({ ...p, updatedAt: now }));

/* ---------- bulk actions (several selected tasks) ---------- */

export type BulkAction =
  | { type: 'status'; status: TaskStatus }
  | { type: 'priority'; priority: number }
  | { type: 'addTag'; tagId: string }
  | { type: 'removeTag'; tagId: string }
  | { type: 'archive' }
  | { type: 'delete' };

/**
 * The changed records for `action` on the tasks `ids`. Tasks it does not apply to are skipped (a status for a daily
 * task, archiving a task that is not finished, a tag the task already has).
 */
export function bulkChange(
  tasks: readonly TaskRec[],
  ids: readonly string[],
  action: BulkAction,
  now: number,
): TaskRec[] {
  const want = new Set(ids);
  const out: TaskRec[] = [];
  for (const t of tasks) {
    if (!want.has(t.id) || t.deletedAt != null) continue;
    let next: TaskRec | null = null;
    switch (action.type) {
      case 'status':
        if (t.kind === 'seasonal' && t.status !== action.status && t.archivedAt == null)
          next = patchTask(t, { status: action.status }, now);
        break;
      case 'priority':
        if (t.priority !== action.priority) next = patchTask(t, { priority: action.priority }, now);
        break;
      case 'addTag':
        if (!t.tagIds.includes(action.tagId))
          next = { ...t, tagIds: [...t.tagIds, action.tagId], updatedAt: now };
        break;
      case 'removeTag':
        if (t.tagIds.includes(action.tagId))
          next = { ...t, tagIds: t.tagIds.filter((x) => x !== action.tagId), updatedAt: now };
        break;
      case 'archive':
        if (t.archivedAt == null && canArchive(t)) next = archiveTask(t, now);
        break;
      case 'delete':
        next = softDeleteTask(t, now);
        break;
    }
    if (next) out.push(next);
  }
  return out;
}

/* ---------- daily ticks (a daily task is done "today" when it has a done record for today) ---------- */

export interface CheckRec {
  /** `${taskId}:${date}` */
  key: string;
  taskId: string;
  date: string;
  done: boolean;
  updatedAt: number;
}

export const checkKey = (taskId: string, date: string) => `${taskId}:${date}`;

/** Task ids ticked on `date`, in the shape the list logic expects. */
export function checksOn(records: readonly CheckRec[], date: string): Record<string, true> {
  const out: Record<string, true> = {};
  for (const r of records) if (r.date === date && r.done) out[r.taskId] = true;
  return out;
}

/** A tick for `date` set to `done` (not toggled): for "mark the selected tasks done". */
export const setCheck = (taskId: string, date: string, done: boolean, now: number): CheckRec => ({
  key: checkKey(taskId, date),
  taskId,
  date,
  done,
  updatedAt: now,
});

export function toggleCheck(
  existing: CheckRec | undefined,
  taskId: string,
  date: string,
  now: number,
): CheckRec {
  return {
    key: checkKey(taskId, date),
    taskId,
    date,
    done: existing ? !existing.done : true,
    updatedAt: now,
  };
}

/* ---------- checklist ---------- */

export const itemsOf = (all: readonly ItemRec[], taskId: string): ItemRec[] =>
  all.filter((i) => i.taskId === taskId && i.deletedAt == null);

export function toItemRecs(
  saved: readonly ChecklistItem[],
  taskId: string,
  diff: {
    insert: { id: string; title: string; doneOn: string | null; position: number }[];
    update: { id: string; title: string; doneOn: string | null; position: number }[];
    remove: string[];
  },
  now: number,
): ItemRec[] {
  const byId = new Map(saved.map((s) => [s.id, s]));
  const out: ItemRec[] = [];
  for (const i of diff.insert) out.push({ ...i, taskId, createdAt: now, updatedAt: now, deletedAt: null });
  for (const u of diff.update) {
    const old = byId.get(u.id);
    if (old) out.push({ ...old, ...u, updatedAt: now, deletedAt: null });
  }
  for (const id of diff.remove) {
    const old = byId.get(id);
    if (old) out.push({ ...old, updatedAt: now, deletedAt: now });
  }
  return out;
}
