import { newId } from '$core/ids';
import { diffChecklist, toggledDoneOn, type ChecklistDraftItem } from '$core/checklistLogic';
import { tasksToAutoArchive } from '$core/archiveLogic';
import type { BackupData, BackupPlan } from '$core/backup'; // the logic itself is loaded on demand (see planImport)
import { buildSessionRec, liveSessions, toRows, totalsByTask, type SessionRec } from '$core/sessionLogic';
import {
  newPreset,
  renamePreset,
  restorePreset,
  softDeletePreset,
  type PresetMix,
  type PresetRec,
} from '$core/presets';
import type { SessionDraft } from '$core/timerMachine';
import {
  archiveTask,
  bulkChange,
  checkKey,
  checksOn,
  deleteTag,
  itemsOf,
  newTag,
  newTask,
  patchTask,
  recolorTag,
  renameTag,
  restoreTask,
  revertTo,
  setCheck,
  setOrder,
  softDeleteTask,
  toItemRecs,
  toggleCheck,
  unarchiveTask,
  type BulkAction,
  type CheckRec,
  type TaskInput,
} from '$core/taskOps';
import { toDraft } from '$core/checklistLogic';
import { foldVi } from '$core/text';
import type { TaskStatus } from '$core/taskLogic';
import { activeTasks, archivedTasks, reuseTask } from '$core/todoView';
import type { ItemRec, TagRec, TaskRec } from '$core/transferLogic';
import { openDb, type Db } from './db';
import { today } from './today.svelte';

/** Replace-or-append by key, returning a new array (the lists are `$state.raw`, so they must be replaced). */
function upsert<T>(list: readonly T[], rec: T, keyOf: (r: T) => string): T[] {
  const k = keyOf(rec);
  const i = list.findIndex((r) => keyOf(r) === k);
  if (i < 0) return [...list, rec];
  const out = [...list];
  out[i] = rec;
  return out;
}

function upsertMany<T>(list: readonly T[], recs: readonly T[], keyOf: (r: T) => string): T[] {
  let out = list as T[];
  for (const r of recs) out = upsert(out, r, keyOf);
  return out;
}

const byId = (r: { id: string }) => r.id;

/**
 * Tasks, tags, checklist items, daily ticks and focus sessions. Loaded once (lazily) from IndexedDB into memory;
 * every change updates the in-memory list first and then writes through, so the UI never waits for the disk.
 */
class DataStore {
  /** true once the first load finished (also true when the memory fallback is used) */
  ready = $state(false);
  /** false when IndexedDB was unavailable: data lives in memory only */
  persistent = $state(true);

  tasks = $state.raw<TaskRec[]>([]);
  tags = $state.raw<TagRec[]>([]);
  items = $state.raw<ItemRec[]>([]);
  checks = $state.raw<CheckRec[]>([]);
  sessions = $state.raw<SessionRec[]>([]);
  presets = $state.raw<PresetRec[]>([]);

  active: TaskRec[] = $derived(activeTasks(this.tasks));
  archived: TaskRec[] = $derived(archivedTasks(this.tasks));
  liveTags: TagRec[] = $derived(this.tags.filter((t) => t.deletedAt == null));
  tagById: Record<string, TagRec> = $derived(Object.fromEntries(this.liveTags.map((t) => [t.id, t])));
  liveSessionList: SessionRec[] = $derived(liveSessions(this.sessions));
  /** presets in the order they were saved */
  livePresets: PresetRec[] = $derived(
    this.presets.filter((p) => p.deletedAt == null).sort((a, b) => a.createdAt - b.createdAt),
  );
  /** ticked daily tasks for today */
  todayChecks: Record<string, true> = $derived(checksOn(this.checks, today.key));
  /** sessions / focus time per task (today and overall) */
  totals = $derived(totalsByTask(this.sessions, today.key));
  /** live sessions in the shape the statistics functions take */
  sessionRows = $derived(toRows(this.liveSessionList));
  /** task id → tag ids (live tags only), for every task including deleted / archived ones, for the "by tag" stats */
  taskTags: Record<string, string[]> = $derived(
    Object.fromEntries(this.tasks.map((t) => [t.id, t.tagIds.filter((id) => this.tagById[id])])),
  );

  private db: Db | null = null;
  private loading: Promise<void> | null = null;
  private storageAsked = false;

  /** Opens the database and loads everything. Safe to call many times; resolves when data is ready. */
  load(): Promise<void> {
    this.loading ??= (async () => {
      const db = await openDb();
      const [tasks, tags, items, checks, sessions, presets] = await Promise.all([
        db.tasks.getAll(),
        db.tags.getAll(),
        db.items.getAll(),
        db.checks.getAll(),
        db.sessions.getAll(),
        db.presets.getAll(),
      ]);
      // anything written while loading (e.g. a session recorded at start-up) is kept
      this.db = db;
      this.tasks = upsertMany(tasks, this.tasks, byId);
      this.tags = upsertMany(tags, this.tags, byId);
      this.items = upsertMany(items, this.items, byId);
      this.checks = upsertMany(checks, this.checks, (r) => r.key);
      this.sessions = upsertMany(sessions, this.sessions, byId);
      this.presets = upsertMany(presets, this.presets, byId);
      this.persistent = db.persistent;
      this.ready = true;
    })();
    return this.loading;
  }

  private async write<T>(pick: (db: Db) => { put(r: T): Promise<void> }, rec: T): Promise<void> {
    await this.load();
    try {
      await pick(this.db!).put($state.snapshot(rec) as T);
    } catch (err) {
      console.warn('[data] write failed', err);
    }
  }

  private async writeMany<T>(
    pick: (db: Db) => { putMany(r: readonly T[]): Promise<void> },
    recs: T[],
  ): Promise<void> {
    if (recs.length === 0) return;
    await this.load();
    try {
      await pick(this.db!).putMany($state.snapshot(recs) as T[]);
    } catch (err) {
      console.warn('[data] write failed', err);
    }
  }

  /** Ask the browser once to keep our data when storage runs low. */
  private persistOnce(): void {
    if (this.storageAsked) return;
    this.storageAsked = true;
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  /* ---------------- tasks ---------------- */

  task(id: string | null): TaskRec | null {
    return id ? (this.active.find((t) => t.id === id) ?? null) : null;
  }

  private putTask(rec: TaskRec): void {
    this.tasks = upsert(this.tasks, rec, byId);
    void this.write((d) => d.tasks, rec);
  }

  addTask(input: TaskInput): TaskRec | null {
    const t = newTask(input, Date.now(), newId());
    if (t) this.putTask(t);
    return t;
  }

  updateTask(id: string, patch: Partial<TaskInput>): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) this.putTask(patchTask(t, patch, Date.now()));
  }

  /** Soft delete; returns a function that undoes it. */
  deleteTask(id: string): (() => void) | null {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return null;
    this.putTask(softDeleteTask(t, Date.now()));
    return () => this.restoreTask(id);
  }

  restoreTask(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) this.putTask(restoreTask(t, Date.now()));
  }

  archive(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) this.putTask(archiveTask(t, Date.now()));
  }

  unarchive(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (t) this.putTask(unarchiveTask(t, Date.now()));
  }

  /** "Reuse": a fresh copy of an archived task and its checklist. Returns the copy. */
  reuse(id: string): TaskRec | null {
    const src = this.tasks.find((x) => x.id === id);
    if (!src) return null;
    const { task, items } = reuseTask(src, itemsOf(this.items, id), Date.now(), newId);
    this.putTask(task);
    this.items = upsertMany(this.items, items, byId);
    void this.writeMany((d) => d.items, items);
    return task;
  }

  /** Archives done seasonal tasks older than `days` (0 = off). Returns how many were archived. */
  autoArchive(days: number): number {
    const due = tasksToAutoArchive(this.active, today.key, days);
    if (due.length === 0) return 0;
    const now = Date.now();
    const next = due.map((t) => archiveTask(t as TaskRec, now));
    this.tasks = upsertMany(this.tasks, next, byId);
    void this.writeMany((d) => d.tasks, next);
    return next.length;
  }

  /** Several task records at once (memory first, then one write). */
  private putTasks(recs: TaskRec[]): void {
    if (recs.length === 0) return;
    this.tasks = upsertMany(this.tasks, recs, byId);
    void this.writeMany((d) => d.tasks, recs);
  }

  /** Puts back earlier versions of tasks (an undo), stamped now so the undo also wins in a sync. */
  revertTasks(prev: readonly TaskRec[]): void {
    this.putTasks(revertTo(prev, Date.now()));
  }

  /**
   * A drag on the board or in a list: optional new column (`status`) and the new manual position keys from
   * `core/taskOrder.reorderKeys`. Returns the undo.
   */
  moveTask(id: string, status: TaskStatus | null, keys: Record<string, number>): () => void {
    const now = Date.now();
    const touched = new Set([...Object.keys(keys), ...(status ? [id] : [])]);
    const prev = this.tasks.filter((t) => touched.has(t.id));
    const next = prev.map((t) => {
      let r = t;
      if (t.id === id && status && t.status !== status) r = patchTask(r, { status }, now);
      const k = keys[t.id];
      if (k != null) r = setOrder(r, k, now);
      return r;
    });
    this.putTasks(next);
    return () => this.revertTasks(prev);
  }

  /** An action on the selected tasks; returns how many changed and the undo. */
  bulk(ids: readonly string[], action: BulkAction): { count: number; undo: () => void } {
    const next = bulkChange(this.tasks, ids, action, Date.now());
    const changed = new Set(next.map((t) => t.id));
    const prev = this.tasks.filter((t) => changed.has(t.id));
    this.putTasks(next);
    return { count: next.length, undo: () => this.revertTasks(prev) };
  }

  /** "Mark done" for the selected tasks: seasonal → Đã xong, daily → ticked today. Returns the count and the undo. */
  markDoneMany(ids: readonly string[]): { count: number; undo: () => void } {
    const st = this.bulk(ids, { type: 'status', status: 'done' });
    const now = Date.now();
    const daily = this.tasks.filter(
      (t) => ids.includes(t.id) && t.kind === 'daily' && t.deletedAt == null && !this.todayChecks[t.id],
    );
    const prevChecks = daily.map((t) => this.checks.find((c) => c.key === checkKey(t.id, today.key)));
    const recs = daily.map((t) => setCheck(t.id, today.key, true, now));
    this.checks = upsertMany(this.checks, recs, (r) => r.key);
    void this.writeMany((d) => d.checks, recs);
    return {
      count: st.count + recs.length,
      undo: () => {
        st.undo();
        const t2 = Date.now();
        const back = daily.map((t, i) =>
          prevChecks[i] ? { ...prevChecks[i]!, updatedAt: t2 } : setCheck(t.id, today.key, false, t2),
        );
        this.checks = upsertMany(this.checks, back, (r) => r.key);
        void this.writeMany((d) => d.checks, back);
      },
    };
  }

  /** The task and its checklist as they are now (the details pane keeps this to undo its auto-saved edits). */
  snapshot(id: string): { task: TaskRec; items: ItemRec[] } | null {
    const task = this.tasks.find((t) => t.id === id);
    return task ? { task, items: this.itemsOf(id) } : null;
  }

  /** Puts a task and its checklist back as they were in `snap`. */
  restoreSnapshot(snap: { task: TaskRec; items: ItemRec[] }): void {
    this.revertTasks([snap.task]);
    this.saveChecklist(snap.task.id, toDraft(snap.items));
  }

  /** Daily task: tick / untick for today. Seasonal task: done ⇄ todo. */
  toggleDone(id: string): void {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    if (t.kind === 'daily') {
      const key = checkKey(id, today.key);
      const rec = toggleCheck(
        this.checks.find((c) => c.key === key),
        id,
        today.key,
        Date.now(),
      );
      this.checks = upsert(this.checks, rec, (r) => r.key);
      void this.write((d) => d.checks, rec);
    } else {
      this.putTask(patchTask(t, { status: t.status === 'done' ? 'todo' : 'done' }, Date.now()));
    }
  }

  /* ---------------- tags ---------------- */

  addTag(name: string): TagRec | null {
    const tag = newTag(name, this.liveTags, Date.now(), newId());
    if (!tag) return null;
    this.tags = upsert(this.tags, tag, byId);
    void this.write((d) => d.tags, tag);
    return tag;
  }

  /** The live tag with this name (accents and case ignored). */
  tagByName(name: string): TagRec | null {
    const key = foldVi(name.trim());
    return this.liveTags.find((t) => foldVi(t.name) === key) ?? null;
  }

  /** Ids of the tags with these names, creating the missing ones (quick-add `#tag`). */
  ensureTags(names: readonly string[]): string[] {
    const ids: string[] = [];
    for (const n of names) {
      const tag = this.tagByName(n) ?? this.addTag(n);
      if (tag && !ids.includes(tag.id)) ids.push(tag.id);
    }
    return ids;
  }

  private putTag(rec: TagRec): void {
    this.tags = upsert(this.tags, rec, byId);
    void this.write((d) => d.tags, rec);
  }

  updateTag(id: string, patch: { name?: string; color?: string }): void {
    const tag = this.tags.find((t) => t.id === id);
    if (!tag) return;
    const now = Date.now();
    let next = tag;
    if (patch.name !== undefined) next = renameTag(next, patch.name, now);
    if (patch.color !== undefined) next = recolorTag(next, patch.color, now);
    if (next !== tag) this.putTag(next);
  }

  /** Deletes a tag (and takes it off every task); returns the undo. */
  removeTag(id: string): (() => void) | null {
    const tag = this.tags.find((t) => t.id === id);
    if (!tag) return null;
    const prevTasks = this.tasks.filter((t) => t.deletedAt == null && t.tagIds.includes(id));
    const res = deleteTag(tag, this.tasks, Date.now());
    this.putTag(res.tag);
    this.putTasks(res.tasks);
    return () => {
      const now = Date.now();
      this.putTag({ ...tag, deletedAt: null, updatedAt: now });
      this.revertTasks(prevTasks);
    };
  }

  /* ---------------- checklist ---------------- */

  itemsOf(taskId: string): ItemRec[] {
    return itemsOf(this.items, taskId).sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  }

  saveChecklist(taskId: string, draft: ChecklistDraftItem[]): void {
    const saved = this.itemsOf(taskId);
    const recs = toItemRecs(saved, taskId, diffChecklist(saved, draft), Date.now());
    this.items = upsertMany(this.items, recs, byId);
    void this.writeMany((d) => d.items, recs);
  }

  toggleItem(taskId: string, itemId: string): void {
    const t = this.tasks.find((x) => x.id === taskId);
    const it = this.items.find((x) => x.id === itemId);
    if (!t || !it) return;
    const rec: ItemRec = { ...it, doneOn: toggledDoneOn(it, t.kind, today.key), updatedAt: Date.now() };
    this.items = upsert(this.items, rec, byId);
    void this.write((d) => d.items, rec);
  }

  /* ---------------- sessions ---------------- */

  /** Records a completed focus phase. Waits for the database, so it is safe to call at start-up. */
  recordSession(draft: SessionDraft, taskId: string | null): SessionRec {
    const rec = buildSessionRec(draft, taskId, Date.now(), newId());
    this.sessions = upsert(this.sessions, rec, byId);
    void this.write((d) => d.sessions, rec).then(() => this.persistOnce());
    return rec;
  }
  /* ---------------- presets ---------------- */

  private putPreset(rec: PresetRec): void {
    this.presets = upsert(this.presets, rec, byId);
    void this.write((d) => d.presets, rec);
  }

  addPreset(name: string, mix: PresetMix): PresetRec | null {
    const p = newPreset(name, mix, Date.now(), newId());
    if (p) this.putPreset(p);
    return p;
  }

  renamePreset(id: string, name: string): void {
    const p = this.presets.find((x) => x.id === id);
    if (!p) return;
    const next = renamePreset(p, name, Date.now());
    if (next !== p) this.putPreset(next);
  }

  /** Soft delete; returns the undo. */
  deletePreset(id: string): (() => void) | null {
    const p = this.presets.find((x) => x.id === id);
    if (!p || p.deletedAt != null) return null;
    this.putPreset(softDeletePreset(p, Date.now()));
    return () => this.restorePreset(id);
  }

  restorePreset(id: string): void {
    const p = this.presets.find((x) => x.id === id);
    if (p) this.putPreset(restorePreset(p, Date.now()));
  }

  /** Name of a task whatever its state (deleted and archived tasks keep their name in history and stats). */
  taskTitle(id: string | null): string | null {
    return id ? (this.tasks.find((t) => t.id === id)?.title ?? null) : null;
  }

  /** Soft-deletes one session (a mis-recorded one); returns a function that undoes it. */
  deleteSession(id: string): (() => void) | null {
    const s = this.sessions.find((x) => x.id === id);
    if (!s || s.deletedAt != null) return null;
    const now = Date.now();
    this.putSession({ ...s, deletedAt: now, updatedAt: now });
    return () => this.restoreSession(id);
  }

  restoreSession(id: string): void {
    const s = this.sessions.find((x) => x.id === id);
    if (s) this.putSession({ ...s, deletedAt: null, updatedAt: Date.now() });
  }

  private putSession(rec: SessionRec): void {
    this.sessions = upsert(this.sessions, rec, byId);
    void this.write((d) => d.sessions, rec);
  }

  /** "Delete all history": every live session becomes a tombstone (tasks are untouched). Returns how many. */
  clearHistory(): number {
    const now = Date.now();
    const gone = this.sessions
      .filter((s) => s.deletedAt == null)
      .map((s) => ({ ...s, deletedAt: now, updatedAt: now }));
    this.sessions = upsertMany(this.sessions, gone, byId);
    void this.writeMany((d) => d.sessions, gone);
    return gone.length;
  }

  /* ---------------- backup ---------------- */

  /** Everything, tombstones included, for an export. */
  backupData(): BackupData {
    return {
      tasks: this.tasks,
      tags: this.tags,
      items: this.items,
      checks: this.checks,
      sessions: this.sessions,
      presets: this.presets,
    };
  }

  /** What importing `incoming` would change (nothing is written). Makes sure the stored data is loaded first. */
  async planImport(incoming: BackupData, restoreDeleted = false): Promise<BackupPlan> {
    await this.load();
    const { planBackupImport, reviveOverTombstones } = await import('$core/backup');
    const local = this.backupData();
    return planBackupImport(
      local,
      restoreDeleted ? reviveOverTombstones(local, incoming, Date.now()) : incoming,
    );
  }

  /** Applies a plan from `planImport`: memory first, then the database. */
  async applyImport(plan: BackupPlan): Promise<void> {
    await this.load();
    const { applyBackupPlan } = await import('$core/backup');
    const next = applyBackupPlan(this.backupData(), plan);
    this.tasks = next.tasks;
    this.tags = next.tags;
    this.items = next.items;
    this.checks = next.checks;
    this.sessions = next.sessions;
    this.presets = next.presets;
    await Promise.all([
      this.writeMany((d) => d.tasks, [...plan.todo.tasks.insert, ...plan.todo.tasks.update]),
      this.writeMany((d) => d.tags, [...plan.todo.tags.insert, ...plan.todo.tags.update]),
      this.writeMany((d) => d.items, [...plan.todo.items.insert, ...plan.todo.items.update]),
      this.writeMany((d) => d.checks, [...plan.checks.insert, ...plan.checks.update]),
      this.writeMany((d) => d.sessions, [...plan.sessions.insert, ...plan.sessions.update]),
      this.writeMany((d) => d.presets, [...plan.presets.insert, ...plan.presets.update]),
    ]);
  }
}

export const data = new DataStore();
