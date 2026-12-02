/*
 * Media caching for the Lofi Focus service worker (loaded by the generated sw.js through `importScripts`).
 *
 * Why this exists instead of Workbox `runtimeCaching` + `rangeRequests`: an <audio>/<video> element always asks for
 * `Range: bytes=0-`, and servers answer 206. Workbox only caches 200 responses, so with a media element as the only
 * client the cache would never fill. Here:
 *   - cached file        → served from the cache, sliced to the requested range (206 with a correct Content-Range)
 *   - cold, whole-file   → fetched and stored (ambience files are loaded with fetch())
 *   - cold, Range        → streamed from the network right away; a full download fills the cache in the background
 * Plain JS on purpose: it is loaded as-is, without a build step.
 */
// Same name as MEDIA_CACHE in src/core/offlinePlan.ts (a unit test checks it). Bump both when a media file is replaced under
// the same URL (2026-12-02: new Work and Chill Vibes videos), or devices keep playing the old one from the cache.
const MEDIA_CACHE = 'lofi-media-v2';
const MEDIA_PATH = /^\/assets\/(scenes|music|ambience)\/.+\.(mp4|mp3)$/;
// Same texts as MEDIA_RELEASE_MESSAGE / MEDIA_PLAYING_MESSAGE in src/core/offlinePlan.ts (a unit test checks them).
const RELEASE_MESSAGE = 'LOFI_RELEASE_MEDIA';
const PLAYING_MESSAGE = 'LOFI_MEDIA_PLAYING';
// A cold file is copied into the cache only once the page says it plays, or after this long (a file nothing reports).
const FILL_FALLBACK_MS = 10000;
/** Background downloads waiting or in progress: file key → AbortController. */
const filling = new Map();
/** Background downloads waiting for their file to play: file key → start now. */
const waiting = new Map();
let released = false;

// "Tải lại" on the update toast: Chrome activates the waiting worker only once this one has no unfinished event, and a
// background fill (kept alive by waitUntil) of a large video or track can take minutes. So the page asks this worker to let go
// first: every fill is aborted (its waitUntil settles at once) and no new one starts. Files not yet cached are simply fetched
// again later by the new worker.
//
// A media element's first request for a cold file is streamed from the network; downloading the same file again for the cache
// at that moment halves the bandwidth the first frame is waiting for (a slow first change of scene). So the copy waits until
// the page reports that the file plays (`{ type: PLAYING_MESSAGE, url }`), or FILL_FALLBACK_MS.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === RELEASE_MESSAGE) {
    released = true;
    for (const controller of filling.values()) controller.abort();
    filling.clear();
  } else if (data.type === PLAYING_MESSAGE && typeof data.url === 'string') {
    try {
      const url = new URL(data.url, self.location.origin);
      const start = waiting.get(url.origin + url.pathname);
      if (start) start();
    } catch {
      // not a URL: ignore
    }
  }
});

// Older media caches hold files that may have been replaced: drop them once this worker takes over.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n.startsWith('lofi-media-') && n !== MEDIA_CACHE).map((n) => caches.delete(n))),
      )
      .catch(() => undefined),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !MEDIA_PATH.test(url.pathname)) return;
  event.stopImmediatePropagation(); // the Workbox router (registered later) must not answer the same request
  event.respondWith(handle(event, request, url.origin + url.pathname));
});

async function handle(event, request, key) {
  const cache = await caches.open(MEDIA_CACHE);
  const hit = await cache.match(key);
  const range = request.headers.get('range');
  if (hit) return range ? slice(hit, range) : hit;

  if (!range) {
    const res = await fetch(request);
    if (res.status === 200) event.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
    return res;
  }
  fillInBackground(event, cache, key);
  return fetch(request);
}

function fillInBackground(event, cache, key) {
  if (released || filling.has(key)) return;
  const controller = new AbortController();
  const job = whenPlaying(key, controller.signal)
    .then(() => fetch(key, { signal: controller.signal }))
    .then((res) => (res.status === 200 ? cache.put(key, res) : undefined))
    .catch(() => undefined)
    .finally(() => filling.get(key) === controller && filling.delete(key));
  filling.set(key, controller);
  event.waitUntil(job);
}

/** Resolves when the page reports that `key` plays or after FILL_FALLBACK_MS; rejects when the fill is aborted. */
function whenPlaying(key, signal) {
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      if (waiting.get(key) === start) waiting.delete(key);
    };
    const start = () => {
      done();
      resolve();
    };
    const timer = setTimeout(start, FILL_FALLBACK_MS);
    waiting.set(key, start);
    signal.addEventListener(
      'abort',
      () => {
        done();
        reject(new Error('aborted'));
      },
      { once: true },
    );
  });
}

/** Builds a 206 response for `Range: bytes=a-b`, `bytes=a-` or `bytes=-n` from a full cached response. */
async function slice(response, rangeHeader) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  const buffer = await response.arrayBuffer();
  const size = buffer.byteLength;
  const headers = new Headers({
    'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
  });
  if (!match || (match[1] === '' && match[2] === '')) {
    headers.set('Content-Length', String(size));
    return new Response(buffer, { status: 200, headers });
  }
  let start;
  let end;
  if (match[1] === '') {
    start = Math.max(0, size - Number(match[2])); // suffix range: the last n bytes
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(buffer.slice(start, end + 1), { status: 206, headers });
}
