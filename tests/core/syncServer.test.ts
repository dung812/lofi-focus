import { describe, expect, it } from 'vitest';
import { handleSync } from '../../worker/handler';
import {
  LIMITS,
  generateSyncCode,
  hashCode,
  type SyncChanges,
  type SyncMode,
  type SyncResponse,
} from '../../src/core/syncProtocol';
import { createTestDb, type TestDb } from '../helpers/d1';

const CODE = generateSyncCode(new Uint8Array(19).fill(7));
const ORIGIN = 'https://lofi.example';

const task = (id: string, title: string, updatedAt: number, deletedAt: number | null = null) => ({
  id,
  title,
  updatedAt,
  deletedAt,
});

interface Call {
  mode?: SyncMode;
  code?: string;
  cursor?: number;
  changes?: SyncChanges;
  now?: number;
  origin?: string | null;
  ip?: string;
  body?: string;
  method?: string;
}

async function call(db: TestDb, c: Call = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (c.origin !== null) headers.origin = c.origin ?? ORIGIN;
  headers['cf-connecting-ip'] = c.ip ?? '1.2.3.4';
  const req = new Request(`${ORIGIN}/api/sync`, {
    method: c.method ?? 'POST',
    headers,
    body:
      c.method === 'GET'
        ? undefined
        : (c.body ??
          JSON.stringify({
            v: 1,
            mode: c.mode ?? 'sync',
            code: c.code ?? CODE,
            cursor: c.cursor ?? 0,
            changes: c.changes ?? {},
          })),
  });
  const res = await handleSync(req, { DB: db }, c.now ?? 1_000_000_000_000);
  const text = await res.text();
  return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : { text } };
}

const created = async () => {
  const db = createTestDb();
  expect((await call(db, { mode: 'create' })).status).toBe(200);
  return db;
};
const ids = (r: { body: Record<string, unknown> }, store = 'tasks') =>
  (((r.body as unknown as SyncResponse).changes[store as 'tasks'] ?? []) as { id: string }[]).map(
    (t) => t.id,
  );

describe('sync endpoint: codes', () => {
  it('create makes a code once; sync needs an existing one; the code itself is never stored', async () => {
    const db = createTestDb();
    expect((await call(db, { mode: 'sync' })).body.error).toBe('unknown_code');
    expect((await call(db, { mode: 'create' })).status).toBe(200);
    expect((await call(db, { mode: 'create' })).body.error).toBe('code_exists');
    expect((await call(db, { mode: 'sync' })).status).toBe(200);
    await call(db, { changes: { tasks: [task('a', 'x', 5)] } });

    const dump = JSON.stringify([
      db.raw.prepare('SELECT * FROM codes').all(),
      db.raw.prepare('SELECT * FROM records').all(),
      db.raw.prepare('SELECT * FROM rate').all(),
    ]);
    expect(dump).not.toContain(CODE);
    expect(dump).not.toContain(CODE.replaceAll('-', ''));
    expect(dump).toContain(await hashCode(CODE));
  });

  it('a differently written code (case, no dashes, O for 0) is the same code', async () => {
    const db = await created();
    const sloppy = CODE.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o');
    expect((await call(db, { code: sloppy })).status).toBe(200);
  });

  it('erase removes the code and its records', async () => {
    const db = await created();
    await call(db, { changes: { tasks: [task('a', 'x', 5)] } });
    expect((await call(db, { mode: 'erase' })).status).toBe(200);
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM records').get()).toEqual({ n: 0 });
    expect((await call(db)).body.error).toBe('unknown_code');
  });
});

describe('sync endpoint: records and cursors', () => {
  it('a second device pulls what the first pushed, then gets nothing new', async () => {
    const db = await created();
    await call(db, {
      changes: { tasks: [task('a', 'one', 5), task('b', 'two', 6)], prefs: [{ id: 'prefs', updatedAt: 9 }] },
    });
    const first = await call(db, { cursor: 0 });
    expect(ids(first).sort()).toEqual(['a', 'b']);
    expect(ids(first, 'prefs')).toEqual(['prefs']);
    expect(first.body.more).toBe(false);
    const again = await call(db, { cursor: first.body.cursor as number });
    expect(ids(again)).toEqual([]);
    expect(again.body.cursor).toBe(first.body.cursor);
  });

  it('last write wins per record by updatedAt: newer replaces, older and equal are ignored', async () => {
    const db = await created();
    await call(db, { changes: { tasks: [task('a', 'v10', 10)] } });
    await call(db, { changes: { tasks: [task('a', 'older', 9)] } });
    await call(db, { changes: { tasks: [task('a', 'tie', 10)] } });
    let got = (await call(db)).body.changes as { tasks: { title: string }[] };
    expect(got.tasks.map((t) => t.title)).toEqual(['v10']);
    await call(db, { changes: { tasks: [task('a', 'v11', 11)] } });
    got = (await call(db)).body.changes as { tasks: { title: string }[] };
    expect(got.tasks.map((t) => t.title)).toEqual(['v11']);
  });

  it('delete vs edit: the later of the two wins and the tombstone travels', async () => {
    const db = await created();
    await call(db, { changes: { tasks: [task('a', 'x', 10)] } });
    const seen = await call(db);
    await call(db, { changes: { tasks: [task('a', 'x', 20, 20)] } }); // device A deletes at 20
    await call(db, { changes: { tasks: [task('a', 'edited', 15)] } }); // device B edited at 15, arrives late
    const pulled = await call(db, { cursor: seen.body.cursor as number });
    const recs = (pulled.body.changes as { tasks: { deletedAt: number | null; title: string }[] }).tasks;
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ deletedAt: 20, title: 'x' });
  });

  it('only changes after the cursor are returned, and a rejected write moves nothing', async () => {
    const db = await created();
    await call(db, { changes: { tasks: [task('a', 'x', 10)] } });
    const c1 = (await call(db)).body.cursor as number;
    await call(db, { changes: { tasks: [task('a', 'stale', 3)] } }); // rejected
    expect(ids(await call(db, { cursor: c1 }))).toEqual([]);
    await call(db, { changes: { tasks: [task('b', 'new', 3)] } });
    expect(ids(await call(db, { cursor: c1 }))).toEqual(['b']);
  });

  it('long answers come in pages (more = true) and following the cursor delivers everything once', async () => {
    const db = await created();
    const total = LIMITS.recordsPerResponse + 30;
    for (let from = 0; from < total; from += LIMITS.recordsPerRequest) {
      const batch = Array.from({ length: Math.min(LIMITS.recordsPerRequest, total - from) }, (_, i) =>
        task(`t${from + i}`, 'x', 100 + from + i),
      );
      await call(db, { changes: { tasks: batch } });
    }
    const seen: string[] = [];
    let cursor = 0;
    let more = true;
    let pages = 0;
    while (more) {
      const r = await call(db, { cursor });
      seen.push(...ids(r));
      cursor = r.body.cursor as number;
      more = r.body.more as boolean;
      pages++;
    }
    expect(pages).toBe(2);
    expect(new Set(seen).size).toBe(total);
    expect(seen).toHaveLength(total);
  });

  it('a cursor ahead of the server (data was lost) starts over instead of hanging', async () => {
    const db = await created();
    await call(db, { changes: { tasks: [task('a', 'x', 10)] } });
    const r = await call(db, { cursor: 9999 });
    expect(ids(r)).toEqual(['a']);
  });

  it('the daily ticks are keyed by `key`, not `id`', async () => {
    const db = await created();
    const tick = (key: string, updatedAt: number) => ({
      key,
      taskId: 't',
      date: '2026-11-29',
      done: true,
      updatedAt,
    });
    await call(db, { changes: { checks: [tick('t:2026-11-29', 5), tick('t:2026-11-30', 6)] } });
    const r = await call(db);
    expect(((r.body.changes as { checks: unknown[] }).checks ?? []).length).toBe(2);
  });

  it('two codes never see each other', async () => {
    const db = await created();
    const other = generateSyncCode(new Uint8Array(19).fill(9));
    await call(db, { mode: 'create', code: other });
    await call(db, { changes: { tasks: [task('a', 'mine', 5)] } });
    expect(ids(await call(db, { code: other }))).toEqual([]);
  });
});

describe('sync endpoint: limits and abuse', () => {
  it('rejects wrong methods, foreign origins, bad bodies and oversize ones', async () => {
    const db = await created();
    expect((await call(db, { method: 'GET' })).status).toBe(405);
    expect((await call(db, { origin: 'https://evil.example' })).body.error).toBe('forbidden');
    expect((await call(db, { origin: null })).status).toBe(200); // not a browser: no Origin header
    expect((await call(db, { body: 'not json' })).body.error).toBe('bad_request');
    expect((await call(db, { body: '[]' })).body.error).toBe('bad_request');
    expect((await call(db, { code: 'short' })).body.error).toBe('bad_request');
    expect((await call(db, { cursor: -1 })).body.error).toBe('bad_request');
    expect((await call(db, { changes: { nope: [task('a', 'x', 1)] } as never })).body.error).toBe(
      'bad_request',
    );
    expect((await call(db, { changes: { tasks: [{ id: 'a' }] } })).body.error).toBe('bad_request'); // no updatedAt
    expect((await call(db, { mode: 'erase', changes: { tasks: [task('a', 'x', 1)] } })).body.error).toBe(
      'bad_request',
    );
    const big = Array.from({ length: LIMITS.recordsPerRequest + 1 }, (_, i) => task(`t${i}`, 'x', i));
    expect((await call(db, { changes: { tasks: big } })).body.error).toBe('too_large');
    const fat = { ...task('a', 'x', 1), note: 'y'.repeat(LIMITS.recordBytes) };
    expect((await call(db, { changes: { tasks: [fat] } })).body.error).toBe('too_large');
    expect((await call(db, { body: ' '.repeat(LIMITS.bodyBytes + 1) })).body.error).toBe('too_large');
  });

  it('rate-limits one code per minute and starts again in the next minute', async () => {
    const db = await created();
    const now = 5_000_000_000_000;
    let limited = 0;
    for (let i = 0; i < LIMITS.perCodePerMinute + 5; i++)
      if ((await call(db, { now, ip: `9.9.9.${i % 200}` })).body.error === 'rate_limited') limited++;
    expect(limited).toBeGreaterThan(0);
    expect((await call(db, { now: now + 61_000 })).status).toBe(200);
  });

  it('rate-limits one client address across codes', async () => {
    const db = createTestDb();
    const now = 6_000_000_000_000;
    let limited = 0;
    for (let i = 0; i < LIMITS.perClientPerMinute + 3; i++) {
      const code = generateSyncCode(new Uint8Array(19).map((_, k) => (i * 7 + k) & 255));
      if ((await call(db, { mode: 'create', code, now })).body.error === 'rate_limited') limited++;
    }
    expect(limited).toBeGreaterThan(0);
  }, 30_000);

  it('refuses to grow a code past its row quota', async () => {
    const db = await created();
    const h = await hashCode(CODE);
    db.raw.exec(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${LIMITS.rowsPerCode - 1})
       INSERT INTO records (code_hash, store, id, updated_at, seq, body) SELECT '${h}', 'tasks', 'q' || i, 1, 0, '{}' FROM n`,
    );
    expect((await call(db, { changes: { tasks: [task('a', 'x', 1), task('b', 'y', 1)] } })).body.error).toBe(
      'quota',
    );
  });

  it('a failing database gives a clean 500, not a crash', async () => {
    const db = createTestDb();
    db.raw.exec('DROP TABLE rate');
    const r = await call(db);
    expect(r.status).toBe(500);
    expect(r.body.error).toBe('server');
  });
});
