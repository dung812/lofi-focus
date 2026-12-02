import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { dockButton, openTodo, reloadApp, start } from './helpers';
import { MockSyncServer } from './syncMock';

// The sync server is a mock (tests/e2e/syncMock.ts); the real endpoint is tested against SQLite in tests/core.
test.use({ serviceWorkers: 'block' });

const row = (dialog: Locator, title: string) => dialog.locator('li[data-task]').filter({ hasText: title });

async function addTask(page: Page, title: string) {
  const dialog = await openTodo(page);
  const input = dialog.getByPlaceholder(/Thêm việc|Add a task/);
  await input.fill(title);
  await input.press('Enter');
  await expect(row(dialog, title)).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
}

async function openSync(page: Page): Promise<Locator> {
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Đồng bộ thiết bị' }).click();
  await expect(dialog.getByText('Không cần tài khoản')).toBeVisible();
  return dialog;
}

const status = (dialog: Locator) => dialog.getByTestId('sync-status');

async function createCode(page: Page): Promise<{ dialog: Locator; code: string }> {
  const dialog = await openSync(page);
  await dialog.getByRole('button', { name: 'Tạo mã và bật đồng bộ' }).click();
  await expect(status(dialog)).toContainText('Đã đồng bộ lúc');
  await dialog.getByRole('button', { name: 'Hiện mã' }).click();
  const code = (await dialog.getByTestId('sync-code').textContent())!.trim();
  expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){5}$/);
  return { dialog, code };
}

async function secondDevice(
  browser: Browser,
  mock: MockSyncServer,
  hash = '',
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  await mock.install(ctx);
  const page = await ctx.newPage();
  await start(page, {}, hash);
  return { ctx, page };
}

async function joinWith(page: Page, code: string): Promise<Locator> {
  const dialog = await openSync(page);
  await dialog.getByLabel('Mã đồng bộ').fill(code.toLowerCase().replaceAll('-', ' '));
  await dialog.getByRole('button', { name: 'Tham gia' }).click();
  await expect(status(dialog)).toContainText(/Đã đồng bộ lúc|Synced at/);
  return dialog;
}

test.describe('Đồng bộ: giao diện', () => {
  test('tạo mã: hiện mã ẩn mặc định, hiện khi bấm, chép mã / liên kết, có chữ giữ kín', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('denied')) },
        configurable: true,
      });
    });
    await start(page);
    const dialog = await openSync(page);
    await expect(dialog.getByRole('button', { name: 'Tham gia' })).toBeDisabled(); // nothing typed yet
    await dialog.getByRole('button', { name: 'Tạo mã và bật đồng bộ' }).click();
    await expect(status(dialog)).toContainText('Đã đồng bộ lúc');
    const code = dialog.getByTestId('sync-code');
    await expect(code).toHaveText(/^[•-]+$/); // hidden by default: it is a secret
    await dialog.getByRole('button', { name: 'Hiện mã' }).click();
    await expect(code).toHaveText(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){5}$/);
    await dialog.getByRole('button', { name: 'Ẩn mã' }).click();
    await expect(code).toHaveText(/^[•-]+$/);
    await expect(dialog.getByText('Giữ kín mã này')).toBeVisible();

    await dialog.getByRole('button', { name: 'Sao chép liên kết' }).click(); // clipboard is denied here
    await expect(dialog.getByLabel('Không sao chép tự động được. Hãy chép đoạn này:')).toHaveValue(
      /#sync=[0-9A-Z%-]+$/,
    );
    expect(mock.requests.map((r) => r.mode)).toEqual(['create', 'sync']);
  });

  test('mã sai: sai định dạng hoặc không tồn tại thì báo rõ và máy vẫn chưa bật đồng bộ', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    const dialog = await openSync(page);
    await dialog.getByLabel('Mã đồng bộ').fill('ABC');
    await dialog.getByRole('button', { name: 'Tham gia' }).click();
    await expect(dialog.getByTestId('sync-error')).toContainText('mã không đúng định dạng');
    expect(mock.requests).toHaveLength(0); // never sent

    await dialog.getByLabel('Mã đồng bộ').fill('00000-00000-00000-00000-00000-00000');
    await dialog.getByRole('button', { name: 'Tham gia' }).click();
    await expect(dialog.getByTestId('sync-error')).toContainText('mã không tồn tại');
    await expect(dialog.getByRole('button', { name: 'Tạo mã và bật đồng bộ' })).toBeVisible(); // still off
    expect(await page.evaluate(() => localStorage.getItem('lofi.sync'))).toBeNull();
  });

  test('vùng chạm đủ lớn và không tràn ngang ở cả hai trạng thái', async ({ page, context }, info) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    const check = async (label: string) => {
      const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      const min = coarse ? 48 : 44;
      const small = await page
        .getByRole('dialog')
        .locator('button, input')
        .evaluateAll(
          (els, m) =>
            els
              .filter((e) => (e as HTMLElement).offsetParent !== null)
              .map((e) => ({
                n: e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.tagName,
                r: e.getBoundingClientRect(),
              }))
              .filter(({ r }) => r.width > 0 && r.height > 0 && r.height < m - 0.5)
              .map(({ n, r }) => `${n}: ${Math.round(r.width)}×${Math.round(r.height)}`),
          min,
        );
      expect(small, `${info.project.name} ${label}`).toEqual([]);
      const over = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
        return [...document.querySelectorAll('[role="dialog"] *')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.right > d.right + 0.5;
        }).length;
      });
      expect(over, `${info.project.name} ${label} overflow`).toBe(0);
    };
    const dialog = await openSync(page);
    await page.waitForTimeout(500);
    await check('off');
    await dialog.getByRole('button', { name: 'Tạo mã và bật đồng bộ' }).click();
    await expect(status(dialog)).toContainText('Đã đồng bộ lúc');
    await dialog.getByRole('button', { name: 'Hiện mã' }).click();
    await check('on');
  });

  test('đổi sang tiếng Anh thì mọi nhãn đổi theo', async ({ page, context }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await dockButton(page, 'Cài đặt').click();
    await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sync devices' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Create a code and turn sync on' }).click();
    await expect(status(dialog)).toContainText('Synced at');
    await expect(dialog.getByRole('button', { name: 'Sync now' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Turn sync off on this device' })).toBeVisible();
  });
});

test.describe('Đồng bộ: hai thiết bị', () => {
  test.beforeEach(({ browserName: _b }, info) => {
    test.skip(info.project.name !== 'desktop', 'two browser contexts: run once');
  });

  test('việc ở máy này sang máy kia, thêm / sửa / xóa hai chiều, xóa không bị khôi phục', async ({
    page,
    context,
    browser,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await addTask(page, 'Viết báo cáo');
    await addTask(page, 'Dọn bàn');
    const { dialog: a, code } = await createCode(page);

    const b = await secondDevice(browser, mock);
    await addTask(b.page, 'Gọi điện cho khách'); // data that exists only on B before joining: merged, not lost
    const bDialog = await joinWith(b.page, code);
    await bDialog.getByRole('button', { name: 'Đóng' }).click();
    let todo = await openTodo(b.page);
    for (const t of ['Viết báo cáo', 'Dọn bàn', 'Gọi điện cho khách'])
      await expect(row(todo, t)).toBeVisible();
    await todo.getByRole('button', { name: 'Đóng' }).click();

    // A gets B's task after "sync now"
    await a.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(a)).toContainText('Đã đồng bộ lúc');
    await a.getByRole('button', { name: 'Đóng' }).click();
    const aTodo = await openTodo(page);
    await expect(row(aTodo, 'Gọi điện cho khách')).toBeVisible();

    // A deletes one: after both sync it is gone on B too and does not come back
    // (deleting lives in the task detail on the task board)
    await aTodo.getByRole('button', { name: 'Sửa: Dọn bàn' }).click();
    const board = page.getByRole('dialog', { name: 'Bảng việc' });
    await board
      .getByRole('article', { name: 'Chi tiết: Dọn bàn' })
      .getByRole('button', { name: 'Xóa', exact: true })
      .click();
    await board.getByRole('button', { name: 'Đóng Bảng việc' }).click();
    await expect(board).toHaveCount(0);
    await expect(row(aTodo, 'Dọn bàn')).toHaveCount(0);
    await aTodo.getByRole('button', { name: 'Đóng' }).click();
    const a2 = await openSync(page);
    await a2.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(a2)).toContainText('Đã đồng bộ lúc');

    const b2 = await openSync(b.page);
    await b2.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(b2)).toContainText('Đã đồng bộ lúc');
    await b2.getByRole('button', { name: 'Đóng' }).click();
    todo = await openTodo(b.page);
    await expect(row(todo, 'Viết báo cáo')).toBeVisible();
    await expect(row(todo, 'Dọn bàn')).toHaveCount(0);
    await b.ctx.close();
  });

  test('thay đổi trên máy tự được gửi đi sau vài giây (không cần bấm), và bật lại app vẫn tiếp tục đồng bộ', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await createCode(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    const before = mock.requests.length;
    await addTask(page, 'Tự đồng bộ');
    await expect.poll(() => mock.all('tasks').length, { timeout: 20_000 }).toBe(1);
    expect(mock.requests.length).toBeGreaterThan(before);

    // after a reload the code is still there and the app syncs on its own at start
    const n = mock.requests.length;
    await reloadApp(page);
    await expect.poll(() => mock.requests.length, { timeout: 15_000 }).toBeGreaterThan(n);
    const dialog = await openSync(page);
    await expect(dialog.getByTestId('sync-code')).toBeVisible();
    await expect(status(dialog)).toContainText('Đã đồng bộ lúc');
  });

  test('ngôn ngữ cũng được đồng bộ (cài đặt dùng chung một bản ghi)', async ({ page, context, browser }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await dockButton(page, 'Cài đặt').click();
    await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click(); // stamps the preferences
    await page.getByRole('dialog').getByRole('button', { name: 'Sync devices' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Create a code and turn sync on' }).click();
    await expect(status(page.getByRole('dialog'))).toContainText('Synced at');
    await page.getByRole('dialog').getByRole('button', { name: 'Show code' }).click();
    const code = (await page.getByTestId('sync-code').textContent())!.trim();

    const b = await secondDevice(browser, mock);
    await expect(b.page.getByRole('navigation').getByRole('button', { name: 'Sounds' })).toHaveCount(0); // Vietnamese
    await joinWith(b.page, code);
    await expect(b.page.getByRole('dialog').getByRole('button', { name: 'Sync now' })).toBeVisible(); // now English
    await b.ctx.close();
  });

  test('lỗi mạng / máy chủ: báo rõ, không mất dữ liệu, tự thử lại và đồng bộ được khi hết lỗi', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await addTask(page, 'Việc quan trọng');
    const { dialog } = await createCode(page);

    mock.failNext = 'abort';
    mock.failCount = 1;
    await dialog.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(dialog)).toContainText('Đang ngoại tuyến');
    await expect(status(dialog)).toHaveAttribute('data-status', 'offline');

    mock.failNext = 'html'; // e.g. the dev server, which answers every path with the page
    mock.failCount = 1;
    await dialog.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(dialog)).toContainText('không hiểu được');

    mock.failNext = 'rate_limited';
    mock.failCount = 1;
    await dialog.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(dialog)).toContainText('gửi quá nhiều lần');

    await dialog.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(status(dialog)).toContainText('Đã đồng bộ lúc');
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(row(await openTodo(page), 'Việc quan trọng')).toBeVisible();
    expect(mock.all('tasks')).toHaveLength(1);
  });

  test('mất mạng rồi có lại: thay đổi lúc ngoại tuyến được gửi khi online', async ({ page, context }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await createCode(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    // open the panel first: its code is loaded on demand, which needs the network
    const todo = await openTodo(page);
    await context.setOffline(true);
    mock.failNext = 'abort'; // routed requests never reach the network, so the mock must drop them itself
    mock.failCount = 1000;
    const input = todo.getByPlaceholder(/Thêm việc|Add a task/);
    await input.fill('Làm lúc ngoại tuyến');
    await input.press('Enter');
    await expect(row(todo, 'Làm lúc ngoại tuyến')).toBeVisible();
    await page.waitForTimeout(6000); // the debounced attempt fails
    expect(mock.all('tasks')).toHaveLength(0);
    mock.failNext = null;
    mock.failCount = 0;
    await context.setOffline(false); // the browser fires `online`: sync at once
    await expect.poll(() => mock.all('tasks').length, { timeout: 20_000 }).toBe(1);
  });

  test('liên kết #sync=: mở màn Đồng bộ với mã điền sẵn, chỉ tham gia sau khi xác nhận; liên kết hỏng được báo', async ({
    page,
    context,
    browser,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await addTask(page, 'Từ máy A');
    const { dialog, code } = await createCode(page);
    await dialog.getByRole('button', { name: 'Đồng bộ ngay' }).click();

    const b = await secondDevice(browser, mock, `#sync=${encodeURIComponent(code)}`);
    const bd = b.page.getByRole('dialog');
    await expect(bd.getByTestId('sync-link-pending')).toBeVisible();
    await expect(bd.getByLabel('Mã đồng bộ')).toHaveValue(code);
    expect(new URL(b.page.url()).hash).toBe(''); // the secret is not left in the address bar
    expect(mock.requests.filter((r) => r.mode === 'sync').length).toBeGreaterThan(0);
    const beforeJoin = mock.requests.length;
    await bd.getByRole('button', { name: 'Tham gia' }).click();
    await expect(status(bd)).toContainText('Đã đồng bộ lúc');
    expect(mock.requests.length).toBeGreaterThan(beforeJoin);
    await b.ctx.close();

    const bad = await secondDevice(browser, mock, '#sync=not-a-code');
    await expect(
      bad.page.getByRole('status').filter({ hasText: 'Liên kết đồng bộ không hợp lệ' }),
    ).toBeVisible();
    await expect(bad.page.getByRole('dialog')).toHaveCount(0);
    await bad.ctx.close();
  });

  test('tắt đồng bộ giữ nguyên dữ liệu trên máy; "xóa dữ liệu trên máy chủ" xóa sạch phía máy chủ', async ({
    page,
    context,
  }) => {
    const mock = new MockSyncServer();
    await mock.install(context);
    await start(page);
    await addTask(page, 'Ở lại máy');
    const { dialog } = await createCode(page);
    expect(mock.rowCount).toBeGreaterThan(0);

    await dialog.getByRole('button', { name: 'Tắt đồng bộ trên máy này' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Dữ liệu vẫn còn trên máy này');
    await dialog.getByRole('button', { name: 'Hủy' }).click();
    await expect(dialog.getByTestId('sync-code')).toBeVisible(); // cancelled

    await dialog.getByRole('button', { name: 'Xóa dữ liệu trên máy chủ' }).click();
    await dialog.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(dialog.getByRole('button', { name: 'Tạo mã và bật đồng bộ' })).toBeVisible();
    expect(mock.rowCount).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('lofi.sync'))).toBeNull();
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(row(await openTodo(page), 'Ở lại máy')).toBeVisible();
  });
});
