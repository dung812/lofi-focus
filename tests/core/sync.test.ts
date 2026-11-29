import { describe, expect, it } from 'vitest';
import {
  applyBackupPlan,
  emptyBackup,
  isBackupNoop,
  planBackupImport,
  type BackupData,
} from '../../src/core/backup';
import { DEFAULT_POMODORO } from '../../src/core/pomodoroSettings';
import {
  PUSH_MARGIN_MS,
  SyncError,
  chunkChanges,
  collectChanges,
  countChanges,
  failureKey,
  isPermanent,
  newerPrefs,
  nextSince,
  parseSyncConfig,
  readChanges,
  retryDelayMs,
  runSync,
  type PrefsRec,
  type SyncConfig,
  type SyncDeps,
} from '../../src/core/sync';
import {
  CODE_BYTES,
  CODE_CHARS,
  LIMITS,
  extractSyncCode,
  generateSyncCode,
  normalizeSyncCode,
  parseResponse,
  recordId,
  shouldReplace,
  syncHash,
  validateRequest,
  type SyncRequest,
  type SyncResponse,
} from '../../src/core/syncProtocol';
import { handleSync } from '../../worker/handler';
import { newTag, newTask, softDeleteTask, toggleCheck, patchTask } from '../../src/core/taskOps';
import { buildSessionRec } from '../../src/core/sessionLogic';
import { newPreset } from '../../src/core/presets';
import { createTestDb, type TestDb } from '../helpers/d1';

const CODE = generateSyncCode(new Uint8Array(CODE_BYTES).map((_, i) => i * 13 + 5));

describe('share code', () => {
  it('is 30 characters in 6 groups from the safe alphabet, and random bytes give different codes', () => {
    expect(CODE).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){5}$/);
    expect(CODE.replaceAll('-', '')).toHaveLength(CODE_CHARS);
    expect(CODE_CHARS * 5).toBeGreaterThanOrEqual(128);
    const a = generateSyncCode(new Uint8Array(CODE_BYTES).fill(1));
    const b = generateSyncCode(new Uint8Array(CODE_BYTES).fill(2));
    expect(a).not.toBe(b);
    expect(() => generateSyncCode(new Uint8Array(3))).toThrow();
  });

  it('every output character depends on the input (no dead bits at the start or the end)', () => {
    const base = new Uint8Array(CODE_BYTES);
    const zero = generateSyncCode(base);
    for (const i of [0, 5, 10, 18]) {
      const bytes = base.slice();
      bytes[i] = 0xff;
      expect(generateSyncCode(bytes)).not.toBe(zero);
    }
  });

  it('typed or pasted codes are read forgivingly and bad ones are refused', () => {
    expect(normalizeSyncCode(CODE)).toBe(CODE);
    expect(normalizeSyncCode(`  ${CODE.toLowerCase().replaceAll('-', ' ')}\n`)).toBe(CODE);
    expect(normalizeSyncCode('OIL0O-IL0OI-L0OIL-0OIL0-OIL0O-IL0OI')).toBe(
      '01100-11001-10011-00110-01100-11001',
    );
    for (const bad of [
      '',
      'abc',
      CODE + 'A',
      CODE.slice(0, -1),
      'U'.repeat(30),
      '!'.repeat(30),
      'x'.repeat(500),
    ])
      expect(normalizeSyncCode(bad)).toBeNull();
  });

  it('the link form round-trips', () => {
    expect(extractSyncCode(syncHash(CODE))).toBe(CODE);
    expect(extractSyncCode('#mix=abc&sync=' + CODE)).toBe(CODE);
    expect(extractSyncCode('#mix=abc')).toBeNull();
    expect(extractSyncCode('#sync=%E0%A4%A')).toBeNull();
  });
});

describe('protocol', () => {
  const base = { v: 1, mode: 'sync', code: CODE, cursor: 0, changes: {} };
  it('validates requests and keeps only what it understands', () => {
    expect(validateRequest(base).ok).toBe(true);
    const r = validateRequest({ ...base, code: CODE.toLowerCase() });
    expect(r.ok && r.request.code).toBe(CODE);
    for (const bad of [
      null,
      [],
      { ...base, v: 2 },
      { ...base, mode: 'x' },
      { ...base, cursor: 1.5 },
      { ...base, changes: [] },
      { ...base, changes: { tasks: 'no' } },
      { ...base, changes: { tasks: [{ id: 'a' }] } },
      { ...base, changes: { tasks: [{ id: '', updatedAt: 1 }] } },
      { ...base, changes: { tasks: [{ id: 'a', updatedAt: NaN }] } },
    ])
      expect(validateRequest(bad).ok, JSON.stringify(bad)).toBe(false);
  });

  it('replaces only when strictly newer', () => {
    expect(shouldReplace(undefined, 0)).toBe(true);
    expect(shouldReplace(5, 6)).toBe(true);
    expect(shouldReplace(5, 5)).toBe(false);
    expect(shouldReplace(5, 4)).toBe(false);
    expect(recordId('checks', { key: 'k' })).toBe('k');
    expect(recordId('tasks', { key: 'k' })).toBeNull();
  });

  it('does not trust the server either', () => {
    expect(parseResponse({ v: 1, cursor: 3, more: false, changes: { tasks: [{ id: 'a' }, 5] } })).toEqual({
      v: 1,
      cursor: 3,
      more: false,
      changes: { tasks: [{ id: 'a' }] },
    });
    for (const bad of [
      null,
      {},
      { v: 1, cursor: -1, more: false, changes: {} },
      { v: 1, cursor: 1, more: 'no', changes: {} },
      { v: 1, cursor: 1, more: false, changes: { nope: [] } },
    ])
      expect(parseResponse(bad)).toBeNull();
  });
});

/* ---------------------------------------------------------------- devices */

const prefs = (updatedAt: number, focusMin: number, lang: 'vi' | 'en' = 'vi'): PrefsRec => ({
  id: 'prefs',
  updatedAt,
  pomodoro: { ...DEFAULT_POMODORO, focusMin },
  lang,
});

class Device {
  data: BackupData = emptyBackup();
  prefs: PrefsRec | null = null;
  config: SyncConfig;
  clock = 1_000;
  offline = false;
  requests: SyncRequest[] = [];
  constructor(
    readonly server: TestDb,
    readonly name: string,
  ) {
    this.config = { v: 1, code: CODE, cursor: 0, since: 0, lastSyncAt: 0 };
  }
  tick(ms = 1): number {
    return (this.clock += ms);
  }
  deps(): SyncDeps {
    return {
      now: () => this.clock,
      post: async (req) => {
        if (this.offline) throw new SyncError('network');
        this.requests.push(req);
        const res = await handleSync(
          new Request('https://lofi.example/api/sync', {
            method: 'POST',
            headers: { origin: 'https://lofi.example', 'cf-connecting-ip': this.name },
            body: JSON.stringify(req),
          }),
          { DB: this.server },
          this.clock * 1000,
        );
        const body: unknown = await res.json();
        const parsed = parseResponse(body);
        if (!res.ok || !parsed) throw new SyncError('server');
        return parsed as SyncResponse;
      },
      local: () => ({ data: this.data, prefs: this.prefs }),
      apply: async (incoming) => {
        this.data = applyBackupPlan(this.data, planBackupImport(this.data, incoming.data));
        const p = newerPrefs(this.prefs, incoming.prefs);
        if (p) this.prefs = p;
      },
    };
  }
  async sync() {
    const r = await runSync(this.config, this.deps());
    this.config = r.config;
    return r;
  }
  /** local changes only, as the app would store them */
  live<T extends { deletedAt: number | null }>(list: T[]): T[] {
    return list.filter((x) => x.deletedAt == null);
  }
}

async function pair() {
  const db = createTestDb();
  await handleSync(
    new Request('https://lofi.example/api/sync', {
      method: 'POST',
      body: JSON.stringify({ v: 1, mode: 'create', code: CODE, cursor: 0, changes: {} }),
    }),
    { DB: db },
    0,
  );
  return { db, a: new Device(db, 'A'), b: new Device(db, 'B') };
}

const titles = (d: Device) =>
  d
    .live(d.data.tasks)
    .map((t) => t.title)
    .sort();

describe('collecting and chunking changes', () => {
  const data: BackupData = {
    ...emptyBackup(),
    tasks: [newTask({ title: 'old' }, 10, 'a')!, newTask({ title: 'new' }, 30, 'b')!],
    tags: [newTag('x', [], 40, 't')!],
    checks: [toggleCheck(undefined, 'a', '2026-11-29', 50)],
    presets: [
      newPreset(
        'p',
        {
          timeOfDay: 'night',
          mood: 'chill',
          master: 70,
          music: 60,
          shuffle: true,
          repeat: false,
          ambience: {},
        },
        60,
        'p1',
      )!,
    ],
  };
  it('takes only records newer than `since` (every store), prefs included', () => {
    const all = collectChanges(data, prefs(70, 30), 0);
    expect(countChanges(all)).toBe(2 + 1 + 1 + 1 + 1);
    const some = collectChanges(data, prefs(5, 30), 30);
    expect(some.tasks?.map((t) => t.id)).toBeUndefined(); // 30 is not after 30
    expect(Object.keys(some).sort()).toEqual(['checks', 'presets', 'tags']);
    expect(countChanges(collectChanges(emptyBackup(), null, 0))).toBe(0);
  });

  it('splits into requests of at most N records and loses nothing', () => {
    const many = {
      tasks: Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, updatedAt: i })),
      tags: Array.from({ length: 5 }, (_, i) => ({ id: `g${i}`, updatedAt: i })),
    };
    const chunks = chunkChanges(many, 4);
    expect(chunks.map(countChanges)).toEqual([4, 4, 4, 3]);
    expect(chunks.reduce((n, c) => n + countChanges(c), 0)).toBe(15);
    expect(chunkChanges({}, 4)).toEqual([]);
  });

  it('keeps a margin so a record is never missed, and gives retry delays that grow then cap', () => {
    expect(nextSince(1_000_000)).toBe(1_000_000 - PUSH_MARGIN_MS);
    expect(nextSince(10)).toBe(0);
    expect([1, 2, 3, 4, 10].map(retryDelayMs)).toEqual([30_000, 60_000, 120_000, 240_000, 600_000]);
    expect(isPermanent('unknown_code')).toBe(true);
    expect(isPermanent('network')).toBe(false);
    expect(isPermanent('rate_limited')).toBe(false);
    expect(failureKey('network')).toBe('sync.err.network');
  });
});

describe('what comes back is validated', () => {
  it('drops malformed records and counts them; bad prefs are ignored', () => {
    const r = readChanges({
      tasks: [newTask({ title: 'ok' }, 5, 'a'), 'junk', { id: 7 }] as never,
      sessions: [{ nope: true }] as never,
      prefs: [{ id: 'prefs', updatedAt: 5, lang: 'xx' }, prefs(9, 40), prefs(7, 50)] as never,
    });
    expect(r.data.tasks.map((t) => t.id)).toEqual(['a']);
    expect(r.dropped).toBeGreaterThanOrEqual(3);
    expect(r.prefs?.pomodoro.focusMin).toBe(40); // the newest valid one
  });

  it('hostile numbers in prefs are clamped like the settings screen does', () => {
    const r = readChanges({
      prefs: [{ id: 'prefs', updatedAt: 1, lang: 'en', pomodoro: { focusMin: 999999 } }] as never,
    });
    expect(r.prefs!.pomodoro.focusMin).toBeLessThanOrEqual(180);
  });

  it('reads the saved configuration defensively', () => {
    expect(parseSyncConfig({ code: CODE.toLowerCase(), cursor: 4, since: 2, lastSyncAt: 9 })).toEqual({
      v: 1,
      code: CODE,
      cursor: 4,
      since: 2,
      lastSyncAt: 9,
    });
    expect(parseSyncConfig({ code: 'nope' })).toBeNull();
    expect(parseSyncConfig(null)).toBeNull();
    expect(parseSyncConfig({ code: CODE, cursor: -3, since: 'x' })).toMatchObject({ cursor: 0, since: 0 });
  });
});

describe('two devices', () => {
  it('everything one device has reaches the other, in every store', async () => {
    const { a, b } = await pair();
    const tag = newTag('work', [], a.tick(), 'tag1')!;
    const task = { ...newTask({ title: 'Write report' }, a.tick(), 't1')!, tagIds: ['tag1'] };
    a.data = {
      tasks: [task],
      tags: [tag],
      items: [],
      checks: [toggleCheck(undefined, 't1', '2026-11-29', a.tick())],
      sessions: [buildSessionRec({ startedAt: 1, endedAt: 1501, durationSec: 1500 }, 't1', a.tick(), 's1')],
      presets: [
        newPreset(
          'Mưa',
          {
            timeOfDay: 'night',
            mood: 'jazz',
            master: 50,
            music: 50,
            shuffle: false,
            repeat: true,
            ambience: { rain: 30 },
          },
          a.tick(),
          'p1',
        )!,
      ],
    };
    a.prefs = prefs(a.tick(), 40, 'en');
    await a.sync();
    const r = await b.sync();
    expect(r.received).toBeGreaterThanOrEqual(6);
    expect(b.data.tasks.map((t) => [t.id, t.title, t.tagIds])).toEqual([['t1', 'Write report', ['tag1']]]);
    expect(b.data.tags).toHaveLength(1);
    expect(b.data.checks).toHaveLength(1);
    expect(b.data.sessions.map((s) => s.durationSec)).toEqual([1500]);
    expect(b.data.presets.map((p) => p.name)).toEqual(['Mưa']);
    expect(b.prefs).toMatchObject({ lang: 'en', pomodoro: { focusMin: 40 } });
  });

  it('edits made on both sides come together; the newer edit of the same task wins', async () => {
    const { a, b } = await pair();
    a.data.tasks = [newTask({ title: 'Plan' }, a.tick(), 't1')!];
    await a.sync();
    await b.sync();
    a.data.tasks = [patchTask(a.data.tasks[0]!, { title: 'Plan A' }, a.tick(10))];
    b.data.tasks = [
      patchTask(b.data.tasks[0]!, { title: 'Plan B' }, b.tick(20)),
      newTask({ title: 'Only on B' }, b.tick(), 't2')!,
    ];
    a.data.tasks = [...a.data.tasks, newTask({ title: 'Only on A' }, a.tick(), 't3')!];
    await a.sync();
    await b.sync();
    await a.sync();
    expect(titles(a)).toEqual(titles(b));
    expect(titles(a)).toEqual(['Only on A', 'Only on B', 'Plan B']);
  });

  it('delete versus edit: whichever happened last wins on both devices, and a deletion is not undone by an old copy', async () => {
    const { a, b } = await pair();
    a.data.tasks = [
      newTask({ title: 'Doomed' }, a.tick(), 't1')!,
      newTask({ title: 'Kept' }, a.tick(), 't2')!,
    ];
    await a.sync();
    await b.sync();
    a.clock = b.clock = 5_000;
    // t1: B deletes after A edited; t2: A deletes before B edited
    a.data.tasks = [
      patchTask(a.data.tasks[0]!, { title: 'Doomed (edited)' }, 5_100),
      softDeleteTask(a.data.tasks[1]!, 5_100),
    ];
    b.data.tasks = [
      softDeleteTask(b.data.tasks[0]!, 5_200),
      patchTask(b.data.tasks[1]!, { title: 'Kept (edited)' }, 5_300),
    ];
    await a.sync();
    await b.sync();
    await a.sync();
    expect(titles(a)).toEqual(['Kept (edited)']);
    expect(titles(b)).toEqual(['Kept (edited)']);
    // the tombstone of t1 exists on both so it cannot come back
    expect(a.data.tasks.find((t) => t.id === 't1')!.deletedAt).toBe(5_200);
    expect(b.data.tasks.find((t) => t.id === 't1')!.deletedAt).toBe(5_200);
  });

  it('syncing again changes nothing (idempotent) and the server stays the same', async () => {
    const { db, a, b } = await pair();
    a.data.tasks = [newTask({ title: 'One' }, a.tick(), 't1')!];
    a.data.sessions = [buildSessionRec({ startedAt: 1, endedAt: 2, durationSec: 60 }, null, a.tick(), 's1')];
    await a.sync();
    await b.sync();
    const rows = () =>
      JSON.stringify(
        db.raw.prepare('SELECT store, id, updated_at, body FROM records ORDER BY store, id').all(),
      );
    const before = [rows(), JSON.stringify(a.data), JSON.stringify(b.data)];
    await a.sync();
    await b.sync();
    await a.sync();
    expect([rows(), JSON.stringify(a.data), JSON.stringify(b.data)]).toEqual(before);
    expect(isBackupNoop(planBackupImport(a.data, b.data))).toBe(true);
    expect(isBackupNoop(planBackupImport(b.data, a.data))).toBe(true);
  });

  it('a failed sync saves nothing, so it is simply run again once the network is back', async () => {
    const { a, b } = await pair();
    a.data.tasks = [newTask({ title: 'Offline work' }, a.tick(), 't1')!];
    a.offline = true;
    await expect(a.sync()).rejects.toMatchObject({ failure: 'network' });
    expect(a.config).toMatchObject({ cursor: 0, since: 0, lastSyncAt: 0 });
    a.offline = false;
    await a.sync();
    await b.sync();
    expect(titles(b)).toEqual(['Offline work']);
  });

  it('a failure in the middle of a pull does not advance the cursor', async () => {
    const { a, b } = await pair();
    a.data.tasks = [newTask({ title: 'x' }, a.tick(), 't1')!];
    await a.sync();
    const deps = b.deps();
    await expect(
      runSync(b.config, {
        ...deps,
        apply: async () => {
          throw new Error('disk full');
        },
      }),
    ).rejects.toThrow('disk full');
    const r = await runSync(b.config, deps);
    expect(r.received).toBe(1);
  });

  it('a lot of data goes over in several requests and arrives complete', async () => {
    const { a, b } = await pair();
    const n = LIMITS.recordsPerRequest * 2 + 123;
    a.data.sessions = Array.from({ length: n }, (_, i) =>
      buildSessionRec({ startedAt: i, endedAt: i + 1500, durationSec: 1500 }, null, 10 + i, `s${i}`),
    );
    const sent = await a.sync();
    expect(sent.sent).toBe(n);
    expect(a.requests.length).toBeGreaterThanOrEqual(3);
    const got = await b.sync();
    expect(b.data.sessions).toHaveLength(n);
    expect(got.received).toBe(n);
    expect(b.requests.length).toBeGreaterThanOrEqual(2); // the answer came in pages
  });

  it('a later edit after a sync is sent, and only what changed', async () => {
    const { a, b } = await pair();
    a.clock = 10 * PUSH_MARGIN_MS;
    a.data.tasks = [newTask({ title: 'One' }, a.tick(), 't1')!, newTask({ title: 'Two' }, a.tick(), 't2')!];
    await a.sync();
    // records changed within the margin before a sync are sent once more by the next one; after that they are settled
    a.clock += PUSH_MARGIN_MS * 2;
    expect((await a.sync()).sent).toBe(2);
    a.clock += PUSH_MARGIN_MS * 2;
    a.data.tasks = [a.data.tasks[0]!, patchTask(a.data.tasks[1]!, { title: 'Two!' }, a.tick())];
    const r = await a.sync();
    expect(r.sent).toBe(1);
    await b.sync();
    expect(titles(b)).toEqual(['One', 'Two!']);
  });

  it('preferences: the newer one wins on both devices and an unset one never overwrites', async () => {
    const { a, b } = await pair();
    a.prefs = prefs(100, 30, 'en');
    await a.sync();
    await b.sync();
    expect(b.prefs?.pomodoro.focusMin).toBe(30);
    b.prefs = prefs(200, 45, 'vi');
    await b.sync();
    await a.sync();
    expect(a.prefs).toMatchObject({ lang: 'vi', pomodoro: { focusMin: 45 } });
    // a brand new device (no prefs) pulls, it never pushes defaults over them
    const c = new Device(a.server, 'C');
    await c.sync();
    expect(c.prefs?.pomodoro.focusMin).toBe(45);
    await a.sync();
    expect(a.prefs?.pomodoro.focusMin).toBe(45);
  });

  it('a hostile server answer cannot put bad data in: malformed records are dropped, not applied', async () => {
    const { a } = await pair();
    const deps: SyncDeps = {
      ...a.deps(),
      post: async () => ({
        v: 1,
        cursor: 3,
        more: false,
        changes: {
          tasks: [
            { id: 'x', title: '<img src=x onerror=alert(1)>', updatedAt: 1, deletedAt: null },
            { id: 5 },
            null,
          ] as never,
          sessions: [{ id: 's', durationSec: 'lots' }] as never,
        },
      }),
    };
    const r = await runSync(a.config, deps);
    expect(r.dropped).toBeGreaterThanOrEqual(2);
    expect(r.config.cursor).toBe(3);
  });

  it('refuses to loop forever on a server that always says "more"', async () => {
    const { a } = await pair();
    const deps: SyncDeps = {
      ...a.deps(),
      post: async () => ({ v: 1, cursor: 1, more: true, changes: {} }),
    };
    await expect(runSync(a.config, deps)).rejects.toMatchObject({ failure: 'bad_response' });
  });
});
