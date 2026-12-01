/**
 * Tiny typed IndexedDB layer (no library: Dexie would cost ≈ 30 KB gzip for what is a handful of getAll / put calls).
 * Schema v1 — five object stores, every record sync-ready (string id, `updatedAt`, `deletedAt` tombstones):
 *   tasks (TaskRec, tag ids embedded) · tags · items (checklist) · checks (daily ticks, key taskId:date) · sessions
 * The app keeps everything in memory and writes each change through; reads happen once at load.
 * When IndexedDB is unavailable (some private modes) a memory fallback keeps the app working, without persistence.
 */
import type { PresetRec } from '$core/presets';
import type { ImportedSceneRec } from '$core/sceneImport';
import type { SessionRec } from '$core/sessionLogic';
import type { CheckRec } from '$core/taskOps';
import type { ItemRec, TagRec, TaskRec } from '$core/transferLogic';

import { DB_NAME, DB_VERSION, storesToCreate } from './schema';

export { DB_NAME, DB_VERSION };

export interface Store<T> {
  getAll(): Promise<T[]>;
  put(rec: T): Promise<void>;
  putMany(recs: readonly T[]): Promise<void>;
  /** Deletes one record for good (only imported scenes: they hold big files; everything else uses tombstones). */
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface Db {
  tasks: Store<TaskRec>;
  tags: Store<TagRec>;
  items: Store<ItemRec>;
  checks: Store<CheckRec>;
  sessions: Store<SessionRec>;
  presets: Store<PresetRec>;
  /** scenes imported from files on this device; the files are Blobs */
  scenes: Store<ImportedSceneRec<Blob>>;
  /** false for the memory fallback */
  persistent: boolean;
}

/** Storage-agnostic store backed by a Map: used as the fallback and by unit tests. */
export function memoryStore<T>(keyOf: (rec: T) => string): Store<T> {
  const map = new Map<string, T>();
  return {
    getAll: () => Promise.resolve([...map.values()]),
    put: (rec) => {
      map.set(keyOf(rec), rec);
      return Promise.resolve();
    },
    putMany: (recs) => {
      for (const r of recs) map.set(keyOf(r), r);
      return Promise.resolve();
    },
    remove: (id) => {
      map.delete(id);
      return Promise.resolve();
    },
    clear: () => {
      map.clear();
      return Promise.resolve();
    },
  };
}

export function memoryDb(): Db {
  const byId = <T extends { id: string }>(r: T) => r.id;
  return {
    tasks: memoryStore<TaskRec>(byId),
    tags: memoryStore<TagRec>(byId),
    items: memoryStore<ItemRec>(byId),
    checks: memoryStore<CheckRec>((r) => r.key),
    sessions: memoryStore<SessionRec>(byId),
    presets: memoryStore<PresetRec>(byId),
    scenes: memoryStore<ImportedSceneRec<Blob>>(byId),
    persistent: false,
  };
}

function idbStore<T>(db: IDBDatabase, name: string): Store<T> {
  const run = <R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | undefined): Promise<R> =>
    new Promise<R>((resolve, reject) => {
      const t = db.transaction(name, mode);
      const req = fn(t.objectStore(name));
      t.oncomplete = () => resolve(req?.result as R);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  return {
    getAll: () => run<T[]>('readonly', (s) => s.getAll()),
    put: (rec) => run<void>('readwrite', (s) => s.put(rec)),
    putMany: (recs) =>
      run<void>('readwrite', (s) => {
        for (const r of recs) s.put(r);
        return undefined;
      }),
    remove: (id) => run<void>('readwrite', (s) => s.delete(id)),
    clear: () => run<void>('readwrite', (s) => s.clear()),
  };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Migrations only ever add (see schema.ts): v1 → v2 creates `presets`, v2 → v3 `scenes`, existing stores and data are untouched.
      for (const def of storesToCreate([...db.objectStoreNames])) {
        const store = db.createObjectStore(def.name, { keyPath: def.keyPath });
        for (const ix of def.indexes ?? []) store.createIndex(ix.name, ix.keyPath);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
  });
}

export async function openDb(): Promise<Db> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no IndexedDB');
    const db = await open();
    return {
      tasks: idbStore<TaskRec>(db, 'tasks'),
      tags: idbStore<TagRec>(db, 'tags'),
      items: idbStore<ItemRec>(db, 'items'),
      checks: idbStore<CheckRec>(db, 'checks'),
      sessions: idbStore<SessionRec>(db, 'sessions'),
      presets: idbStore<PresetRec>(db, 'presets'),
      scenes: idbStore<ImportedSceneRec<Blob>>(db, 'scenes'),
      persistent: true,
    };
  } catch (err) {
    console.warn('[data] IndexedDB is unavailable; using memory only', err);
    return memoryDb();
  }
}
