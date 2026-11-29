/**
 * Checklist items inside a task (pure helpers).
 *
 * Model: an item stores `doneOn` = the local date key ('YYYY-MM-DD') when it was ticked, or null.
 *   - Seasonal task: the item is done when `doneOn != null` (stays done).
 *   - Daily task:    the item is done only when `doneOn === today`, so the checklist resets by
 *                    itself every day without a migration, a background job or extra rows
 *                    (same idea as `daily_checks` for the task itself).
 */
import type { TaskKind } from './taskLogic';

export interface ChecklistItem {
  id: string;
  taskId: string;
  title: string;
  doneOn: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
}

/** Editable copy used by the task form (no timestamps; new items get an id up front). */
export interface ChecklistDraftItem {
  id: string;
  title: string;
  doneOn: string | null;
}

export const CHECKLIST_TITLE_MAX = 200;

export function isItemDone(item: { doneOn: string | null }, kind: TaskKind, today: string): boolean {
  return kind === 'daily' ? item.doneOn === today : item.doneOn != null;
}

/** [done, total] */
export function checklistProgress(
  items: { doneOn: string | null }[],
  kind: TaskKind,
  today: string,
): [number, number] {
  let done = 0;
  for (const it of items) if (isItemDone(it, kind, today)) done += 1;
  return [done, items.length];
}

/** New `doneOn` after tapping the item's checkbox. */
export function toggledDoneOn(item: { doneOn: string | null }, kind: TaskKind, today: string): string | null {
  return isItemDone(item, kind, today) ? null : today;
}

/** Move the item at `index` by `delta` (-1 up, +1 down). Returns a new array; out-of-range is a no-op. */
export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  const out = [...items];
  const [it] = out.splice(index, 1);
  out.splice(to, 0, it);
  return out;
}

export function sortItems<T extends { position: number; createdAt: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
}

export interface ChecklistDiff {
  insert: { id: string; title: string; doneOn: string | null; position: number }[];
  update: { id: string; title: string; doneOn: string | null; position: number }[];
  /** ids to soft-delete */
  remove: string[];
}

/**
 * Compare the saved items with the form draft. Blank titles are dropped, positions follow the
 * draft order, and only items that really changed are updated (keeps `updated_at` meaningful for
 * the later merge-by-id import).
 */
export function diffChecklist(saved: ChecklistItem[], draft: ChecklistDraftItem[]): ChecklistDiff {
  const byId = new Map(saved.map((s) => [s.id, s]));
  const kept = draft
    .map((d) => ({ ...d, title: d.title.replace(/\s+/g, ' ').trim().slice(0, CHECKLIST_TITLE_MAX) }))
    .filter((d) => d.title.length > 0);
  const out: ChecklistDiff = { insert: [], update: [], remove: [] };
  const keptIds = new Set<string>();
  kept.forEach((d, position) => {
    keptIds.add(d.id);
    const old = byId.get(d.id);
    const row = { id: d.id, title: d.title, doneOn: d.doneOn, position };
    if (!old) out.insert.push(row);
    else if (old.title !== d.title || old.doneOn !== d.doneOn || old.position !== position)
      out.update.push(row);
  });
  saved.forEach((s) => {
    if (!keptIds.has(s.id)) out.remove.push(s.id);
  });
  return out;
}

/** The saved items after `diff` was written (what the DB now holds), in order. */
export function applyDiffInMemory(
  saved: ChecklistItem[],
  diff: ChecklistDiff,
  taskId: string,
  now: number,
): ChecklistItem[] {
  const removed = new Set(diff.remove);
  const changed = new Map(diff.update.map((u) => [u.id, u]));
  const kept = saved
    .filter((s) => !removed.has(s.id))
    .map((s) => {
      const u = changed.get(s.id);
      return u ? { ...s, ...u, updatedAt: now } : s;
    });
  const added = diff.insert.map((i) => ({ ...i, taskId, createdAt: now, updatedAt: now }));
  return sortItems([...kept, ...added]);
}

export function toDraft(items: ChecklistItem[]): ChecklistDraftItem[] {
  return sortItems(items).map((i) => ({ id: i.id, title: i.title, doneOn: i.doneOn }));
}
