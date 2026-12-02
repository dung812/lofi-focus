import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_CACHE, MEDIA_PLAYING_MESSAGE, MEDIA_RELEASE_MESSAGE } from '../../src/core/offlinePlan';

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

  it('the page and the worker use the same release and playing messages', () => {
    expect(sw).toContain(`const RELEASE_MESSAGE = '${MEDIA_RELEASE_MESSAGE}';`);
    expect(sw).toContain(`const PLAYING_MESSAGE = '${MEDIA_PLAYING_MESSAGE}';`);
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

const VIDEO = '/assets/scenes/chill-porch/night.1080.mp4';
const TRACK = '/assets/music/chill/soothing-sky.mp3';
const playing = (path: string) => ({ type: MEDIA_PLAYING_MESSAGE, url: `https://app.test${path}` });

describe('sw-media: the background copy waits until the file plays', () => {
  afterEach(() => vi.useRealTimers());

  it('a cold range request keeps the worker on it, but downloads nothing more while the first bytes are awaited', async () => {
    const w = loadWorker();
    await w.fetchEvent(VIDEO);
    expect(w.extended).toHaveLength(1);
    expect(w.fills).toHaveLength(0);
    expect(await settled(w.extended[0]!)).toBe(false);
  });

  it('starts the copy when the page reports that this very file plays (absolute URL, other files untouched)', async () => {
    const w = loadWorker();
    await w.fetchEvent(VIDEO);
    await w.fetchEvent(TRACK);
    w.message(playing('/assets/scenes/lofi-desk/night.1080.mp4')); // not waiting: ignored
    w.message({ type: MEDIA_PLAYING_MESSAGE, url: 42 }); // malformed: ignored
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fills).toHaveLength(0);
    w.message(playing(VIDEO));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fills).toHaveLength(1);
    w.message(playing(VIDEO)); // reported again (a loop): no second copy
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fills).toHaveLength(1);
  });

  it('a file nothing reports is copied after the fallback delay', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const w = loadWorker();
    const pending = w.fetchEvent(TRACK);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(w.fills).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(w.fills).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(w.fills).toHaveLength(1);
  });
});

describe('sw-media: letting a waiting update take over', () => {
  it('the release message ends the wait and every copy in progress at once, and no new one starts', async () => {
    const w = loadWorker();
    await w.fetchEvent(VIDEO); // still waiting to play
    await w.fetchEvent(TRACK);
    w.message(playing(TRACK)); // downloading
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fills).toHaveLength(1);
    w.message({ type: 'something-else' });
    expect(w.fills[0]!.aborted).toBe(false);

    w.message({ type: MEDIA_RELEASE_MESSAGE });
    expect(w.fills[0]!.aborted).toBe(true);
    for (const p of w.extended) expect(await settled(p)).toBe(true);

    await w.fetchEvent('/assets/ambience/wind.mp3');
    w.message(playing('/assets/ambience/wind.mp3'));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fills).toHaveLength(1);
    expect(w.extended).toHaveLength(2); // the new request was not even held
  });
});
