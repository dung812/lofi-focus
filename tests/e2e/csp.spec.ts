import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { headersFor, parseHeadersFile } from '../../src/core/headersFile';
import { dockButton, openMixer, setSlider, start } from './helpers';
import { MockSyncServer } from './syncMock';

/**
 * The deployed `public/_headers` gives the page a Content-Security-Policy. `vite preview` does not apply that file, so
 * these tests give the page document the very same headers (parsed with the same code the deploy check uses), then use the
 * whole app and fail on any CSP violation. If a feature ever needs something the policy forbids, this is where it shows.
 */
const rules = parseHeadersFile(readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8'));

async function withDeployedHeaders(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback(); // other routes (the sync mock) still apply
    const res = await route.fetch();
    const headers = { ...res.headers(), ...headersFor(rules, new URL(route.request().url()).pathname) };
    await route.fulfill({ response: res, headers });
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  page.on(
    'console',
    (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text()),
  );
  return violations;
}

const cspSeen = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

test.describe('Content-Security-Policy của bản deploy', () => {
  test.use({ serviceWorkers: 'block' });

  test('trang nhận đúng header từ _headers và dùng được toàn bộ app mà không vi phạm CSP', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    const violations = await withDeployedHeaders(page);
    const docResponse = page.waitForResponse((r) => r.request().resourceType() === 'document');
    const errors = await start(page, {
      mix: JSON.stringify({ v: 1, mood: 'chill', master: 70, music: 60, ambience: {} }),
    });
    const headers = (await docResponse).headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-content-type-options']).toBe('nosniff');

    // mixer: music + ambience + rain scene change (media element, Web Audio, video)
    const mixer = await openMixer(page);
    await setSlider(mixer.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 40);
    await expect(page.locator('video.on')).toHaveCount(1);
    await setSlider(mixer.getByRole('slider', { name: 'Gió', exact: true }), 30);
    await mixer.getByLabel('Tên preset').fill('CSP');
    await mixer.getByRole('button', { name: 'Lưu mix này' }).click();
    await expect(mixer.getByRole('button', { name: 'Áp dụng preset CSP' })).toBeVisible();
    await mixer.getByRole('button', { name: 'Đóng' }).click();

    // scenes, day / night
    await dockButton(page, 'Cảnh').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Chọn cảnh Gác xép' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await dockButton(page, 'Đổi ngày / đêm').click();

    // focus: the timer runs in a Worker, the todo list in IndexedDB
    await dockButton(page, 'Tập trung').click();
    const focus = page.getByRole('dialog');
    await expect(focus.getByTestId('timer-display')).toBeVisible();
    await focus
      .getByRole('button', { name: /Bắt đầu|Tiếp tục/ })
      .first()
      .click();
    await expect(focus.getByRole('button', { name: /Tạm dừng/ })).toBeVisible();
    await focus.getByRole('button', { name: 'Đóng' }).click();

    // every settings page, including the lazily loaded ones, and sync (connect-src) against the mock server
    for (const name of [
      'Pomodoro',
      'Dùng ngoại tuyến',
      'Dữ liệu và sao lưu',
      'Nhạc và giấy phép',
      'Kiểm tra thiết bị',
    ]) {
      await dockButton(page, 'Cài đặt').click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name }).first().click();
      await page.waitForTimeout(500); // the page's code is loaded on demand
      await dialog.getByRole('button', { name: 'Đóng' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0); // gone for good, so the next visit starts on the main page
    }
    await dockButton(page, 'Cài đặt').click();
    const settings = page.getByRole('dialog');
    await settings.getByRole('button', { name: 'Đồng bộ thiết bị' }).click();
    await settings.getByRole('button', { name: 'Tạo mã và bật đồng bộ' }).click();
    await expect(settings.getByTestId('sync-status')).toContainText('Đã đồng bộ lúc');

    expect(await cspSeen(page)).toEqual([]);
    expect(violations).toEqual([]);
    expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
  });

  test('nhập cảnh từ tệp hoạt động dưới CSP: ảnh và video từ blob: không bị chặn', async ({ page }) => {
    const violations = await withDeployedHeaders(page);
    await start(page);
    const sample = fileURLToPath(new URL('../../public/assets/scenes/chill-vibes', import.meta.url));
    await dockButton(page, 'Cảnh').click();
    const dialog = page.getByRole('dialog', { name: 'Chọn cảnh' });
    await dialog
      .getByTestId('scene-import-input')
      .setInputFiles(readdirSync(sample).map((n) => join(sample, n)));
    await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();
    await expect(dialog.locator('li[data-scene^="imported-"]')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.querySelector('video.on')?.getAttribute('src')), {
        timeout: 10_000,
      })
      .toMatch(/^blob:/);
    await expect
      .poll(() => page.evaluate(() => document.querySelector('img.poster')?.getAttribute('src')))
      .toMatch(/^blob:/);
    expect(await cspSeen(page)).toEqual([]);
    expect(violations).toEqual([]);
  });

  test('chính sách thật sự chặn: script nội tuyến và tài nguyên ngoài bị từ chối', async ({ page }) => {
    const violations = await withDeployedHeaders(page);
    await start(page);
    const result = await page.evaluate(async () => {
      const out: Record<string, string> = {};
      const s = document.createElement('script');
      s.textContent = 'window.__injected = true';
      document.body.appendChild(s);
      out.inline = String((window as unknown as { __injected?: boolean }).__injected === true);
      try {
        await fetch('https://example.com/');
        out.fetch = 'allowed';
      } catch {
        out.fetch = 'blocked';
      }
      return out;
    });
    expect(result).toEqual({ inline: 'false', fetch: 'blocked' });
    expect((await cspSeen(page)).length).toBeGreaterThanOrEqual(2);
    expect(violations.length).toBeGreaterThanOrEqual(1);
  });
});

test('service worker: đăng ký được dưới CSP (worker-src) ngay lần đầu mở, không vi phạm', async ({
  page,
}) => {
  const violations = await withDeployedHeaders(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
  expect(await cspSeen(page)).toEqual([]);
  expect(violations).toEqual([]);
});
