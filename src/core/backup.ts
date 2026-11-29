/**
 * Backup / restore of everything Lofi Focus stores (tasks, tags, checklist, daily ticks, focus sessions), plus the
 * importer for files exported from the Cà Chua app (`cachua-todo` v1, handled by transferLogic). Pure.
 *
 * Import merges by id: a record is taken when it is unknown here or strictly newer (`updatedAt`); ties keep the local
 * copy, so importing the same file twice changes nothing. Deletions travel as tombstones (`deletedAt`).
 */
import { dateKey, formatClock } from './dates';
import { DEFAULT_PRESET_MIX, parsePresetRec, type PresetRec } from './presets';
import type { SessionRec } from './sessionLogic';
import type { CheckRec } from './taskOps';
import {
  EXPORT_FORMAT,
  parseExport,
  planImport,
  type ImportPlan,
  type ImportSummary,
  type ItemRec,
  type TagRec,
  type TaskRec,
  type TransferErrorKey,
} from './transferLogic';

export const BACKUP_FORMAT = 'lofi-focus';
export const BACKUP_VERSION = 1;

export interface BackupData {
  tasks: TaskRec[];
  tags: TagRec[];
  items: ItemRec[];
  checks: CheckRec[];
  sessions: SessionRec[];
  presets: PresetRec[];
}

export const emptyBackup = (): BackupData => ({
  tasks: [],
  tags: [],
  items: [],
  checks: [],
  sessions: [],
  presets: [],
});

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  counts: {
    tasks: number;
    tags: number;
    checklist: number;
    dailyChecks: number;
    sessions: number;
    presets: number;
  };
  /** informational (the pomodoro settings at export time); never applied on import */
  settings: unknown;
  tasks: TaskRec[];
  tags: TagRec[];
  checklist: ItemRec[];
  dailyChecks: CheckRec[];
  sessions: SessionRec[];
  /** mix presets (files written before presets existed simply have none) */
  presets: PresetRec[];
}

const live = <T extends { deletedAt: number | null }>(list: readonly T[]) =>
  list.filter((x) => x.deletedAt == null);

export function buildBackup(d: BackupData, now: number, settings: unknown = null): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    counts: {
      tasks: live(d.tasks).length,
      tags: live(d.tags).length,
      checklist: live(d.items).length,
      dailyChecks: d.checks.filter((c) => c.done).length,
      sessions: live(d.sessions).length,
      presets: live(d.presets).length,
    },
    settings,
    tasks: d.tasks,
    tags: d.tags,
    checklist: d.items,
    dailyChecks: d.checks,
    sessions: d.sessions,
    presets: d.presets,
  };
}

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

/** 'lofi-focus-20261120-1530.json' */
export function backupFileName(d: Date): string {
  return `lofi-focus-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

/* ---------------------------------------------------------------- parsing */

export type BackupErrorKey = TransferErrorKey | 'backup.error.foreign';

export type ParsedBackup =
  | {
      ok: true;
      /** which kind of file it was */
      kind: 'lofi' | 'cachua';
      data: BackupData;
      exportedAt: number;
      /** records dropped because they were malformed */
      dropped: number;
    }
  | { ok: false; error: BackupErrorKey };

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function parseSession(r: Record<string, unknown>): SessionRec | null {
  const deletedAt = r.deletedAt == null ? null : isNum(r.deletedAt) ? r.deletedAt : undefined;
  const taskId = r.taskId == null ? null : isStr(r.taskId) ? r.taskId : undefined;
  if (
    !isStr(r.id) ||
    !r.id ||
    taskId === undefined ||
    deletedAt === undefined ||
    !isNum(r.startedAt) ||
    !isNum(r.endedAt) ||
    !isNum(r.durationSec) ||
    r.durationSec <= 0 ||
    !isNum(r.updatedAt)
  )
    return null;
  return {
    id: r.id,
    taskId,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    durationSec: Math.round(r.durationSec),
    updatedAt: r.updatedAt,
    deletedAt,
  };
}

function parseCheck(r: Record<string, unknown>): CheckRec | null {
  if (
    !isStr(r.taskId) ||
    !r.taskId ||
    !isStr(r.date) ||
    !DATE_KEY.test(r.date) ||
    typeof r.done !== 'boolean' ||
    !isNum(r.updatedAt)
  )
    return null;
  return {
    key: `${r.taskId}:${r.date}`,
    taskId: r.taskId,
    date: r.date,
    done: r.done,
    updatedAt: r.updatedAt,
  };
}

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

/** Reads a Lofi Focus backup (`lofi-focus` v1) or a Cà Chua list export (`cachua-todo` v1). Never throws. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'transfer.error.notJson' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { ok: false, error: 'transfer.error.badFormat' };
  const o = raw as Record<string, unknown>;

  if (o.format === EXPORT_FORMAT) {
    const r = parseExport(text);
    if (!r.ok) return r;
    return {
      ok: true,
      kind: 'cachua',
      data: { ...emptyBackup(), ...r.data, checks: [], sessions: [] },
      exportedAt: r.exportedAt,
      dropped: r.dropped,
    };
  }

  if (o.format !== BACKUP_FORMAT) return { ok: false, error: 'backup.error.foreign' };
  if (!isNum(o.version) || o.version < 1) return { ok: false, error: 'transfer.error.noVersion' };
  if (o.version > BACKUP_VERSION) return { ok: false, error: 'transfer.error.newer' };

  // the task / tag / checklist records have the same shape as in the Cà Chua file: reuse its validation
  const todo = parseExport(
    JSON.stringify({
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: o.exportedAt,
      tasks: o.tasks,
      tags: o.tags,
      checklist: o.checklist,
    }),
  );
  if (!todo.ok) return todo;
  const sessions = parseList(o.sessions, parseSession);
  const checks = parseList(o.dailyChecks, parseCheck);
  const presets = parseList(o.presets, (r) => parsePresetRec(r, null, DEFAULT_PRESET_MIX));
  return {
    ok: true,
    kind: 'lofi',
    data: { ...todo.data, checks: checks.list, sessions: sessions.list, presets: presets.list },
    exportedAt: isNum(o.exportedAt) ? o.exportedAt : 0,
    dropped: todo.dropped + sessions.dropped + checks.dropped + presets.dropped,
  };
}

/* ---------------------------------------------------------------- merge */

function mergeById<T>(
  local: readonly T[],
  incoming: readonly T[],
  keyOf: (r: T) => string,
  stampOf: (r: T) => number,
): { insert: T[]; update: T[] } {
  const final = new Map(local.map((r) => [keyOf(r), r]));
  const inserted = new Set<string>();
  const updated = new Set<string>();
  for (const rec of incoming) {
    const k = keyOf(rec);
    const cur = final.get(k);
    if (!cur) {
      final.set(k, rec);
      inserted.add(k);
    } else if (stampOf(rec) > stampOf(cur)) {
      final.set(k, rec);
      if (!inserted.has(k)) updated.add(k);
    }
  }
  return {
    insert: [...inserted].map((k) => final.get(k)!),
    update: [...updated].map((k) => final.get(k)!),
  };
}

export interface BackupSummary extends ImportSummary {
  sessionsAdded: number;
  sessionsUpdated: number;
  checksAdded: number;
  checksUpdated: number;
  presetsAdded: number;
  presetsUpdated: number;
}

export interface BackupPlan {
  todo: ImportPlan;
  sessions: { insert: SessionRec[]; update: SessionRec[] };
  checks: { insert: CheckRec[]; update: CheckRec[] };
  presets: { insert: PresetRec[]; update: PresetRec[] };
  summary: BackupSummary;
}

/**
 * "Restore what I deleted": a live incoming record that meets a local tombstone would normally lose (the deletion is
 * newer). This stamps such records with a fresh `updatedAt` so the restore wins here, and later in a sync as well.
 */
export function reviveOverTombstones(local: BackupData, incoming: BackupData, now: number): BackupData {
  const revive = <T extends { id: string; deletedAt: number | null; updatedAt: number }>(
    localList: readonly T[],
    list: readonly T[],
  ): T[] => {
    const dead = new Map(localList.filter((r) => r.deletedAt != null).map((r) => [r.id, r]));
    return list.map((r) => {
      const t = dead.get(r.id);
      return t && r.deletedAt == null ? { ...r, updatedAt: Math.max(now, t.updatedAt + 1) } : r;
    });
  };
  return {
    ...incoming,
    tasks: revive(local.tasks, incoming.tasks),
    tags: revive(local.tags, incoming.tags),
    items: revive(local.items, incoming.items),
    sessions: revive(local.sessions, incoming.sessions),
    presets: revive(local.presets, incoming.presets),
  };
}

export function planBackupImport(local: BackupData, incoming: BackupData): BackupPlan {
  const todo = planImport(
    { tasks: local.tasks, tags: local.tags, items: local.items },
    { tasks: incoming.tasks, tags: incoming.tags, items: incoming.items },
  );
  const sessions = mergeById(
    local.sessions,
    incoming.sessions,
    (s) => s.id,
    (s) => s.updatedAt,
  );
  const checks = mergeById(
    local.checks,
    incoming.checks,
    (c) => c.key,
    (c) => c.updatedAt,
  );
  const presets = mergeById(
    local.presets,
    incoming.presets,
    (p) => p.id,
    (p) => p.updatedAt,
  );
  return {
    todo,
    sessions,
    checks,
    presets,
    summary: {
      ...todo.summary,
      sessionsAdded: live(sessions.insert).length,
      sessionsUpdated: sessions.update.length,
      checksAdded: checks.insert.filter((c) => c.done).length,
      checksUpdated: checks.update.length,
      presetsAdded: live(presets.insert).length,
      presetsUpdated: presets.update.length,
    },
  };
}

/** True when applying the plan would change nothing. */
export function isBackupNoop(p: BackupPlan): boolean {
  return (
    p.todo.tags.insert.length +
      p.todo.tags.update.length +
      p.todo.tasks.insert.length +
      p.todo.tasks.update.length +
      p.todo.items.insert.length +
      p.todo.items.update.length +
      p.sessions.insert.length +
      p.sessions.update.length +
      p.checks.insert.length +
      p.checks.update.length +
      p.presets.insert.length +
      p.presets.update.length ===
    0
  );
}

function upsertAll<T>(list: readonly T[], recs: readonly T[], keyOf: (r: T) => string): T[] {
  if (recs.length === 0) return list as T[];
  const m = new Map(list.map((r) => [keyOf(r), r]));
  for (const r of recs) m.set(keyOf(r), r);
  return [...m.values()];
}

/** The data as it is after the plan was applied. */
export function applyBackupPlan(local: BackupData, p: BackupPlan): BackupData {
  const id = (r: { id: string }) => r.id;
  return {
    tasks: upsertAll(upsertAll(local.tasks, p.todo.tasks.insert, id), p.todo.tasks.update, id),
    tags: upsertAll(upsertAll(local.tags, p.todo.tags.insert, id), p.todo.tags.update, id),
    items: upsertAll(upsertAll(local.items, p.todo.items.insert, id), p.todo.items.update, id),
    sessions: upsertAll(upsertAll(local.sessions, p.sessions.insert, id), p.sessions.update, id),
    checks: upsertAll(
      upsertAll(local.checks, p.checks.insert, (c) => c.key),
      p.checks.update,
      (c) => c.key,
    ),
    presets: upsertAll(upsertAll(local.presets, p.presets.insert, id), p.presets.update, id),
  };
}

/* ---------------------------------------------------------------- CSV */

/** Quotes a CSV field; a leading = + - @ is defused so a spreadsheet never runs a task title as a formula. */
export function csvField(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Focus sessions as CSV (UTF-8 with BOM so Excel reads Vietnamese), oldest first. Deleted sessions are left out. */
export function sessionsToCsv(
  sessions: readonly SessionRec[],
  titleOf: (taskId: string | null) => string,
): string {
  const rows = live(sessions)
    .sort((a, b) => a.endedAt - b.endedAt)
    .map((s) =>
      [
        dateKey(new Date(s.endedAt)),
        formatClock(s.startedAt),
        formatClock(s.endedAt),
        Math.round((s.durationSec / 60) * 10) / 10,
        titleOf(s.taskId),
        s.taskId ?? '',
        s.id,
      ]
        .map(csvField)
        .join(','),
    );
  return '﻿' + ['date,start,end,minutes,task,task_id,session_id', ...rows].join('\r\n') + '\r\n';
}
