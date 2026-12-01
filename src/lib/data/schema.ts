/**
 * The IndexedDB schema as data, so the upgrade logic is testable without a browser.
 * Migrations only ever ADD stores / indexes (never rewrite or drop): v1 = the five Phase 3 stores, v2 = `presets`, v3 = `scenes` (scenes imported from files on the device, with the files themselves).
 */

export const DB_NAME = 'lofi-focus';
export const DB_VERSION = 3;

export interface StoreDef {
  name: string;
  keyPath: string;
  /** schema version that introduced the store */
  since: number;
  indexes?: { name: string; keyPath: string }[];
}

export const STORES: readonly StoreDef[] = [
  { name: 'tasks', keyPath: 'id', since: 1 },
  { name: 'tags', keyPath: 'id', since: 1 },
  { name: 'items', keyPath: 'id', since: 1, indexes: [{ name: 'taskId', keyPath: 'taskId' }] },
  { name: 'checks', keyPath: 'key', since: 1 },
  {
    name: 'sessions',
    keyPath: 'id',
    since: 1,
    indexes: [
      { name: 'endedAt', keyPath: 'endedAt' },
      { name: 'taskId', keyPath: 'taskId' },
    ],
  },
  { name: 'presets', keyPath: 'id', since: 2 },
  { name: 'scenes', keyPath: 'id', since: 3 },
];

/** Stores that must be created when upgrading a database that currently has `existing` object stores. */
export function storesToCreate(existing: readonly string[]): StoreDef[] {
  const have = new Set(existing);
  return STORES.filter((s) => !have.has(s.name));
}
