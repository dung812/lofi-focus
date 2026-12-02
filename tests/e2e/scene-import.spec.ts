import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dockButton, reloadApp, setSlider, shownVideo, start } from './helpers';

/**
 * "Nhập cảnh từ tệp": a scene is imported from files on the device and kept in the browser's storage. The classic Chill Vibes folder
 * of this repository is used as the sample (these files are never on the deployed server).
 */
test.use({ serviceWorkers: 'block' });

const SAMPLE = fileURLToPath(new URL('../../public/assets/scenes/chill-vibes', import.meta.url));
const sampleFiles = (filter: (name: string) => boolean = () => true) =>
  readdirSync(SAMPLE)
    .filter(filter)
    .map((n) => join(SAMPLE, n));

const DRY = JSON.stringify({
  v: 1,
  mood: 'chill',
  master: 70,
  music: 60,
  shuffle: true,
  repeat: false,
  ambience: {},
});

async function openScenes(page: Page): Promise<Locator> {
  await dockButton(page, 'Cảnh').click();
  const dialog = page.getByRole('dialog', { name: 'Chọn cảnh' });
  await expect(dialog).toBeVisible();
  return dialog;
}

const imported = (dialog: Locator) => dialog.locator('li[data-scene^="imported-"]');

async function importScene(page: Page, name: string, files = sampleFiles()): Promise<Locator> {
  const dialog = await openScenes(page);
  await dialog.getByTestId('scene-import-input').setInputFiles(files);
  await dialog.getByLabel('Tên cảnh').fill(name);
  await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();
  await expect(imported(dialog).filter({ hasText: name })).toBeVisible();
  return dialog;
}

test('nhập cảnh từ thư mục: nhận ra đủ 12 tệp, cảnh xuất hiện, được chọn ngay và phát từ bộ nhớ của trình duyệt', async ({
  page,
}) => {
  const posts: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && posts.push(r.url()));
  const errors = await start(page, { mix: DRY });
  const dialog = await openScenes(page);
  await expect(dialog.getByTestId('scene-import')).toBeVisible();
  await dialog.getByTestId('scene-import-input').setInputFiles(sampleFiles());
  await expect(dialog.getByTestId('scene-import-found')).toContainText('Nhận ra 12 tệp');
  await expect(dialog.getByTestId('scene-import-found')).toContainText('ngày, đêm, mưa ngày, mưa đêm');
  await dialog.getByLabel('Tên cảnh').fill('Chill Vibes (nhập)');
  await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();

  const card = imported(dialog).filter({ hasText: 'Chill Vibes (nhập)' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Nhập từ máy này');
  await expect(card.getByRole('button', { name: /^Chọn cảnh/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Đã nhập cảnh' })).toBeVisible();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/^blob:/);
  expect(await page.evaluate(() => document.querySelector('img.poster')?.getAttribute('src'))).toMatch(
    /^blob:/,
  );
  expect(posts).toEqual([]); // nothing was uploaded anywhere
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);

  // day / night and the rain still switch (to other files of the imported scene)
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  const night = await shownVideo(page);
  await dockButton(page, 'Đổi ngày / đêm').click();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toBe(night);
  expect(await shownVideo(page)).toMatch(/^blob:/);
  const day = await shownVideo(page);
  await dockButton(page, 'Âm thanh').click();
  await setSlider(page.getByRole('dialog').getByRole('slider', { name: 'Mưa thành phố', exact: true }), 40);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toBe(day);
  expect(await shownVideo(page)).toMatch(/^blob:/);
});

test('cảnh đã nhập vẫn còn sau khi tải lại và vẫn đang được chọn; xóa thì trở về cảnh mặc định và không quay lại', async ({
  page,
}) => {
  await start(page, { mix: DRY });
  let dialog = await importScene(page, 'Cảnh thử');
  await dialog.getByRole('button', { name: 'Đóng' }).click();

  await reloadApp(page);
  await expect.poll(() => shownVideo(page), { timeout: 15_000 }).toMatch(/^blob:/); // restored from the browser's storage
  dialog = await openScenes(page);
  const card = imported(dialog).filter({ hasText: 'Cảnh thử' });
  await expect(card.getByRole('button', { name: /^Chọn cảnh/ })).toHaveAttribute('aria-pressed', 'true');

  await card.getByRole('button', { name: 'Xóa cảnh Cảnh thử khỏi thiết bị này' }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'Xóa cảnh "Cảnh thử"' })).toBeVisible();
  await dialog.getByRole('alert').getByRole('button', { name: 'Hủy' }).click();
  await expect(card).toBeVisible(); // cancelled
  await card.getByRole('button', { name: 'Xóa cảnh Cảnh thử khỏi thiết bị này' }).click();
  await dialog.getByRole('alert').getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(imported(dialog)).toHaveCount(0);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toContain('/assets/scenes/'); // the default scene again

  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await reloadApp(page);
  dialog = await openScenes(page);
  await expect(imported(dialog)).toHaveCount(0);
});

test('chỉ nhập một phần (ngày: ảnh + video 720p): vẫn dùng được, các biến thể thiếu giữ cảnh ngày, không lỗi', async ({
  page,
}) => {
  const errors = await start(page, { mix: DRY });
  const dialog = await openScenes(page);
  await dialog
    .getByTestId('scene-import-input')
    .setInputFiles(sampleFiles((n) => n === 'day.webp' || n === 'day.720.mp4' || n === 'night.webp'));
  await expect(dialog.getByTestId('scene-import-found')).toContainText('Nhận ra 2 tệp');
  await expect(dialog.getByTestId('scene-import-found')).toContainText('ngày');
  await expect(dialog.getByTestId('scene-import-found')).not.toContainText('đêm');
  await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();
  await expect(imported(dialog)).toHaveCount(1);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/^blob:/);
  const before = await shownVideo(page);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dockButton(page, 'Đổi ngày / đêm').click(); // there is no night variant: the day video stays
  await page.waitForTimeout(1500);
  expect(await shownVideo(page)).toBe(before);
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('tệp không đúng: báo lý do rõ, không nhập gì', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openScenes(page);
  const input = dialog.getByTestId('scene-import-input');

  await input.setInputFiles([
    { name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('xin chào') },
  ]);
  await expect(dialog.getByTestId('scene-import-error')).toContainText('Không thấy tệp nào đúng tên');
  await dialog.getByRole('button', { name: 'Hủy' }).click();

  await input.setInputFiles(sampleFiles((n) => n === 'day.webp')); // a picture with no video
  await expect(dialog.getByTestId('scene-import-error')).toContainText(
    'cần một ảnh .webp và ít nhất một video',
  );
  await dialog.getByRole('button', { name: 'Hủy' }).click();

  // a file that only has the right name but is not an image / video (the browser says so) is not accepted either
  await input.setInputFiles([
    { name: 'day.webp', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') },
    { name: 'day.1080.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(100) },
  ]);
  await expect(dialog.getByTestId('scene-import-error')).toBeVisible();
  await expect(imported(dialog)).toHaveCount(0);
});

test('đổi sang tiếng Anh thì nhãn nhập cảnh đổi theo; vùng chạm đủ lớn, không tràn ngang', async ({
  page,
}, info) => {
  await start(page, { mix: DRY });
  const dialog = await openScenes(page);
  await dialog.getByTestId('scene-import-input').setInputFiles(sampleFiles());
  await page.waitForTimeout(400);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const small = await dialog
    .getByTestId('scene-import')
    .locator('button, input[type="text"]')
    .evaluateAll(
      (els, m) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => ({ n: e.textContent?.trim() || e.tagName, h: e.getBoundingClientRect().height }))
          .filter((x) => x.h < m - 0.5)
          .map((x) => `${x.n}: ${Math.round(x.h)}`),
      min,
    );
  expect(small, info.project.name).toEqual([]);
  const over = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[role="dialog"] *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.right > d.right + 0.5;
    }).length;
  });
  expect(over, info.project.name).toBe(0);

  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Scenes', exact: true }).click();
  const en = page.getByRole('dialog', { name: 'Choose a scene' });
  await expect(en.getByRole('heading', { name: 'Import a scene from files' })).toBeVisible();
  await expect(en.getByRole('button', { name: 'Choose scene files…' })).toBeVisible();
});

test('hộp hướng dẫn "Cách chuẩn bị tệp cảnh": mở giữa màn hình, nói rõ tệp bắt buộc và ví dụ, đóng bằng nút / Esc / bấm ra ngoài', async ({
  page,
}) => {
  await start(page, { mix: DRY });
  const dialog = await openScenes(page);
  const link = dialog.getByRole('button', { name: 'Cách chuẩn bị tệp cảnh' });
  await expect(link).toBeVisible();
  await link.click();

  const help = page.getByTestId('scene-import-help');
  await expect(help).toBeVisible();
  await expect(help.getByRole('heading', { name: 'Chuẩn bị tệp cho cảnh của bạn' })).toBeVisible();
  await expect(help).toContainText('Bắt buộc (tối thiểu)');
  await expect(help).toContainText('day.webp (ảnh) và day.mp4 (video)');
  await expect(help).toContainText('.2160 (4K) sẽ bị bỏ qua');
  await expect(help.getByTestId('scene-help-minimal').locator('li')).toHaveText(['day.webp', 'day.mp4']);
  await expect(help.getByTestId('scene-help-full').locator('li')).toHaveCount(12);
  // it is in the middle of the window and fits inside it
  const box = (await help.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
  expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2);
  await expect(help.getByRole('button', { name: 'Đóng' }).first()).toBeFocused(); // focus moved into the dialog

  // Esc closes the help only (the scene panel stays), and the link gets the focus back
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(link).toBeFocused();

  // the close button and a tap outside close it as well
  await link.click();
  await page.getByTestId('scene-import-help').getByRole('button', { name: 'Đóng' }).last().click();
  await expect(page.getByTestId('scene-import-help')).toHaveCount(0);
  await link.click();
  await page.mouse.click(3, 3);
  await expect(page.getByTestId('scene-import-help')).toHaveCount(0);
});

test('hộp hướng dẫn có tiếng Anh và nội dung cuộn được khi màn hình thấp', async ({ page }) => {
  await start(page, { mix: DRY });
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Scenes', exact: true }).click();
  await page.getByRole('button', { name: 'How to prepare the scene files' }).click();
  const help = page.getByTestId('scene-import-help');
  await expect(help.getByRole('heading', { name: 'Prepare the files for your scene' })).toBeVisible();
  await expect(help).toContainText('Required (the minimum)');
  await expect(help).toContainText('.2160 (4K) files are ignored');
  // the last paragraph is reachable by scrolling, whatever the height of the window
  await help.getByText('Each device imports once.').scrollIntoViewIfNeeded();
  await expect(help.getByText('Each device imports once.')).toBeInViewport();
});

test('nhập cảnh với tên đơn giản day.mp4 / night.mp4 (một chất lượng video, tệp 4K bị bỏ qua) hoạt động', async ({
  page,
}) => {
  const errors = await start(page, { mix: DRY });
  const read = (name: string) => readFileSync(join(SAMPLE, name));
  const dialog = await openScenes(page);
  await dialog.getByTestId('scene-import-input').setInputFiles([
    { name: 'day.webp', mimeType: 'image/webp', buffer: read('day.webp') },
    { name: 'day.mp4', mimeType: 'video/mp4', buffer: read('day.720.mp4') },
    { name: 'night.webp', mimeType: 'image/webp', buffer: read('night.webp') },
    { name: 'night.mp4', mimeType: 'video/mp4', buffer: read('night.720.mp4') },
    { name: 'day.2160.mp4', mimeType: 'video/mp4', buffer: read('day.720.mp4') },
  ]);
  await expect(dialog.getByTestId('scene-import-found')).toContainText('Nhận ra 4 tệp');
  await expect(dialog.getByTestId('scene-import-found')).toContainText('ngày, đêm');
  await dialog.getByLabel('Tên cảnh').fill('Cảnh đơn giản');
  await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();
  await expect(imported(dialog).filter({ hasText: 'Cảnh đơn giản' })).toBeVisible();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/^blob:/);
  const night = await shownVideo(page);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await dockButton(page, 'Đổi ngày / đêm').click();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toBe(night);
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});
