/**
 * Share-code sync, client side. Pure: collecting what changed, chunking it for the wire, reading what came back, the saved
 * configuration and the retry schedule. Merging is NOT here: it is `core/backup.planBackupImport` + `applyBackupPlan`, the
 * same code path as importing a backup file. The wire protocol is in `syncProtocol.ts`.
 */
import { emptyBackup, parseBackup, type BackupData } from './backup';
import { normalizePomodoro, type PomodoroSettings } from './pomodoroSettings';
import {
  LIMITS,
  SYNC_STORES,
  SYNC_VERSION,
  normalizeSyncCode,
  type SyncChanges,
  type SyncErrorCode,
  type SyncRecord,
  type SyncRequest,
  type SyncResponse,
  type SyncStore,
} from './syncProtocol';

/** The synced preferences, as one record: the pomodoro settings and the language. */
export interface PrefsRec {
  id: 'prefs';
  updatedAt: number;
  pomodoro: PomodoroSettings;
  lang: 'vi' | 'en';
}

export const PREFS_ID = 'prefs';

export function parsePrefs(raw: unknown): PrefsRec | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.updatedAt !== 'number' || !Number.isFinite(r.updatedAt) || r.updatedAt < 0) return null;
  if (r.lang !== 'vi' && r.lang !== 'en') return null;
  return {
    id: PREFS_ID,
    updatedAt: Math.floor(r.updatedAt),
    pomodoro: normalizePomodoro(r.pomodoro),
    lang: r.lang,
  };
}

/** What to apply from the other devices' preferences: only when strictly newer than ours (an unset local one is 0). */
export const newerPrefs = (local: PrefsRec | null, remote: PrefsRec | null): PrefsRec | null =>
  remote && remote.updatedAt > (local?.updatedAt ?? 0) ? remote : null;

/* ------------------------------------------------------------- changes */

/**
 * A change is a record whose `updatedAt` is after `since` (every write in the app already stamps it). `since` is the start
 * of the last successful sync minus a safety margin (see `nextSince`), so a record is never missed and at worst sent twice,
 * which the server ignores (equal `updatedAt` is not newer).
 */
export function collectChanges(data: BackupData, prefs: PrefsRec | null, since: number): SyncChanges {
  const after = <T extends { updatedAt: number }>(list: readonly T[]): T[] =>
    list.filter((r) => r.updatedAt > since);
  const out: SyncChanges = {};
  const put = (store: SyncStore, list: readonly object[]) => {
    if (list.length > 0) out[store] = list as unknown as SyncRecord[];
  };
  put('tasks', after(data.tasks));
  put('tags', after(data.tags));
  put('items', after(data.items));
  put('checks', after(data.checks));
  put('sessions', after(data.sessions));
  put('presets', after(data.presets));
  if (prefs && prefs.updatedAt > since) put('prefs', [prefs]);
  return out;
}

export const countChanges = (c: SyncChanges): number =>
  SYNC_STORES.reduce((n, s) => n + (c[s]?.length ?? 0), 0);

/** Splits changes into requests of at most `max` records each (empty input → no requests). */
export function chunkChanges(changes: SyncChanges, max: number): SyncChanges[] {
  const chunks: SyncChanges[] = [];
  let cur: SyncChanges = {};
  let n = 0;
  for (const store of SYNC_STORES) {
    for (const rec of changes[store] ?? []) {
      (cur[store] ??= []).push(rec);
      if (++n === max) {
        chunks.push(cur);
        cur = {};
        n = 0;
      }
    }
  }
  if (n > 0) chunks.push(cur);
  return chunks;
}

export function mergeChanges(into: SyncChanges, more: SyncChanges): SyncChanges {
  const out: SyncChanges = { ...into };
  for (const store of SYNC_STORES) {
    const add = more[store];
    if (add && add.length > 0) out[store] = [...(out[store] ?? []), ...add];
  }
  return out;
}

/**
 * Turns what the server sent into data the importer understands. The records go through the same validation as a backup
 * file (malformed ones are dropped and counted), so a bad or hostile server answer cannot put bad data in the app.
 */
export function readChanges(changes: SyncChanges): {
  data: BackupData;
  prefs: PrefsRec | null;
  dropped: number;
} {
  const parsed = parseBackup(
    JSON.stringify({
      format: 'lofi-focus',
      version: 1,
      exportedAt: 0,
      tasks: changes.tasks ?? [],
      tags: changes.tags ?? [],
      checklist: changes.items ?? [],
      dailyChecks: changes.checks ?? [],
      sessions: changes.sessions ?? [],
      presets: changes.presets ?? [],
    }),
  );
  const rawPrefs = changes.prefs ?? [];
  // several prefs records can only come from a misbehaving server: take the newest valid one
  let prefs: PrefsRec | null = null;
  let badPrefs = 0;
  for (const r of rawPrefs) {
    const p = parsePrefs(r);
    if (!p) badPrefs++;
    else if (!prefs || p.updatedAt > prefs.updatedAt) prefs = p;
  }
  if (!parsed.ok) {
    const total = SYNC_STORES.reduce((n, s) => n + (changes[s]?.length ?? 0), 0);
    return { data: emptyBackup(), prefs, dropped: total + badPrefs };
  }
  return { data: parsed.data, prefs, dropped: parsed.dropped + badPrefs };
}

/* -------------------------------------------------------------- config */

/** The next `since`: when this sync started, minus a margin for clocks that differ and edits made while it ran. */
export const PUSH_MARGIN_MS = 5 * 60 * 1000;
export const nextSince = (startedAt: number): number => Math.max(0, startedAt - PUSH_MARGIN_MS);

export { SYNC_CONFIG_KEY } from './syncKey';

export interface SyncConfig {
  v: number;
  code: string;
  /** server position: everything up to it has been received */
  cursor: number;
  /** records changed after this are sent next time */
  since: number;
  /** epoch ms of the last successful sync, 0 = never */
  lastSyncAt: number;
}

export function parseSyncConfig(raw: unknown): SyncConfig | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const code = typeof r.code === 'string' ? normalizeSyncCode(r.code) : null;
  if (!code) return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return { v: SYNC_VERSION, code, cursor: n(r.cursor), since: n(r.since), lastSyncAt: n(r.lastSyncAt) };
}

/* -------------------------------------------------------------- errors */

export type SyncFailure = SyncErrorCode | 'network' | 'bad_response';

/** The i18n key for a failure. */
export const failureKey = (f: SyncFailure): string => `sync.err.${f}`;

/** Failures that retrying will not fix: stop retrying by timer, wait for the user (or the next trigger). */
export const isPermanent = (f: SyncFailure): boolean =>
  f === 'unknown_code' || f === 'bad_request' || f === 'forbidden' || f === 'too_large' || f === 'quota';

/** Retry after 30 s, then 1, 2, 4 … up to 10 minutes. */
export const retryDelayMs = (failures: number): number =>
  Math.min(10 * 60_000, 30_000 * 2 ** Math.max(0, failures - 1));

/* ----------------------------------------------------------------- run */

/** What a failed request throws; `failure` picks the message and whether retrying can help. */
export class SyncError extends Error {
  constructor(readonly failure: SyncFailure) {
    super(failure);
  }
}

export interface SyncDeps {
  now(): number;
  /** One request to the server. Must throw `SyncError` on any failure. */
  post(req: SyncRequest): Promise<SyncResponse>;
  /** The data on this device right now. */
  local(): { data: BackupData; prefs: PrefsRec | null };
  /** Merges what the server sent into this device (planBackupImport + applyBackupPlan, and the newer prefs). */
  apply(incoming: { data: BackupData; prefs: PrefsRec | null }): Promise<void>;
}

export interface SyncResult {
  config: SyncConfig;
  /** records sent / received (the server echoes our own writes back, so `received` counts those too) */
  sent: number;
  received: number;
  dropped: number;
}

const MAX_ROUNDS = 200;

/**
 * One sync: send what changed since `config.since` (in chunks), pull everything after the cursor (following `more`), merge it
 * into this device, and return the new configuration. Nothing is saved unless every step worked, so a failed run is simply
 * run again. Running it twice in a row changes nothing the second time (idempotent).
 */
export async function runSync(config: SyncConfig, deps: SyncDeps): Promise<SyncResult> {
  const startedAt = deps.now();
  const { data, prefs } = deps.local();
  const outgoing = collectChanges(data, prefs, config.since);
  const chunks = chunkChanges(outgoing, LIMITS.recordsPerRequest);
  let cursor = config.cursor;
  let incoming: SyncChanges = {};
  let rounds = 0;

  for (const changes of chunks.length > 0 ? chunks : [{} as SyncChanges]) {
    let send = changes;
    for (;;) {
      if (++rounds > MAX_ROUNDS) throw new SyncError('bad_response');
      const res = await deps.post({
        v: SYNC_VERSION,
        mode: 'sync',
        code: config.code,
        cursor,
        changes: send,
      });
      cursor = res.cursor;
      incoming = mergeChanges(incoming, res.changes);
      if (!res.more) break;
      send = {};
    }
  }

  const read = readChanges(incoming);
  await deps.apply({ data: read.data, prefs: read.prefs });
  return {
    config: { ...config, cursor, since: nextSince(startedAt), lastSyncAt: deps.now() },
    sent: countChanges(outgoing),
    received: countChanges(incoming),
    dropped: read.dropped,
  };
}
