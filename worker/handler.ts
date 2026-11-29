/**
 * The sync endpoint (`POST /api/sync`), as a plain function so tests can call it without Cloudflare.
 * `functions/api/sync.ts` is the thin Pages Function that calls it. Storage is Cloudflare D1 (SQLite); the schema is in
 * `worker/schema.sql`. No business logic beyond: validate, rate-limit, store the records that are strictly newer, return
 * the records after the caller's cursor. The code itself is never stored, only its SHA-256.
 */
import {
  ERROR_STATUS,
  LIMITS,
  SYNC_STORES,
  SYNC_VERSION,
  hashCode,
  recordId,
  recordStamp,
  validateRequest,
  type SyncChanges,
  type SyncErrorCode,
  type SyncResponse,
  type SyncStore,
} from '../src/core/syncProtocol';

/** The few D1 calls used here (so no `@cloudflare/workers-types` dependency is needed). */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface D1Like {
  prepare(sql: string): D1Statement;
  batch<T = { results?: Record<string, unknown>[] }>(statements: D1Statement[]): Promise<T[]>;
}
export interface Env {
  DB: D1Like;
}

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

const fail = (error: SyncErrorCode, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify({ v: SYNC_VERSION, error }), {
    status: ERROR_STATUS[error],
    headers: { ...HEADERS, ...extra },
  });

const ok = (body: SyncResponse): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: HEADERS });

export async function handleSync(request: Request, env: Env, now: number): Promise<Response> {
  try {
    return await run(request, env, now);
  } catch (err) {
    console.error('[sync] failed', err);
    return fail('server');
  }
}

async function run(request: Request, env: Env, now: number): Promise<Response> {
  if (request.method !== 'POST')
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });

  // the app and the function share one origin, so a browser request from anywhere else is refused (no CORS is offered)
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return fail('forbidden');

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > LIMITS.bodyBytes) return fail('too_large');
  const text = await request.text();
  if (text.length > LIMITS.bodyBytes) return fail('too_large');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail('bad_request');
  }
  const parsed = validateRequest(body);
  if (!parsed.ok) return fail(parsed.error);
  const { mode, code, cursor: askedCursor, changes } = parsed.request;

  const db = env.DB;
  const codeHash = await hashCode(code);
  const clientHash = await hashCode(`client:${request.headers.get('cf-connecting-ip') ?? 'unknown'}`);

  /* rate limit: a counter per minute, per code and per client address */
  const minute = Math.floor(now / 60_000);
  const bump = (bucket: string) =>
    db
      .prepare(
        'INSERT INTO rate (bucket, minute, n) VALUES (?1, ?2, 1) ON CONFLICT (bucket, minute) DO UPDATE SET n = n + 1',
      )
      .bind(bucket, minute);
  await db.batch([
    bump(`c:${codeHash}`),
    bump(`i:${clientHash}`),
    db.prepare('DELETE FROM rate WHERE minute < ?1').bind(minute - 5),
  ]);
  const used = await db.batch<{ results?: { bucket: string; n: number }[] }>([
    db
      .prepare('SELECT bucket, n FROM rate WHERE minute = ?2 AND bucket IN (?1, ?3)')
      .bind(`c:${codeHash}`, minute, `i:${clientHash}`),
  ]);
  for (const row of used[0]?.results ?? []) {
    const limit = row.bucket.startsWith('c:') ? LIMITS.perCodePerMinute : LIMITS.perClientPerMinute;
    if (row.n > limit)
      return fail('rate_limited', { 'retry-after': String(60 - Math.floor((now / 1000) % 60)) });
  }

  /* the code */
  const known = await db
    .prepare('SELECT seq FROM codes WHERE code_hash = ?1')
    .bind(codeHash)
    .first<{ seq: number }>();
  if (mode === 'create') {
    if (known) return fail('code_exists');
    await db
      .prepare('INSERT INTO codes (code_hash, seq, created_at) VALUES (?1, 0, ?2)')
      .bind(codeHash, now)
      .run();
    return ok({ v: SYNC_VERSION, cursor: 0, more: false, changes: {} });
  }
  if (!known) return fail('unknown_code');
  if (mode === 'erase') {
    await db.batch([
      db.prepare('DELETE FROM records WHERE code_hash = ?1').bind(codeHash),
      db.prepare('DELETE FROM codes WHERE code_hash = ?1').bind(codeHash),
    ]);
    return ok({ v: SYNC_VERSION, cursor: 0, more: false, changes: {} });
  }

  /* writes: a record replaces the stored one only when strictly newer; every accepted write gets the next `seq` */
  const incoming = SYNC_STORES.flatMap((store) => (changes[store] ?? []).map((rec) => ({ store, rec })));
  if (incoming.length > 0) {
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM records WHERE code_hash = ?1')
      .bind(codeHash)
      .first<{ n: number }>();
    if ((count?.n ?? 0) + incoming.length > LIMITS.rowsPerCode) return fail('quota');
    await db.batch(
      incoming.flatMap(({ store, rec }) => [
        db.prepare('UPDATE codes SET seq = seq + 1 WHERE code_hash = ?1').bind(codeHash),
        db
          .prepare(
            `INSERT INTO records (code_hash, store, id, updated_at, seq, body)
             VALUES (?1, ?2, ?3, ?4, (SELECT seq FROM codes WHERE code_hash = ?1), ?5)
             ON CONFLICT (code_hash, store, id) DO UPDATE
               SET updated_at = excluded.updated_at, seq = excluded.seq, body = excluded.body
               WHERE excluded.updated_at > records.updated_at`,
          )
          .bind(codeHash, store, recordId(store, rec)!, recordStamp(rec)!, JSON.stringify(rec)),
      ]),
    );
  }

  /* reads, in one batch so the position and the rows agree */
  const [pos, rows] = await db.batch<{ results?: Record<string, unknown>[] }>([
    db.prepare('SELECT seq FROM codes WHERE code_hash = ?1').bind(codeHash),
    db
      .prepare('SELECT store, body, seq FROM records WHERE code_hash = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3')
      .bind(codeHash, askedCursor, LIMITS.recordsPerResponse + 1),
  ]);
  const head = Number(pos?.results?.[0]?.seq ?? 0);
  // a cursor from the future (the server lost data) starts over instead of waiting forever
  const cursor = askedCursor > head ? 0 : askedCursor;
  let list = rows?.results ?? [];
  if (cursor !== askedCursor) {
    const again = await db
      .batch<{ results?: Record<string, unknown>[] }>([
        db
          .prepare(
            'SELECT store, body, seq FROM records WHERE code_hash = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3',
          )
          .bind(codeHash, 0, LIMITS.recordsPerResponse + 1),
      ])
      .then((r) => r[0]?.results ?? []);
    list = again;
  }
  const more = list.length > LIMITS.recordsPerResponse;
  if (more) list = list.slice(0, LIMITS.recordsPerResponse);

  const out: SyncChanges = {};
  for (const row of list) {
    try {
      const rec = JSON.parse(String(row.body));
      (out[String(row.store) as SyncStore] ??= []).push(rec);
    } catch {
      /* a row that cannot be read is skipped */
    }
  }
  const last = list.length > 0 ? Number(list[list.length - 1]!.seq) : 0;
  return ok({ v: SYNC_VERSION, cursor: more ? last : head, more, changes: out });
}
