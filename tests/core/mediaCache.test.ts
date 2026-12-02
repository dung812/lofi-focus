import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MEDIA_CACHE, MEDIA_RELEASE_MESSAGE } from '../../src/core/offlinePlan';

describe('media cache name', () => {
  const sw = readFileSync(new URL('../../public/sw-media.js', import.meta.url), 'utf8');

  it('the service worker stores media in the cache the offline pack reads and clears', () => {
    expect(sw).toContain(`const MEDIA_CACHE = '${MEDIA_CACHE}';`);
  });

  it('older media caches are deleted when the worker activates (files replaced under the same URL)', () => {
    expect(MEDIA_CACHE).toMatch(/^lofi-media-v\d+$/);
    expect(sw).toMatch(/addEventListener\('activate'/);
    expect(sw).toContain("n.startsWith('lofi-media-') && n !== MEDIA_CACHE");
  });

  it('the page and the worker use the same release message', () => {
    expect(sw).toContain(`const RELEASE_MESSAGE = '${MEDIA_RELEASE_MESSAGE}';`);
  });
});

/** Runs public/sw-media.js against a fake service worker scope; every network fetch hangs until it is aborted. */
function loadWorker() {
  const code = readFileSync(new URL('../../public/sw-media.js', import.meta.url), 'utf8');
  const handlers: Record<string, ((e: unknown) => void)[]> = {};
  const scope = {
    location: { origin: 'https://app.test' },
    addEventListener: (type: string, h: (e: unknown) => void) => (handlers[type] ??= []).push(h),
  };
  const fills: AbortSignal[] = []; // background downloads (the only fetches made with a signal)
  const fakeFetch = (_input: unknown, init?: RequestInit) => {
    const signal = init?.signal ?? undefined;
    if (signal) fills.push(signal);
    return new Promise<Response>((_resolve, reject) =>
      signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
    );
  };
  const cache = { match: async () => undefined, put: async () => undefined };
  const fakeCaches = { open: async () => cache, keys: async () => [], delete: async () => true };
  new Function('self', 'caches', 'fetch', code)(scope, fakeCaches, fakeFetch);

  const extended: Promise<unknown>[] = [];
  const fetchEvent = async (path: string) => {
    for (const h of handlers.fetch ?? [])
      h({
        request: new Request(`https://app.test${path}`, { headers: { range: 'bytes=0-' } }),
        respondWith: () => undefined,
        waitUntil: (p: Promise<unknown>) => extended.push(p),
        stopImmediatePropagation: () => undefined,
      });
    await new Promise((r) => setTimeout(r, 0)); // let the handler open the cache and start the fill
  };
  const message = (data: unknown) => {
    for (const h of handlers.message ?? []) h({ data });
  };
  return { fills, extended, fetchEvent, message };
}

const settled = (p: Promise<unknown>) =>
  Promise.race([p.then(() => true), new Promise((r) => setTimeout(() => r(false), 20))]);

describe('sw-media: letting a waiting update take over', () => {
  it('a cold range request starts a background fill that keeps the worker busy', async () => {
    const w = loadWorker();
    await w.fetchEvent('/assets/scenes/chill-porch/night.1080.mp4');
    expect(w.fills).toHaveLength(1);
    expect(w.extended).toHaveLength(1);
    expect(await settled(w.extended[0]!)).toBe(false); // still downloading
  });

  it('the release message aborts every fill, so the worker is idle at once, and no new fill starts', async () => {
    const w = loadWorker();
    await w.fetchEvent('/assets/scenes/chill-porch/night.1080.mp4');
    await w.fetchEvent('/assets/music/chill/soothing-sky.mp3');
    expect(w.fills).toHaveLength(2);
    w.message({ type: 'something-else' });
    expect(w.fills.some((s) => s.aborted)).toBe(false);

    w.message({ type: MEDIA_RELEASE_MESSAGE });
    expect(w.fills.every((s) => s.aborted)).toBe(true);
    for (const p of w.extended) expect(await settled(p)).toBe(true);

    await w.fetchEvent('/assets/ambience/wind.mp3');
    expect(w.fills).toHaveLength(2);
  });
});
