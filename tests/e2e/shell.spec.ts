import { expect, test, type Page } from '@playwright/test';

const EXPECTED_LAYOUT: Record<string, { layout: string; panel: string }> = {
  phone: { layout: 'phone', panel: 'sheet' },
  'tablet-landscape': { layout: 'tablet', panel: 'floating' },
  'tablet-portrait': { layout: 'tablet', panel: 'sheet' },
  desktop: { layout: 'desktop', panel: 'floating' },
};

async function start(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  return errors;
}

test('bố cục đúng theo thiết bị và không tràn ngang', async ({ page }, info) => {
  const errors = await start(page);
  const want = EXPECTED_LAYOUT[info.project.name]!;
  const ds = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  expect(ds.layout).toBe(want.layout);
  expect(ds.panel).toBe(want.panel);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('dock: vùng chạm đủ lớn khi dùng cảm ứng', async ({ page }, info) => {
  await start(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const boxes = await page
    .getByRole('navigation')
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
  expect(boxes.length).toBeGreaterThanOrEqual(5);
  for (const b of boxes) {
    expect(b.width, `${info.project.name} width`).toBeGreaterThanOrEqual(min - 0.5);
    expect(b.height, `${info.project.name} height`).toBeGreaterThanOrEqual(min - 0.5);
  }
});

test('mở và đóng panel Cài đặt, đổi ngôn ngữ ngay lập tức', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Ngôn ngữ')).toBeVisible();

  await dialog.getByRole('radio', { name: 'English' }).click();
  await expect(dialog.getByText('Language')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Sounds' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
});

test('bottom sheet mở ở mức cao nhất; hạ xuống nửa thì phần thân vẫn nằm trong màn hình', async ({
  page,
}) => {
  await start(page);
  test.skip(
    (await page.evaluate(() => document.documentElement.dataset.panel)) !== 'sheet',
    'sheet layouts only',
  );
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  const dialog = page.getByRole('dialog');
  const vh = page.viewportSize()!.height;
  const settledTop = async () => {
    let last = -1;
    await expect
      .poll(async () => {
        const y = (await dialog.boundingBox())!.y;
        const settled = Math.abs(y - last) < 0.5;
        last = y;
        return settled;
      })
      .toBe(true);
    return last;
  };
  // full snap = 92 % of the viewport: only a thin strip of the scene is left above it
  expect(await settledTop()).toBeLessThan(vh * 0.1);

  const handle = dialog.getByRole('slider', { name: 'Cài đặt' });
  await expect(handle).toHaveAttribute('aria-valuenow', '2');
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect(handle).toHaveAttribute('aria-valuenow', '1');
  const top = await settledTop();
  expect(top).toBeGreaterThan(vh * 0.3);
  const body = await dialog.locator('.body').evaluate((e) => e.getBoundingClientRect().bottom);
  expect(body).toBeLessThanOrEqual(vh + 1);
});

test('đổi ngày / đêm đổi biến thể video, không để lại hai video cùng phát', async ({ page }) => {
  await start(page);
  await page.waitForFunction(() => [...document.querySelectorAll('video')].some((v) => v.src && !v.paused));
  const before = await page.evaluate(() =>
    [...document.querySelectorAll('video')].filter((v) => v.src && !v.paused).map((v) => v.src),
  );
  await page.getByRole('button', { name: 'Đổi ngày / đêm' }).click();
  await page.waitForFunction(
    (old) => [...document.querySelectorAll('video')].some((v) => v.src && !v.paused && v.src !== old[0]),
    before,
  );
  await page.waitForTimeout(1600); // chờ crossfade xong và video cũ được pause
  const playing = await page.evaluate(
    () => [...document.querySelectorAll('video')].filter((v) => v.src && !v.paused).length,
  );
  expect(playing).toBe(1);
});

test('trang Kiểm tra thiết bị hiện số đo thật của khung nhìn', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  await page.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  const size = await page.evaluate(
    () => `${Math.round(visualViewport!.width)} × ${Math.round(visualViewport!.height)}`,
  );
  await expect(page.getByRole('dialog').getByText(size, { exact: true })).toBeVisible();
});

test('manifest PWA hợp lệ và icon tải được', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const res = await request.get(href!);
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe('standalone');
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  for (const icon of m.icons) expect((await request.get('/' + icon.src)).ok()).toBe(true);
});

test('dock nằm gọn trong màn hình: mọi nút nằm trong khung dock và trong viewport', async ({ page }) => {
  await start(page);
  await page.waitForTimeout(300);
  const vp = page.viewportSize()!;
  const nav = (await page.getByRole('navigation').boundingBox())!;
  expect(nav.x).toBeGreaterThanOrEqual(0);
  expect(nav.x + nav.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(nav.y + nav.height).toBeLessThanOrEqual(vp.height + 0.5);
  const boxes = await page
    .getByRole('navigation')
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(nav.x - 0.5);
    expect(b.right).toBeLessThanOrEqual(nav.x + nav.width + 0.5);
    expect(b.top).toBeGreaterThanOrEqual(nav.y - 0.5);
    expect(b.bottom).toBeLessThanOrEqual(nav.y + nav.height + 0.5);
  }
  // no caption is cut off ("Toàn màn hình" used to spill out of the dock on phones)
  const clipped = await page
    .getByRole('navigation')
    .locator('.cap')
    .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(clipped).toEqual([]);
});
