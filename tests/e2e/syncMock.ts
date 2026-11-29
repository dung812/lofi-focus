import type { BrowserContext, Route } from '@playwright/test';
import {
  ERROR_STATUS,
  LIMITS,
  SYNC_STORES,
  SYNC_VERSION,
  recordId,
  recordStamp,
  shouldReplace,
  validateRequest,
  type SyncChanges,
  type SyncErrorCode,
  type SyncRecord,
  type SyncStore,
} from '../../src/core/syncProtocol';

interface Row {
  store: SyncStore;
  id: string;
  updatedAt: number;
  seq: number;
  rec: SyncRecord;
}

/**
 * The sync server in memory, for the browser tests: same protocol and the same rules as `worker/handler.ts` (which is
 * tested against real SQL in `tests/core/syncServer.test.ts`), no Cloudflare needed. One instance can serve several
 * browser contexts, which is how two "devices" share it.
 */
export class MockSyncServer {
  private codes = new Map<string, { seq: number; rows: Map<string, Row> }>();
  /** every request body that arrived, for assertions */
  requests: { mode: string; cursor: number; sent: number }[] = [];
  /** answer the next request(s) with this failure: an HTTP error code or 'abort' (the network drops) */
  failNext: SyncErrorCode | 'abort' | 'html' | null = null;
  failCount = 0;
  /** delay every answer */
  delayMs = 0;

  async install(context: BrowserContext): Promise<void> {
    await context.route('**/api/sync', (route) => this.handle(route));
  }

  get rowCount(): number {
    return [...this.codes.values()].reduce((n, c) => n + c.rows.size, 0);
  }

  all(store: SyncStore): SyncRecord[] {
    return [...this.codes.values()].flatMap((c) =>
      [...c.rows.values()].filter((r) => r.store === store).map((r) => r.rec),
    );
  }

  private json(route: Route, status: number, body: unknown) {
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  }

  private err(route: Route, error: SyncErrorCode) {
    return this.json(route, ERROR_STATUS[error], { v: SYNC_VERSION, error });
  }

  private async handle(route: Route): Promise<void> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.failNext && this.failCount > 0) {
      const f = this.failNext;
      if (--this.failCount === 0) this.failNext = null;
      if (f === 'abort') return route.abort('connectionfailed');
      if (f === 'html')
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' });
      return this.err(route, f);
    }
    let parsed;
    try {
      parsed = validateRequest(JSON.parse(route.request().postData() ?? ''));
    } catch {
      return this.err(route, 'bad_request');
    }
    if (!parsed.ok) return this.err(route, parsed.error);
    const { mode, code, cursor, changes } = parsed.request;
    const sent = SYNC_STORES.reduce((n, s) => n + (changes[s]?.length ?? 0), 0);
    this.requests.push({ mode, cursor, sent });

    const space = this.codes.get(code);
    if (mode === 'create') {
      if (space) return this.err(route, 'code_exists');
      this.codes.set(code, { seq: 0, rows: new Map() });
      return this.json(route, 200, { v: SYNC_VERSION, cursor: 0, more: false, changes: {} });
    }
    if (!space) return this.err(route, 'unknown_code');
    if (mode === 'erase') {
      this.codes.delete(code);
      return this.json(route, 200, { v: SYNC_VERSION, cursor: 0, more: false, changes: {} });
    }

    for (const store of SYNC_STORES) {
      for (const rec of changes[store] ?? []) {
        const id = recordId(store, rec)!;
        const key = `${store}/${id}`;
        space.seq++;
        if (shouldReplace(space.rows.get(key)?.updatedAt, recordStamp(rec)!))
          space.rows.set(key, { store, id, updatedAt: recordStamp(rec)!, seq: space.seq, rec });
      }
    }
    const from = cursor > space.seq ? 0 : cursor;
    const rows = [...space.rows.values()].filter((r) => r.seq > from).sort((a, b) => a.seq - b.seq);
    const page = rows.slice(0, LIMITS.recordsPerResponse);
    const out: SyncChanges = {};
    for (const r of page) (out[r.store] ??= []).push(r.rec);
    const more = rows.length > page.length;
    return this.json(route, 200, {
      v: SYNC_VERSION,
      cursor: more ? page[page.length - 1]!.seq : space.seq,
      more,
      changes: out,
    });
  }
}
