import { untrack } from 'svelte';
import { isBackupNoop } from '$core/backup';
import { DEFAULT_POMODORO } from '$core/pomodoroSettings';
import {
  SYNC_CONFIG_KEY,
  SyncError,
  isPermanent,
  newerPrefs,
  parseSyncConfig,
  retryDelayMs,
  runSync,
  type PrefsRec,
  type SyncConfig,
  type SyncDeps,
  type SyncFailure,
} from '$core/sync';
import {
  CODE_BYTES,
  ERROR_STATUS,
  SYNC_VERSION,
  extractSyncCode,
  generateSyncCode,
  normalizeSyncCode,
  parseResponse,
  syncHash,
  type SyncErrorCode,
  type SyncRequest,
  type SyncResponse,
} from '$core/syncProtocol';
import { data } from '../data/data.svelte';
import { prefsAt, touchPrefs } from '../data/prefsMeta';
import { settings } from '../data/settings.svelte';
import { readJsonObject, writeStorage } from '../data/storage';
import { i18n, t } from '../i18n/index.svelte';
import { panels } from '../layout/panels.svelte';
import { todoUi } from '../todo/todo.svelte';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error' | 'offline';

const ENDPOINT = '/api/sync';
/** wait this long after the last change before syncing, so typing / ticking in a row is one request */
const DEBOUNCE_MS = 4_000;
/** coming back to the tab syncs if the last sync is older than this */
const STALE_MS = 30_000;

async function post(req: SyncRequest): Promise<SyncResponse> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      cache: 'no-store',
    });
  } catch {
    throw new SyncError('network');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON (for example the dev server answering with the page): handled below */
  }
  if (!res.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    const known = typeof code === 'string' && code in ERROR_STATUS;
    throw new SyncError(known ? (code as SyncErrorCode) : res.status >= 500 ? 'server' : 'bad_response');
  }
  const parsed = parseResponse(body);
  if (!parsed) throw new SyncError('bad_response');
  return parsed;
}

/**
 * Share-code sync. The code is the only credential. Syncing = send what changed, pull what others changed, merge with the
 * same pure code as a backup import (`core/sync.runSync`), save the new position. Never required: with no code nothing here
 * runs (this module is only loaded when a code exists or the Sync screen is opened).
 */
class Sync {
  config = $state.raw<SyncConfig | null>(parseSyncConfig(readJsonObject(SYNC_CONFIG_KEY)));
  status = $state<SyncStatus>('off');
  failure = $state<SyncFailure | null>(null);
  /** records from the server that were malformed and dropped in the last sync */
  dropped = $state(0);
  /** a code that arrived by link (#sync=…), waiting for the user to confirm */
  pendingCode = $state<string | null>(null);

  lastSyncAt = $derived(this.config?.lastSyncAt ?? 0);

  private started = false;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;

  constructor() {
    this.status = this.config ? 'idle' : 'off';
  }

  /** Called once at start-up when a code is saved. */
  start(): void {
    if (this.started || !this.config) return;
    this.started = true;
    window.addEventListener('online', () => this.schedule(0));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.lastSyncAt > STALE_MS)
        this.schedule(500);
    });
    // any change to the synced data (a record added, edited or deleted replaces a list) or preferences → sync soon
    $effect.root(() => {
      $effect(() => {
        void [data.tasks, data.tags, data.items, data.checks, data.sessions, data.presets];
        void $state.snapshot(settings.pomodoro);
        void i18n.lang;
        untrack(() => {
          if (this.config && data.ready) this.schedule(DEBOUNCE_MS);
        });
      });
    });
    void data.load();
    this.schedule(1_000);
  }

  /* ------------------------------------------------------------ links */

  /** `#sync=CODE`: remember the code (it is only used after the user confirms) and clean the address bar. */
  initFromHash(): void {
    const raw = extractSyncCode(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    this.pendingCode = raw ? normalizeSyncCode(raw) : null;
    if (!this.pendingCode) todoUi.notify(t('sync.linkInvalid'));
  }

  /** Right after the start tap: show the Sync screen so the person can confirm joining. */
  openPending(): void {
    if (this.config) {
      this.pendingCode = null;
      todoUi.notify(t('sync.alreadyOn'));
    } else if (this.pendingCode) {
      panels.openSettings('sync');
    }
  }

  link(): string {
    return this.config ? `${location.origin}${location.pathname}${syncHash(this.config.code)}` : '';
  }

  /* ----------------------------------------------------------- set up */

  /** New code on this device; its current data becomes the first copy on the server. */
  async create(): Promise<boolean> {
    const code = generateSyncCode(crypto.getRandomValues(new Uint8Array(CODE_BYTES)));
    try {
      await post({ v: SYNC_VERSION, mode: 'create', code, cursor: 0, changes: {} });
    } catch (err) {
      this.fail(err);
      return false;
    }
    // preferences changed before sync existed have no change time yet: stamp them so they are shared too
    if (
      prefsAt() === 0 &&
      (i18n.lang !== 'vi' ||
        JSON.stringify($state.snapshot(settings.pomodoro)) !== JSON.stringify(DEFAULT_POMODORO))
    )
      touchPrefs();
    return this.begin(code);
  }

  /** Join an existing code (typed, pasted or from a link). Returns false and sets `failure` when it did not work. */
  async join(input: string): Promise<boolean> {
    const code = normalizeSyncCode(input);
    if (!code) {
      this.failure = 'bad_request';
      this.status = 'error';
      return false;
    }
    return this.begin(code);
  }

  private async begin(code: string): Promise<boolean> {
    this.save({ v: SYNC_VERSION, code, cursor: 0, since: 0, lastSyncAt: 0 });
    this.pendingCode = null;
    this.failure = null;
    await this.syncNow();
    if (this.failure === 'unknown_code') {
      this.forget(); // a mistyped code: do not stay attached to a space that does not exist
      this.failure = 'unknown_code';
      this.status = 'error';
      return false;
    }
    this.start();
    return this.status !== 'error';
  }

  /** Stop syncing on this device. The data stays here and on the server. */
  disable(): void {
    this.forget();
  }

  /** Stop syncing and delete this code's data on the server (the data on this device stays). */
  async erase(): Promise<boolean> {
    const cfg = this.config;
    if (!cfg) return true;
    try {
      await post({ v: SYNC_VERSION, mode: 'erase', code: cfg.code, cursor: 0, changes: {} });
    } catch (err) {
      if (!(err instanceof SyncError && err.failure === 'unknown_code')) {
        this.fail(err);
        return false;
      }
    }
    this.forget();
    return true;
  }

  private forget(): void {
    clearTimeout(this.timer);
    this.config = null;
    try {
      localStorage.removeItem(SYNC_CONFIG_KEY);
    } catch {
      /* ignore */
    }
    this.status = 'off';
    this.failure = null;
    this.failures = 0;
    this.dropped = 0;
  }

  private save(cfg: SyncConfig): void {
    this.config = cfg;
    writeStorage(SYNC_CONFIG_KEY, JSON.stringify(cfg));
  }

  /* ------------------------------------------------------------- sync */

  /** Sync after `ms` (replacing a sync that was already planned). */
  schedule(ms: number): void {
    if (!this.config) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), ms);
  }

  /** Sync now. If one is running, another follows it (changes made meanwhile are not lost). */
  syncNow(): Promise<void> {
    if (!this.config) return Promise.resolve();
    clearTimeout(this.timer);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.cycle().finally(() => {
      this.running = null;
      if (this.again && this.config) {
        this.again = false;
        this.schedule(500);
      }
    });
    return this.running;
  }

  private localPrefs(): PrefsRec | null {
    const at = prefsAt();
    return at > 0
      ? { id: 'prefs', updatedAt: at, pomodoro: $state.snapshot(settings.pomodoro), lang: i18n.lang }
      : null;
  }

  private deps(): SyncDeps {
    return {
      now: () => Date.now(),
      post,
      local: () => ({ data: data.backupData(), prefs: this.localPrefs() }),
      apply: async ({ data: incoming, prefs }) => {
        const plan = await data.planImport(incoming);
        // an unchanged import must not touch the lists: replacing them would trigger the next sync, forever
        if (!isBackupNoop(plan)) await data.applyImport(plan);
        const newer = newerPrefs(this.localPrefs(), prefs);
        if (newer) {
          settings.applyRemotePomodoro(newer.pomodoro);
          i18n.set(newer.lang, true);
          touchPrefs(newer.updatedAt);
        }
      },
    };
  }

  private async cycle(): Promise<void> {
    const cfg = this.config;
    if (!cfg) return;
    this.status = 'syncing';
    try {
      await data.load();
      const result = await runSync(cfg, this.deps());
      if (this.config?.code !== cfg.code) return; // disabled or changed while it ran
      this.save(result.config);
      this.dropped = result.dropped;
      this.failure = null;
      this.failures = 0;
      this.status = 'idle';
    } catch (err) {
      this.fail(err);
      if (this.config && this.failure && !isPermanent(this.failure)) {
        this.failures++;
        this.schedule(retryDelayMs(this.failures));
      }
    }
  }

  private fail(err: unknown): void {
    const f: SyncFailure = err instanceof SyncError ? err.failure : 'server';
    if (!(err instanceof SyncError)) console.warn('[sync] failed', err);
    this.failure = f;
    this.status =
      f === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false)
        ? 'offline'
        : 'error';
  }
}

export const sync = new Sync();
