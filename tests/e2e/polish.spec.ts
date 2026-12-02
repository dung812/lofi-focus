import { expect, test, type Page } from '@playwright/test';
import { allPacks } from '../../src/content';
import { dockButton, reloadApp, start } from './helpers';

test.use({ serviceWorkers: 'block' });

const coachCard = (page: Page) => page.getByRole('region', { name: 'Gợi ý sử dụng' });
const dayNightLabel = (page: Page) =>
  page.getByRole('navigation').getByRole('button', { name: 'Đổi ngày / đêm' }).locator('.cap');

async function openSettings(page: Page) {
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('Gợi ý lần đầu', () => {
  test('3 gợi ý lần lượt (âm thanh, tập trung, ngày/đêm), chỉ hiện một lần, xem lại được trong Cài đặt', async ({
    page,
  }) => {
    await start(page, { coach: true });
    const card = coachCard(page);
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card.getByTestId('coach-text')).toContainText('Trộn nhạc và âm thanh nền');
    await expect(card).toContainText('Gợi ý 1/3');
    await expect(dockButton(page, 'Âm thanh')).toHaveClass(/coach-target/); // the button it points at

    await card.getByRole('button', { name: 'Tiếp' }).click();
    await expect(card.getByTestId('coach-text')).toContainText('pomodoro');
    await expect(dockButton(page, 'Tập trung')).toHaveClass(/coach-target/);
    await expect(dockButton(page, 'Âm thanh')).not.toHaveClass(/coach-target/);

    await card.getByRole('button', { name: 'Tiếp' }).click();
    await expect(card.getByTestId('coach-text')).toContainText('ban ngày hoặc ban đêm');
    await card.getByRole('button', { name: 'Đã hiểu' }).click();
    await expect(card).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('lofi.coach'))).toBe('1');

    // shown once: after a reload it stays away
    await reloadApp(page);
    await page.waitForTimeout(1500);
    await expect(card).toHaveCount(0);

    // ... but Settings can show it again
    const dialog = await openSettings(page);
    await dialog.getByRole('button', { name: 'Xem lại gợi ý lần đầu' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(coachCard(page)).toBeVisible({ timeout: 5_000 });
    await expect(coachCard(page)).toContainText('Gợi ý 1/3');
  });

  test('"Bỏ qua" và phím Esc tắt hẳn; mở một bảng điều khiển cũng tắt', async ({ page }) => {
    await start(page, { coach: true });
    await expect(coachCard(page)).toBeVisible({ timeout: 5_000 });
    await coachCard(page).getByRole('button', { name: 'Bỏ qua' }).click();
    await expect(coachCard(page)).toHaveCount(0);

    await reloadApp(page);
    await page.waitForTimeout(1500);
    await expect(coachCard(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('lofi.coach'))).toBe('1');

    await page.evaluate(() => localStorage.setItem('lofi.coach', '0'));
    await reloadApp(page);
    await expect(coachCard(page)).toBeVisible({ timeout: 5_000 });
    await page.keyboard.press('Escape');
    await expect(coachCard(page)).toHaveCount(0);

    await page.evaluate(() => localStorage.setItem('lofi.coach', '0'));
    await reloadApp(page);
    await expect(coachCard(page)).toBeVisible({ timeout: 5_000 });
    await dockButton(page, 'Âm thanh').click();
    await expect(coachCard(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('lofi.coach'))).toBe('1');
  });

  test('thẻ nằm gọn trong màn hình, không che nút nó chỉ tới, nút đủ lớn (4 kích thước)', async ({
    page,
  }, info) => {
    await start(page, { coach: true });
    const card = coachCard(page);
    await expect(card).toBeVisible({ timeout: 5_000 });
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    const min = coarse ? 48 : 44;
    const vp = page.viewportSize()!;
    for (const [i, name] of (['Âm thanh', 'Tập trung', 'Ban ngày|Ban đêm'] as const).entries()) {
      await page.waitForTimeout(300);
      const box = (await card.boundingBox())!;
      const target =
        i < 2
          ? await dockButton(page, name).boundingBox()
          : await page.locator('[data-coach="daynight"]').boundingBox();
      const where = `${info.project.name} step ${i + 1}`;
      expect(box.x, where).toBeGreaterThanOrEqual(0);
      expect(box.y, where).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, where).toBeLessThanOrEqual(vp.width + 0.5);
      expect(box.y + box.height, where).toBeLessThanOrEqual(vp.height + 0.5);
      const overlap =
        target!.x < box.x + box.width &&
        target!.x + target!.width > box.x &&
        target!.y < box.y + box.height &&
        target!.y + target!.height > box.y;
      expect(overlap, `${where}: the card must not cover its own button`).toBe(false);
      for (const b of await card.getByRole('button').all()) {
        const r = (await b.boundingBox())!;
        expect(r.height, where).toBeGreaterThanOrEqual(min - 0.5);
      }
      if (i < 2) await card.getByRole('button', { name: 'Tiếp' }).click();
    }
  });

  test('đổi sang tiếng Anh thì gợi ý đổi theo', async ({ page }) => {
    await start(page, { coach: true });
    await expect(coachCard(page)).toBeVisible({ timeout: 5_000 });
    await page.evaluate(() => {
      localStorage.setItem('lofi.lang', 'en');
      localStorage.setItem('lofi.coach', '0');
    });
    await page.reload();
    await page.getByRole('button', { name: /Tap to start/ }).click();
    const card = page.getByRole('region', { name: 'Usage hints' });
    await expect(card).toBeVisible({ timeout: 5_000 });
    await expect(card).toContainText('Hint 1/3');
    await expect(card.getByRole('button', { name: 'Next' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Skip' })).toBeVisible();
  });
});

test.describe('Tự đổi ngày / đêm', () => {
  const AUTO = JSON.stringify({ v: 3, autoDayNight: true });

  test('theo giờ máy: ban ngày 6-18 giờ, tự chuyển đúng lúc 18:00, tắt khi bấm nút ngày/đêm', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 10, 29, 17, 59, 40) });
    await start(page, { settings: AUTO });
    await expect(dayNightLabel(page)).toHaveText('Ban ngày');
    await page.clock.fastForward('00:30'); // 18:00:10
    await expect(dayNightLabel(page)).toHaveText('Ban đêm');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).timeOfDay)).toBe(
      'night',
    );

    await page.clock.fastForward('12:00:00'); // 06:00:10 next day
    await expect(dayNightLabel(page)).toHaveText('Ban ngày');

    // choosing by hand wins and switches the automatic mode off
    await dockButton(page, 'Đổi ngày / đêm').click();
    await expect(dayNightLabel(page)).toHaveText('Ban đêm');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).autoDayNight)).toBe(
      false,
    );
    await page.clock.fastForward('13:00:00');
    await expect(dayNightLabel(page)).toHaveText('Ban đêm'); // no longer follows the clock
  });

  test('mặc định tắt; bật trong Cài đặt thì cảnh theo giờ ngay, và còn nguyên sau khi tải lại', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 10, 29, 9, 0, 0) });
    await start(page, { settings: JSON.stringify({ v: 3, timeOfDay: 'night' }) });
    await expect(dayNightLabel(page)).toHaveText('Ban đêm'); // off by default: nothing moved it
    const dialog = await openSettings(page);
    const toggle = dialog.getByRole('switch', { name: 'Tự đổi ngày / đêm theo giờ máy' });
    await expect(toggle).not.toBeChecked();
    await dialog.locator('label', { hasText: 'Tự đổi ngày / đêm theo giờ máy' }).click(); // the visible row, like a user
    await expect(toggle).toBeChecked();
    await expect(dayNightLabel(page)).toHaveText('Ban ngày'); // 09:00
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await reloadApp(page);
    await expect(dayNightLabel(page)).toHaveText('Ban ngày');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).autoDayNight)).toBe(
      true,
    );
  });
});

test.describe('Đóng gói', () => {
  test('Cài đặt hiện phiên bản và ngày dựng; Nhạc và giấy phép liệt kê các nguồn asset', async ({ page }) => {
    await start(page);
    const dialog = await openSettings(page);
    await expect(dialog.getByTestId('app-version')).toHaveText(
      /^Lofi Focus phiên bản \d+\.\d+\.\d+ \(bản dựng \d{4}-\d{2}-\d{2}\)$/,
    );
    await dialog.getByRole('button', { name: 'Nhạc và giấy phép' }).click();
    const packs = dialog.getByTestId('credits-packs');
    await expect(packs.locator('li[data-pack]')).toHaveCount(allPacks.length); // this is the local build: every pack is listed
    await expect(packs.locator('li[data-pack="core"]')).toContainText('Hình ảnh gốc');
    await expect(packs.locator('li[data-pack="ambience-sounds"]')).toContainText('Âm hiệu ứng');
    await expect(packs.locator('li[data-pack="local-scenes"]')).toContainText('Chỉ dùng cá nhân');
    await expect(packs.locator('li[data-pack="cc-music"]')).toContainText('Đang bật');
  });

  test('bản production: manifest, service worker và icon có mặt, trang không có lỗi hay tệp 404 khi tải', async ({
    page,
    request,
  }) => {
    const bad: string[] = [];
    page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
    const errors = await start(page);
    expect((await request.get('/sw.js')).ok()).toBe(true);
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest.name).toBe('Lofi Focus');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    expect(await page.evaluate(() => document.title)).toContain('Lofi Focus');
    // the picture index.html asks for first is the default scene's, with its real path (no placeholder left)
    const preload = await page.evaluate(() =>
      document.querySelector('link[rel="preload"][as="image"]')?.getAttribute('href'),
    );
    expect(preload).toMatch(/^\/assets\/scenes\/chill-porch\/night\.webp$/);
    expect((await request.get(preload!)).ok()).toBe(true);
    expect(bad.filter((u) => !u.includes('favicon.ico'))).toEqual([]);
    expect(errors.filter((e) => !e.includes('favicon'))).toEqual([]);
  });
});
