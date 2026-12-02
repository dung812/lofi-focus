import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { canonicalPath, MEDIA_PLAYING_MESSAGE } from '../../src/core/offlinePlan';
import { tracksOfMood } from '../../src/content';

/** Service worker media caching (public/sw-media.js): the “partial 206” trap. Same on every viewport, so run once. */
test('service worker: Range → 206 đúng, cache được lấp đầy, tua nhạc hoạt động', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'viewport-independent');
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 });

  const path = '/assets/ambience/birds.mp3';
  const size = statSync(fileURLToPath(new URL(`../../public${path}`, import.meta.url))).size;
  const get = (range?: string) =>
    page.evaluate(
      async ([u, r]) => {
        const res = await fetch(u!, r ? { headers: { Range: r } } : undefined);
        const body = await res.arrayBuffer();
        return {
          status: res.status,
          length: body.byteLength,
          range: res.headers.get('content-range'),
          type: res.headers.get('content-type'),
          first: Array.from(new Uint8Array(body.slice(0, 4))),
        };
      },
      [path, range ?? ''] as const,
    );
  const cached = (u: string) =>
    page.evaluate(async (url) => !!(await (await caches.open('lofi-media-v2')).match(url)), u);

  // Cold cache: a Range request is answered from the network at once…
  const cold = await get('bytes=0-99');
  expect(cold.status).toBe(206);
  expect(cold.length).toBe(100);
  // …but the copy for the cache waits until the page says the file plays (so it does not slow the first frame down)…
  await page.waitForTimeout(1500);
  expect(await cached(path)).toBe(false);
  await page.evaluate(
    ([type, url]) =>
      navigator.serviceWorker.controller!.postMessage({ type, url: new URL(url!, location.href).href }),
    [MEDIA_PLAYING_MESSAGE, path] as const,
  );
  // …then the full file lands in the cache in the background.
  await expect.poll(() => cached(path), { timeout: 15_000 }).toBe(true);

  // Warm cache: every range shape is sliced correctly.
  const head = await get('bytes=0-99');
  expect(head).toMatchObject({ status: 206, length: 100, range: `bytes 0-99/${size}` });
  expect(head.first).toEqual(cold.first);
  expect(await get('bytes=10-19')).toMatchObject({ status: 206, length: 10, range: `bytes 10-19/${size}` });
  expect(await get('bytes=100-')).toMatchObject({
    status: 206,
    length: size - 100,
    range: `bytes 100-${size - 1}/${size}`,
  });
  expect(await get('bytes=-50')).toMatchObject({
    status: 206,
    length: 50,
    range: `bytes ${size - 50}-${size - 1}/${size}`,
  });
  expect(await get(`bytes=${size + 10}-`)).toMatchObject({ status: 416 });
  const whole = await get();
  expect(whole).toMatchObject({ status: 200, length: size });
  expect(whole.type).toContain('audio');

  // A real media element can load and seek through the service worker (cold, then from the cache).
  const src = canonicalPath(tracksOfMood('chill')[0]!.src); // the file name may contain spaces
  for (const round of [1, 2]) {
    const seeked = await page.evaluate(async (src) => {
      const a = new Audio(src);
      a.preload = 'auto';
      await new Promise<void>((resolve, reject) => {
        a.addEventListener('canplay', () => resolve(), { once: true });
        a.addEventListener('error', () => reject(new Error('media error')), { once: true });
      });
      a.currentTime = 20;
      await new Promise<void>((resolve) => a.addEventListener('seeked', () => resolve(), { once: true }));
      return { t: a.currentTime, duration: a.duration };
    }, src);
    expect(seeked.t, `round ${round}`).toBeGreaterThan(19);
    expect(seeked.duration).toBeGreaterThan(100);
    // nothing reports this element as playing (it only seeks): the copy starts after the fallback delay (10 s)
    if (round === 1) await expect.poll(() => cached(src), { timeout: 20_000 }).toBe(true);
  }
  expect(errors).toEqual([]);
});
