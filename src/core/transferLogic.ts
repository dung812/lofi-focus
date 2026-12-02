/**
 * Move the todo list between the two devices (Phase 5): export to a versioned JSON file, import
 * with a merge by id, last-write-wins on `updatedAt`. Pure (no RN imports) → tests/transfer.test.ts.
 *
 * What travels: tasks (incl. archived and soft-deleted ones as tombstones, so a deletion on one
 * device also deletes on the other), their tag links, tags, checklist items.
 * What never travels: pomodoro sessions / stats, daily ticks (`daily_checks`), settings.
 */
import type { ChecklistItem } from './checklistLogic';
import type { Tag } from './tagLogic';
import type { Task, TaskKind, TaskStatus } from './taskLogic';
import { foldVi } from './text';

export const EXPORT_FORMAT = 'cachua-todo';
export const EXPORT_VERSION = 1;

export interface TaskRec extends Task {
  deletedAt: number | null;
  tagIds: string[];
}
export interface TagRec extends Tag {
  deletedAt: number | null;
}
export interface ItemRec extends ChecklistItem {
  deletedAt: number | null;
}

/** Everything of the todo side of one device, tombstones included. */
export interface Snapshot {
  tasks: TaskRec[];
  tags: TagRec[];
  items: ItemRec[];
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: number;
  counts: { tasks: number; tags: number; checklist: number };
  tasks: TaskRec[];
  tags: TagRec[];
  checklist: ItemRec[];
}

export function buildExport(s: Snapshot, now: number): ExportFile {
  const live = s.tasks.filter((t) => t.deletedAt == null);
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now,
    counts: {
      tasks: live.length,
      tags: s.tags.filter((t) => t.deletedAt == null).length,
      checklist: s.items.filter((i) => i.deletedAt == null).length,
    },
    tasks: s.tasks,
    tags: s.tags,
    checklist: s.items,
  };
}

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** 'cachua-viec-20261114-1530.json' */
export function exportFileName(d: Date): string {
  return `cachua-viec-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

/* ---------- parsing / validation ---------- */

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null | undefined => (v == null ? null : isNum(v) ? v : undefined);
const strOrNull = (v: unknown): string | null | undefined => (v == null ? null : isStr(v) ? v : undefined);
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: TaskKind[] = ['daily', 'seasonal'];
const STATUSES: TaskStatus[] = ['backlog', 'todo', 'doing', 'done'];

function parseTask(r: Record<string, unknown>): TaskRec | null {
  const dueDate = strOrNull(r.dueDate);
  const estimateMin = numOrNull(r.estimateMin);
  const completedAt = numOrNull(r.completedAt);
  const archivedAt = numOrNull(r.archivedAt);
  const deletedAt = numOrNull(r.deletedAt);
  if (
    !isStr(r.id) ||
    !r.id ||
    !isStr(r.title) ||
    !KINDS.includes(r.kind as TaskKind) ||
    !STATUSES.includes(r.status as TaskStatus) ||
    !isNum(r.priority) ||
    !isNum(r.weekdays) ||
    !isNum(r.createdAt) ||
    !isNum(r.updatedAt) ||
    dueDate === undefined ||
    (dueDate != null && !DATE_KEY.test(dueDate)) ||
    estimateMin === undefined ||
    completedAt === undefined ||
    archivedAt === undefined ||
    deletedAt === undefined
  ) {
    return null;
  }
  const tagIds = Array.isArray(r.tagIds) ? r.tagIds.filter(isStr) : [];
  return {
    id: r.id,
    title: r.title,
    note: isStr(r.note) ? r.note : '',
    kind: r.kind as TaskKind,
    priority: Math.min(2, Math.max(0, Math.round(r.priority))),
    weekdays: Math.min(127, Math.max(0, Math.round(r.weekdays))),
    status: r.status as TaskStatus,
    dueDate,
    estimateMin,
    completedAt,
    archivedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt,
    tagIds: [...new Set(tagIds)],
    // manual position (Lofi Focus only): kept when valid, dropped otherwise
    ...(isNum(r.order) ? { order: r.order } : {}),
  };
}

function parseTag(r: Record<string, unknown>): TagRec | null {
  const deletedAt = numOrNull(r.deletedAt);
  if (
    !isStr(r.id) ||
    !r.id ||
    !isStr(r.name) ||
    !isStr(r.color) ||
    !isNum(r.createdAt) ||
    !isNum(r.updatedAt) ||
    deletedAt === undefined
  ) {
    return null;
  }
  return {
    id: r.id,
    name: r.name,
    color: r.color,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt,
  };
}

function parseItem(r: Record<string, unknown>): ItemRec | null {
  const doneOn = strOrNull(r.doneOn);
  const deletedAt = numOrNull(r.deletedAt);
  if (
    !isStr(r.id) ||
    !r.id ||
    !isStr(r.taskId) ||
    !isStr(r.title) ||
    !isNum(r.position) ||
    !isNum(r.createdAt) ||
    !isNum(r.updatedAt) ||
    doneOn === undefined ||
    (doneOn != null && !DATE_KEY.test(doneOn)) ||
    deletedAt === undefined
  ) {
    return null;
  }
  return {
    id: r.id,
    taskId: r.taskId,
    title: r.title,
    doneOn,
    position: r.position,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt,
  };
}

export type ParseResult =
  | {
      ok: true;
      data: Snapshot;
      exportedAt: number;
      /** records dropped because they were malformed */ dropped: number;
    }
  /** error = key i18n ('transfer.error.*'), giao diện tự dịch */
  | { ok: false; error: TransferErrorKey };

function parseList<T>(
  v: unknown,
  parse: (r: Record<string, unknown>) => T | null,
): { list: T[]; dropped: number } {
  if (!Array.isArray(v)) return { list: [], dropped: 0 };
  const list: T[] = [];
  let dropped = 0;
  for (const r of v) {
    const p = r && typeof r === 'object' ? parse(r as Record<string, unknown>) : null;
    if (p) list.push(p);
    else dropped++;
  }
  return { list, dropped };
}

export type TransferErrorKey =
  | 'transfer.error.notJson'
  | 'transfer.error.badFormat'
  | 'transfer.error.foreign'
  | 'transfer.error.noVersion'
  | 'transfer.error.newer';

/** Đọc file xuất (định dạng `cachua-todo` v1, dùng được cho cả file xuất từ app Cà Chua gốc). */
export function parseExport(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'transfer.error.notJson' };
  }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'transfer.error.badFormat' };
  const o = raw as Record<string, unknown>;
  if (o.format !== EXPORT_FORMAT) return { ok: false, error: 'transfer.error.foreign' };
  if (!isNum(o.version) || o.version < 1) return { ok: false, error: 'transfer.error.noVersion' };
  if (o.version > EXPORT_VERSION) {
    return { ok: false, error: 'transfer.error.newer' };
  }
  const tasks = parseList(o.tasks, parseTask);
  const tags = parseList(o.tags, parseTag);
  const items = parseList(o.checklist, parseItem);
  return {
    ok: true,
    data: { tasks: tasks.list, tags: tags.list, items: items.list },
    exportedAt: isNum(o.exportedAt) ? o.exportedAt : 0,
    dropped: tasks.dropped + tags.dropped + items.dropped,
  };
}

/* ---------- merge ---------- */

export interface ImportSummary {
  /** tasks */
  added: number;
  updated: number;
  deleted: number;
  /** local copy is the same or newer */
  skipped: number;
  tagsAdded: number;
  tagsUpdated: number;
  /** incoming tags merged into a local tag with the same name */
  tagsMerged: number;
  itemsAdded: number;
  itemsUpdated: number;
}

export interface ImportPlan {
  tags: { insert: TagRec[]; update: TagRec[] };
  /** tagIds already remapped to local tag ids and limited to live tags */
  tasks: { insert: TaskRec[]; update: TaskRec[] };
  items: { insert: ItemRec[]; update: ItemRec[] };
  summary: ImportSummary;
}

export function emptySummary(): ImportSummary {
  return {
    added: 0,
    updated: 0,
    deleted: 0,
    skipped: 0,
    tagsAdded: 0,
    tagsUpdated: 0,
    tagsMerged: 0,
    itemsAdded: 0,
    itemsUpdated: 0,
  };
}

/** True when importing would change nothing. */
export function isNoop(p: ImportPlan): boolean {
  return (
    p.tags.insert.length +
      p.tags.update.length +
      p.tasks.insert.length +
      p.tasks.update.length +
      p.items.insert.length +
      p.items.update.length ===
    0
  );
}

/**
 * Merge `incoming` into `local` by id. A record is taken when it is unknown locally or its
 * `updatedAt` is strictly newer (ties keep the local copy, so importing the same file twice is a
 * no-op). Deletions travel as tombstones (`deletedAt`). A new incoming tag whose name equals a
 * live local tag (ignoring case/accents) is merged into the local one instead of duplicating it.
 * Checklist items whose task exists on neither side are ignored.
 */
export function planImport(local: Snapshot, incoming: Snapshot): ImportPlan {
  const summary = emptySummary();
  const plan: ImportPlan = {
    tags: { insert: [], update: [] },
    tasks: { insert: [], update: [] },
    items: { insert: [], update: [] },
    summary,
  };

  /* tags */
  const localTags = new Map(local.tags.map((t) => [t.id, t]));
  const liveByName = new Map<string, string>();
  local.tags.filter((t) => t.deletedAt == null).forEach((t) => liveByName.set(foldVi(t.name.trim()), t.id));
  const alias = new Map<string, string>();
  const finalTag = new Map<string, TagRec>(local.tags.map((t) => [t.id, t]));
  for (const t of incoming.tags) {
    const l = localTags.get(t.id);
    if (!l) {
      const same = t.deletedAt == null ? liveByName.get(foldVi(t.name.trim())) : undefined;
      if (same) {
        alias.set(t.id, same);
        summary.tagsMerged++;
        continue;
      }
      plan.tags.insert.push(t);
      finalTag.set(t.id, t);
      if (t.deletedAt == null) {
        liveByName.set(foldVi(t.name.trim()), t.id);
        summary.tagsAdded++;
      }
    } else if (t.updatedAt > l.updatedAt) {
      plan.tags.update.push(t);
      finalTag.set(t.id, t);
      summary.tagsUpdated++;
    }
  }
  const liveTag = (id: string) => {
    const t = finalTag.get(id);
    return !!t && t.deletedAt == null;
  };
  const mapTags = (ids: string[]) => [...new Set(ids.map((id) => alias.get(id) ?? id))].filter(liveTag);

  /* tasks */
  const localTasks = new Map(local.tasks.map((t) => [t.id, t]));
  const taskIds = new Set(local.tasks.map((t) => t.id));
  for (const t of incoming.tasks) {
    const l = localTasks.get(t.id);
    const rec = { ...t, tagIds: mapTags(t.tagIds) };
    if (!l) {
      plan.tasks.insert.push(rec);
      taskIds.add(t.id);
      if (t.deletedAt == null) summary.added++;
    } else if (t.updatedAt > l.updatedAt) {
      plan.tasks.update.push(rec);
      if (t.deletedAt != null && l.deletedAt == null) summary.deleted++;
      else if (t.deletedAt == null) summary.updated++;
    } else if (t.deletedAt == null || l.deletedAt == null) {
      summary.skipped++;
    }
  }

  /* checklist items */
  const localItems = new Map(local.items.map((i) => [i.id, i]));
  for (const it of incoming.items) {
    if (!taskIds.has(it.taskId)) continue;
    const l = localItems.get(it.id);
    if (!l) {
      plan.items.insert.push(it);
      if (it.deletedAt == null) summary.itemsAdded++;
    } else if (it.updatedAt > l.updatedAt && l.taskId === it.taskId) {
      plan.items.update.push(it);
      summary.itemsUpdated++;
    }
  }
  return plan;
}
