import { expect, test, type Locator, type Page } from '@playwright/test';
import { ambiences, scenes, tracks } from '../../src/content';
import { buildOfflinePlan } from '../../src/core/offlinePlan';
import { dockButton, start } from './helpers';

/**
 * The offline media pack uses the real service worker, and the cache is the same on every viewport, so these run once
 * (desktop). Playwright keeps one browser profile per test, so each test starts with an empty cache.
 */
const PLAN = buildOfflinePlan(
  {
    musicSrcs: tracks().map((t) => t.src),
    ambienceSrcs: ambiences().map((a) => a.src),
    videos: scenes().flatMap((s) =>
      Object.values(s.variants).map((v) => ({ src1080: v!.src1080, src720: v!.src720, src2160: v!.src2160 })),
    ),
  },
  '1080', // the desktop project is 1440 x 900 at 1x: 1080p
);
const N = PLAN.length;
const stateText = (done: number) => `${done} / ${N} tệp đã có trên máy`;

test.beforeEach(({ browserName: _b }, info) => {
  test.skip(info.project.name !== 'desktop', 'viewport-independent (service worker cache)');
  test.setTimeout(180_000);
});

async function openOffline(page: Page): Promise<Locator> {
  await start(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Dùng ngoại tuyến' }).click();
  await expect(dialog.getByTestId('offline-state')).toBeVisible();
  return dialog;
}

const cachedUrls = (page: Page) =>
  page.evaluate(async () =>
    (await (await caches.open('lofi-media-v2')).keys()).map((r) => new URL(r.url).pathname),
  );

test('Ngoại tuyến: danh sách đúng theo manifest, tải toàn bộ có tiến độ, đủ là dùng được khi mất mạng, xóa thì về 0', async ({
  page,
  context,
}) => {
  expect(N).toBeGreaterThan(20);
  const dialog = await openOffline(page);
  // playing the scene may already have cached a file or two, so only the total is fixed
  await expect(dialog.getByTestId('offline-state')).toHaveText(new RegExp(`^[0-9]+ / ${N} tệp`));
  await expect(dialog.getByTestId('offline-size')).toContainText('MB', { timeout: 20_000 }); // sizes measured before starting
  await expect(dialog.getByTestId('offline-size')).toContainText('Còn cần tải');
  for (const kind of ['music', 'ambience', 'video'])
    await expect(dialog.locator(`li[data-kind="${kind}"]`)).toContainText(
      ` / ${PLAN.filter((f) => f.kind === kind).length}`,
    );
  await expect(dialog.getByTestId('offline-nosw')).toHaveCount(0);

  await dialog.getByRole('button', { name: /^(Tải toàn bộ media|Tải tiếp)$/ }).click();
  await expect(dialog.getByRole('progressbar')).toBeVisible();
  await expect(dialog.getByTestId('offline-state')).toHaveText(stateText(N), { timeout: 150_000 });
  await expect(dialog.getByTestId('offline-size')).toContainText('Đã tải đủ');
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(dialog.getByRole('button', { name: /^(Tải toàn bộ media|Tải tiếp)$/ })).toBeDisabled();
  await expect(dialog.getByTestId('offline-storage')).toContainText('/');
  const urls = await cachedUrls(page);
  for (const f of PLAN) expect(urls, f.url).toContain(f.url);

  // without a network the cached files are served by the service worker, ranges included (media elements seek)
  await context.setOffline(true);
  const probe = await page.evaluate(
    async (list) => {
      const results: Record<string, number | string> = {};
      for (const u of [
        list[0]!,
        list.find((x) => x.includes('/ambience/'))!,
        list.find((x) => x.endsWith('.mp4'))!,
      ]) {
        const whole = await fetch(u);
        const range = await fetch(u, { headers: { Range: 'bytes=0-99' } });
        results[u] = `${whole.status}/${range.status}/${(await range.arrayBuffer()).byteLength}`;
      }
      return results;
    },
    PLAN.map((f) => f.url),
  );
  for (const v of Object.values(probe)) expect(v).toBe('200/206/100');
  await context.setOffline(false);

  await dialog.getByRole('button', { name: 'Xóa media đã tải' }).click();
  await expect(dialog.getByTestId('offline-state')).toHaveText(stateText(0));
  expect(
    (await cachedUrls(page)).filter((u) => u.startsWith('/assets/music') || u.startsWith('/assets/ambience')),
  ).toEqual([]);
});

test('Ngoại tuyến: tạm dừng giữ lại những tệp đã tải, "Tải tiếp" bỏ qua chúng và hoàn tất', async ({
  page,
  context,
}) => {
  // slow the music down so there is time to pause in the middle
  let slow = true;
  await context.route('**/assets/music/**/*.mp3', async (route) => {
    if (slow) await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => undefined); // the request may have been aborted by "pause"
  });
  const dialog = await openOffline(page);
  await dialog.getByRole('button', { name: /^(Tải toàn bộ media|Tải tiếp)$/ }).click();
  await expect(dialog.getByTestId('offline-now')).toBeVisible();
  await dialog.getByRole('button', { name: 'Tạm dừng' }).click();
  await expect(dialog.getByText(/Đã tạm dừng/)).toBeVisible();
  const first = (await cachedUrls(page)).filter((u) => u.startsWith('/assets/')).length;
  await expect(dialog.getByRole('button', { name: 'Tải tiếp' })).toBeEnabled();
  expect(first).toBeLessThan(N);

  slow = false;
  await dialog.getByRole('button', { name: 'Tải tiếp' }).click();
  await expect(dialog.getByTestId('offline-state')).toHaveText(stateText(N), { timeout: 150_000 });
  expect((await cachedUrls(page)).filter((u) => u.startsWith('/assets/')).length).toBeGreaterThanOrEqual(N);
});

test('Ngoại tuyến: một tệp lỗi không dừng cả gói; báo số tệp lỗi và thử lại được', async ({
  page,
  context,
}) => {
  let broken = true;
  await context.route('**/assets/ambience/wind.mp3', (route) =>
    broken ? route.fulfill({ status: 404, body: 'x' }) : route.continue(),
  );
  const dialog = await openOffline(page);
  await dialog.getByRole('button', { name: /^(Tải toàn bộ media|Tải tiếp)$/ }).click();
  await expect(dialog.getByTestId('offline-failed')).toHaveText(/1 tệp tải không được/, { timeout: 150_000 });
  await expect(dialog.getByTestId('offline-state')).toHaveText(stateText(N - 1)); // everything else arrived
  expect(await cachedUrls(page)).not.toContain('/assets/ambience/wind.mp3');

  broken = false;
  await dialog.getByRole('button', { name: 'Tải tiếp' }).click();
  await expect(dialog.getByTestId('offline-state')).toHaveText(stateText(N), { timeout: 60_000 });
  await expect(dialog.getByTestId('offline-failed')).toHaveCount(0);
});

test('Ngoại tuyến: chưa có service worker thì báo rõ và không cho tải', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Dùng ngoại tuyến' }).click();
  await expect(dialog.getByTestId('offline-nosw')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Tải toàn bộ media' })).toBeDisabled();
  await ctx.close();
});

test('Kiểm tra thiết bị: có dòng dung lượng lưu trữ', async ({ page }) => {
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  const row = dialog.locator('.row', { hasText: 'Dung lượng đã dùng / được phép' });
  await expect(row).toBeVisible();
  await expect(row).toContainText('/');
  await expect(row).not.toContainText('?');
});
