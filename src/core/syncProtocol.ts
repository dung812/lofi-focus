/**
 * Share-code sync: the wire protocol, shared by the client, the Pages Function (`functions/api/sync.ts`) and the tests.
 * Pure: no DOM, no Svelte, no clock, no randomness (random bytes are passed in).
 *
 * The server is deliberately dumb: it stores records and returns the ones newer than a cursor. All merging happens on the
 * devices (`core/backup.planBackupImport`). The one rule the server applies is last-write-wins per record by `updatedAt`.
 */

export const SYNC_VERSION = 1;

/** Synced record lists. `prefs` is one record: the pomodoro settings and the language. */
export const SYNC_STORES = ['tasks', 'tags', 'items', 'checks', 'sessions', 'presets', 'prefs'] as const;
export type SyncStore = (typeof SYNC_STORES)[number];

export type SyncRecord = Record<string, unknown>;
export type SyncChanges = Partial<Record<SyncStore, SyncRecord[]>>;

/** `create` makes a new code, `sync` needs an existing one (so a typo cannot silently start a new space), `erase` deletes it. */
export type SyncMode = 'create' | 'sync' | 'erase';

export interface SyncRequest {
  v: number;
  mode: SyncMode;
  code: string;
  cursor: number;
  changes: SyncChanges;
}

export interface SyncResponse {
  v: number;
  /** pass this back next time */
  cursor: number;
  /** true when the answer was cut off: ask again with the new cursor (and no changes) */
  more: boolean;
  changes: SyncChanges;
}

export type SyncErrorCode =
  | 'bad_request'
  | 'forbidden'
  | 'too_large'
  | 'unknown_code'
  | 'code_exists'
  | 'rate_limited'
  | 'quota'
  | 'server';

export const ERROR_STATUS: Record<SyncErrorCode, number> = {
  bad_request: 400,
  forbidden: 403,
  too_large: 413,
  unknown_code: 404,
  code_exists: 409,
  rate_limited: 429,
  quota: 507,
  server: 500,
};

export const LIMITS = {
  /** request body, bytes */
  bodyBytes: 1_000_000,
  /** records in one request */
  recordsPerRequest: 400,
  /** records in one answer */
  recordsPerResponse: 400,
  /** one record, bytes of JSON */
  recordBytes: 32_000,
  idChars: 120,
  /** rows kept per code */
  rowsPerCode: 50_000,
  /** requests per code per minute */
  perCodePerMinute: 120,
  /** requests per client address per minute (all codes together) */
  perClientPerMinute: 600,
} as const;

/* ------------------------------------------------------------------ code */

/** Crockford base32: no I, L, O, U, so a code can be read aloud or typed from a screen without mix-ups. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_GROUPS = 6;
export const CODE_GROUP_SIZE = 5;
/** 30 characters × 5 bits = 150 bits of randomness */
export const CODE_CHARS = CODE_GROUPS * CODE_GROUP_SIZE;
/** random bytes needed by `generateSyncCode` (19 bytes = 152 bits ≥ 150) */
export const CODE_BYTES = 19;

const group = (chars: string): string =>
  Array.from({ length: CODE_GROUPS }, (_, i) =>
    chars.slice(i * CODE_GROUP_SIZE, (i + 1) * CODE_GROUP_SIZE),
  ).join('-');

/** `XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX` from `CODE_BYTES` random bytes (use `crypto.getRandomValues`). */
export function generateSyncCode(bytes: Uint8Array): string {
  if (bytes.length < CODE_BYTES) throw new Error('not enough random bytes');
  let bits = 0;
  let acc = 0;
  let out = '';
  for (let i = 0; i < bytes.length && out.length < CODE_CHARS; i++) {
    acc = (acc << 8) | bytes[i]!;
    bits += 8;
    while (bits >= 5 && out.length < CODE_CHARS) {
      bits -= 5;
      out += ALPHABET[(acc >> bits) & 31];
    }
    acc &= (1 << bits) - 1;
  }
  return group(out);
}

/**
 * Reads what a person typed or pasted: case, spaces and dashes do not matter, O → 0 and I / L → 1 (Crockford).
 * Returns the canonical grouped code, or `null` when it is not a valid code.
 */
export function normalizeSyncCode(input: string): string | null {
  if (typeof input !== 'string' || input.length > 200) return null;
  const chars = input
    .toUpperCase()
    .replace(/[\s\-_.]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (chars.length !== CODE_CHARS) return null;
  for (const c of chars) if (!ALPHABET.includes(c)) return null;
  return group(chars);
}

/** `#sync=CODE` in a location hash → the code (not yet validated), or null. */
export function extractSyncCode(hash: string): string | null {
  const m = /(?:^#|&)sync=([^&]*)/.exec(hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
}

export const syncHash = (code: string): string => `#sync=${encodeURIComponent(code)}`;

/** SHA-256 as lowercase hex (Web Crypto: browsers, Workers and Node 20+). The server stores only this, never the code. */
export async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ----------------------------------------------------------------- records */

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The id a record is stored under: `key` for the daily ticks, `id` for everything else. */
export function recordId(store: SyncStore, rec: SyncRecord): string | null {
  const id = store === 'checks' ? rec.key : rec.id;
  return typeof id === 'string' && id.length > 0 && id.length <= LIMITS.idChars ? id : null;
}

export const recordStamp = (rec: SyncRecord): number | null =>
  typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt >= 0
    ? Math.floor(rec.updatedAt)
    : null;

/** The server's one rule: an incoming record replaces the stored one only when strictly newer (ties keep the stored one). */
export const shouldReplace = (storedUpdatedAt: number | undefined, incomingUpdatedAt: number): boolean =>
  storedUpdatedAt === undefined || incomingUpdatedAt > storedUpdatedAt;

export type Validated = { ok: true; request: SyncRequest } | { ok: false; error: SyncErrorCode };

/** Checks the shape and limits of a request body. Never throws; says nothing about what the records mean. */
export function validateRequest(body: unknown): Validated {
  if (!isObj(body)) return { ok: false, error: 'bad_request' };
  if (body.v !== SYNC_VERSION) return { ok: false, error: 'bad_request' };
  const mode = body.mode;
  if (mode !== 'create' && mode !== 'sync' && mode !== 'erase') return { ok: false, error: 'bad_request' };
  const code = typeof body.code === 'string' ? normalizeSyncCode(body.code) : null;
  if (!code) return { ok: false, error: 'bad_request' };
  const cursor = body.cursor;
  if (typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0)
    return { ok: false, error: 'bad_request' };
  const raw = body.changes ?? {};
  if (!isObj(raw)) return { ok: false, error: 'bad_request' };

  const changes: SyncChanges = {};
  let total = 0;
  for (const [store, list] of Object.entries(raw)) {
    if (!(SYNC_STORES as readonly string[]).includes(store)) return { ok: false, error: 'bad_request' };
    if (!Array.isArray(list)) return { ok: false, error: 'bad_request' };
    total += list.length;
    if (total > LIMITS.recordsPerRequest) return { ok: false, error: 'too_large' };
    const out: SyncRecord[] = [];
    for (const rec of list) {
      if (!isObj(rec)) return { ok: false, error: 'bad_request' };
      if (recordId(store as SyncStore, rec) === null || recordStamp(rec) === null)
        return { ok: false, error: 'bad_request' };
      if (JSON.stringify(rec).length > LIMITS.recordBytes) return { ok: false, error: 'too_large' };
      out.push(rec);
    }
    changes[store as SyncStore] = out;
  }
  if (mode === 'erase' && total > 0) return { ok: false, error: 'bad_request' };
  return { ok: true, request: { v: SYNC_VERSION, mode, code, cursor, changes } };
}

/** Shape check for what the server answered (the client does not trust it either). */
export function parseResponse(body: unknown): SyncResponse | null {
  if (!isObj(body) || body.v !== SYNC_VERSION) return null;
  const { cursor, more, changes } = body;
  if (typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0) return null;
  if (typeof more !== 'boolean' || !isObj(changes)) return null;
  const out: SyncChanges = {};
  for (const [store, list] of Object.entries(changes)) {
    if (!(SYNC_STORES as readonly string[]).includes(store) || !Array.isArray(list)) return null;
    out[store as SyncStore] = list.filter(isObj);
  }
  return { v: SYNC_VERSION, cursor, more, changes: out };
}
