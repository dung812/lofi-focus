import { expect, test, type Locator } from '@playwright/test';
import { openTodo, readIdb, reloadApp, seedIdb, start } from './helpers';

/**
 * The "To-do" tab of the Focus panel: only today's tasks, quick add and the way into the task board. Everything else
 * (views, sorting, details, Kanban…) is covered by workspace.spec.ts.
 */

// The service worker is covered by sw-media.spec.ts; it only gets in the way here.
test.use({ serviceWorkers: 'block' });

const add = async (dialog: Locator, title: string) => {
  const input = dialog.getByPlaceholder(/Thêm việc|Add a task/);
  await input.fill(title);
  await input.press('Enter');
  await expect(input).toHaveValue('');
};

const row = (dialog: Locator, title: string) => dialog.locator('li[data-task]').filter({ hasText: title });

const rec = (over: Record<string, unknown>) => ({
  note: '',
  kind: 'seasonal',
  priority: 1,
  weekdays: 0,
  status: 'todo',
  dueDate: null,
  estimateMin: null,
  completedAt: null,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  tagIds: [],
  ...over,
});

test('Todo: thêm nhanh bằng Enter, tiến độ hôm nay, đánh dấu xong, và còn nguyên sau khi tải lại', async ({
  page,
}) => {
  const errors = await start(page);
  const dialog = await openTodo(page);
  await expect(dialog.getByText('Hôm nay chưa có việc nào')).toBeVisible();

  await add(dialog, 'Viết báo cáo');
  await add(dialog, '   Đọc   sách  '); // spaces are cleaned
  await expect(row(dialog, 'Đọc sách')).toBeVisible();
  await expect(dialog.getByTestId('today-progress')).toContainText('0/2 việc hôm nay');

  await dialog.getByRole('button', { name: 'Đánh dấu xong: Viết báo cáo' }).click();
  await expect(dialog.getByTestId('today-progress')).toContainText('1/2 việc hôm nay');
  await expect(dialog.getByRole('button', { name: 'Mở lại: Viết báo cáo' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await reloadApp(page);
  const again = await openTodo(page);
  await expect(row(again, 'Viết báo cáo')).toBeVisible();
  await expect(again.getByTestId('today-progress')).toContainText('1/2 việc hôm nay');
  const tasks = await readIdb<{ title: string; status: string; kind: string }>(page, 'tasks');
  expect(tasks.map((t) => t.title).sort()).toEqual(['Viết báo cáo', 'Đọc sách']);
  // added from the panel = a seasonal task already in progress, so it shows up in Today
  expect(tasks.find((t) => t.title === 'Đọc sách')).toMatchObject({ kind: 'seasonal', status: 'doing' });
  expect(tasks.find((t) => t.title === 'Viết báo cáo')).toMatchObject({ status: 'done' });
  expect(errors).toEqual([]);
});

test('Todo: cú pháp nhanh trong panel — #tag mới, !cao, *backlog báo "đã thêm vào Backlog"', async ({
  page,
}) => {
  await start(page);
  const dialog = await openTodo(page);
  const input = dialog.getByPlaceholder(/Thêm việc/);
  await input.fill('Gọi khách hàng #Công_việc !cao ~45');
  // live chips show what the tokens mean before Enter
  await expect(dialog.getByText('#Công việc', { exact: true })).toBeVisible();
  await input.press('Enter');
  const r = row(dialog, 'Gọi khách hàng');
  await expect(r).toContainText('Công việc');
  await expect(r.getByTitle('Cao')).toBeVisible();

  await add(dialog, 'Ý tưởng sau *backlog');
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã thêm "Ý tưởng sau" vào Backlog' }),
  ).toBeVisible();
  await expect(row(dialog, 'Ý tưởng sau')).toHaveCount(0); // not a today task

  const tasks = await readIdb<{ title: string; priority: number; estimateMin: number; status: string }>(
    page,
    'tasks',
  );
  expect(tasks.find((t) => t.title === 'Gọi khách hàng')).toMatchObject({ priority: 2, estimateMin: 45 });
  expect(tasks.find((t) => t.title === 'Ý tưởng sau')).toMatchObject({ status: 'backlog' });
  const tags = await readIdb<{ name: string }>(page, 'tags');
  expect(tags.map((t) => t.name)).toEqual(['Công việc']);
});

test('Todo: việc hằng ngày tự reset sang ngày mới (đồng hồ giả), việc thời vụ thì không', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 12, 0, 0) });
  await start(page);
  const dialog = await openTodo(page);
  await add(dialog, 'Tập thể dục *hangngay'); // a daily task, every day
  await add(dialog, 'Báo cáo');
  await expect(dialog.getByTestId('today-progress')).toContainText('0/2');

  await dialog.getByRole('button', { name: 'Đánh dấu xong: Tập thể dục' }).click();
  await dialog.getByRole('button', { name: 'Đánh dấu xong: Báo cáo' }).click();
  await expect(dialog.getByTestId('today-progress')).toContainText('2/2');
  const checks = await readIdb<{ date: string; done: boolean }>(page, 'checks');
  expect(checks).toEqual([expect.objectContaining({ date: '2026-11-20', done: true })]);

  await page.clock.fastForward('13:00:00'); // past midnight → 21/11
  await expect(dialog.getByRole('button', { name: 'Đánh dấu xong: Tập thể dục' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  // the seasonal task stays done: only daily ticks are per day
  const tasks = await readIdb<{ title: string; status: string }>(page, 'tasks');
  expect(tasks.find((t) => t.title === 'Báo cáo')).toMatchObject({ status: 'done' });
});

test('Todo: tự lưu trữ việc đã xong sau N ngày khi bật trong Cài đặt', async ({ page }) => {
  const old = Date.now() - 5 * 86_400_000;
  await start(page, { settings: JSON.stringify({ v: 3, pomodoro: { autoArchiveDays: 3 } }) });
  await seedIdb(page, {
    tasks: [
      rec({ id: 'o1', title: 'Việc cũ', status: 'done', completedAt: old }),
      rec({ id: 'o2', title: 'Việc mới xong', status: 'done', completedAt: Date.now() }),
    ],
  });
  await reloadApp(page);
  await expect
    .poll(
      async () =>
        (await readIdb<{ id: string; archivedAt: number | null }>(page, 'tasks')).find((t) => t.id === 'o1')
          ?.archivedAt,
    )
    .not.toBeNull();
  const after = await readIdb<{ id: string; archivedAt: number | null }>(page, 'tasks');
  expect(after.find((t) => t.id === 'o2')!.archivedAt).toBeNull();
});

test('Todo: số phiên và thời gian tập trung của mỗi việc tính từ danh sách phiên (hôm nay và tổng)', async ({
  page,
}) => {
  await start(page);
  const now = Date.now();
  const sess = (id: string, taskId: string | null, endedAt: number) => ({
    id,
    taskId,
    startedAt: endedAt - 1_500_000,
    endedAt,
    durationSec: 1500,
    updatedAt: endedAt,
    deletedAt: null,
  });
  await seedIdb(page, {
    tasks: [
      rec({ id: 'c1', title: 'Việc có phiên', status: 'doing' }),
      rec({ id: 'c2', title: 'Việc chưa làm', status: 'doing' }),
    ],
    sessions: [
      sess('s1', 'c1', now),
      sess('s2', 'c1', now - 2 * 86_400_000),
      sess('s3', 'c1', now - 3 * 86_400_000),
      { ...sess('s4', 'c1', now), deletedAt: now }, // deleted: ignored
      sess('s5', null, now), // free session: no task
    ],
  });
  await reloadApp(page);
  const dialog = await openTodo(page);
  const r = row(dialog, 'Việc có phiên');
  await expect(r).toContainText('Hôm nay: 1 phiên · 25 phút');
  await expect(r).toContainText('Tổng: 3 phiên · 1 giờ 15 phút');
  await expect(row(dialog, 'Việc chưa làm')).not.toContainText('phiên');
});

test('Todo: nút "Mở Bảng việc" đếm việc; chạm vào một việc mở thẳng chi tiết của nó trong Bảng việc', async ({
  page,
}) => {
  await start(page);
  await seedIdb(page, {
    tasks: [
      rec({ id: 'p1', title: 'Viết slide', status: 'doing' }),
      rec({ id: 'p2', title: 'Ý tưởng', status: 'backlog' }),
    ],
  });
  await reloadApp(page);
  const dialog = await openTodo(page);
  await expect(dialog.getByRole('button', { name: /^Mở Bảng việc 2 việc/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Sửa: Viết slide' }).click();
  const board = page.getByRole('dialog', { name: 'Bảng việc' });
  await expect(board).toBeVisible();
  await expect(board.getByRole('textbox', { name: 'Tên việc' })).toHaveValue('Viết slide');
});

test('Todo: đổi sang tiếng Anh thì nhãn của panel đổi theo', async ({ page }) => {
  await start(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Cài đặt', exact: true }).click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Focus', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'To-do' }).click();
  await add(dialog, 'Write report');
  await expect(dialog.getByRole('button', { name: 'Mark done: Write report' })).toBeVisible();
  await expect(dialog.getByTestId('today-progress')).toContainText('0/1 tasks today');
  await expect(dialog.getByRole('button', { name: /^Open the task board 1 task/ })).toBeVisible();
  await expect(dialog.getByPlaceholder('Add a task… #tag !high @tomorrow ~30')).toBeVisible();
});

test('Todo: vùng chạm đủ lớn, không tràn ngang, panel không dịch khi cuộn danh sách dài', async ({
  page,
}, info) => {
  const errors = await start(page);
  await seedIdb(page, {
    tasks: Array.from({ length: 25 }, (_, i) =>
      rec({ id: `l${i}`, title: `Việc số ${i + 1}`, status: 'doing' }),
    ),
  });
  await reloadApp(page);
  const dialog = await openTodo(page);
  await expect(dialog.locator('li[data-task]')).toHaveCount(25);

  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const small = await dialog.locator('button, input, select').evaluateAll(
    (els, m) =>
      els
        .map((e) => ({
          name: e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.tagName,
          r: e.getBoundingClientRect(),
          visible: !!(e as HTMLElement).offsetParent,
        }))
        .filter(
          ({ r, visible }) =>
            visible && r.width > 0 && r.height > 0 && (r.height < m - 0.5 || r.width < m - 0.5),
        )
        .map(({ name, r }) => `${name}: ${Math.round(r.width)}×${Math.round(r.height)}`),
    min,
  );
  expect(small, `${info.project.name} small targets`).toEqual([]);

  // wait for the bottom sheet's opening animation to settle before measuring
  let last = -1;
  await expect
    .poll(async () => {
      const y = (await dialog.boundingBox())!.y;
      const settled = Math.abs(y - last) < 0.5;
      last = y;
      return settled;
    })
    .toBe(true);
  const before = (await dialog.boundingBox())!;
  await dialog.locator('li[data-task]').last().scrollIntoViewIfNeeded();
  const after = (await dialog.boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
