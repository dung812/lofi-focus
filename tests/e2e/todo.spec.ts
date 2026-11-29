import { expect, test, type Locator } from '@playwright/test';
import { dockButton, openTodo, readIdb, reloadApp, seedIdb, start } from './helpers';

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
  const tasks = await readIdb<{ title: string; status: string; completedAt: number | null }>(page, 'tasks');
  expect(tasks.map((t) => t.title).sort()).toEqual(['Viết báo cáo', 'Đọc sách']);
  expect(tasks.find((t) => t.title === 'Viết báo cáo')).toMatchObject({ status: 'done' });
  expect(errors).toEqual([]);
});

test('Todo: form đầy đủ — việc thời vụ có hạn, ưu tiên, ước lượng, tag mới và checklist; sửa lại được', async ({
  page,
}) => {
  await start(page);
  const dialog = await openTodo(page);
  await dialog.getByRole('button', { name: 'Thời vụ', exact: true }).click(); // open the seasonal view first
  await add(dialog, 'Dự án Alpha');
  await row(dialog, 'Dự án Alpha')
    .getByRole('button', { name: /^Sửa: / })
    .click();

  await dialog.getByLabel('Ghi chú').fill('Chuẩn bị bản demo');
  await dialog.getByRole('button', { name: 'Hôm nay', exact: true }).click(); // quick due: today
  await dialog.getByRole('radio', { name: 'Cao' }).click();
  await dialog.getByLabel('Ước lượng (phút)').fill('90');
  await dialog.getByPlaceholder('Tên tag mới').fill('Công việc');
  await dialog.getByRole('button', { name: 'Tạo tag' }).click();
  await expect(dialog.getByRole('button', { name: 'Công việc', pressed: true })).toBeVisible(); // new tag is selected
  const ci = dialog.getByPlaceholder('Thêm mục con');
  await ci.fill('Soạn slide');
  await ci.press('Enter');
  await ci.fill('Chạy thử');
  await ci.press('Enter');
  await dialog.getByRole('button', { name: 'Đánh dấu xong mục' }).first().click();
  await dialog.getByRole('button', { name: 'Lưu' }).click();

  const r = row(dialog, 'Dự án Alpha');
  await expect(r).toContainText('Hạn hôm nay');
  await expect(r).toContainText('Mục con 1/2');
  await expect(r).toContainText('Công việc');
  await expect(r.getByTitle('Cao')).toBeVisible();

  const [saved] = await readIdb<Record<string, unknown>>(page, 'tasks');
  expect(saved).toMatchObject({
    title: 'Dự án Alpha',
    note: 'Chuẩn bị bản demo',
    priority: 2,
    estimateMin: 90,
    kind: 'seasonal',
  });
  expect((saved.tagIds as string[]).length).toBe(1);
  expect((await readIdb(page, 'items')).length).toBe(2);

  // edit: rename, drop the first checklist item, tick the rest off
  await r.getByRole('button', { name: /^Sửa: / }).click();
  await expect(dialog.getByLabel('Tên việc')).toHaveValue('Dự án Alpha');
  await dialog.getByLabel('Tên việc').fill('Dự án Beta');
  await dialog.getByRole('button', { name: 'Xóa mục' }).first().click();
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(row(dialog, 'Dự án Beta')).toContainText('Mục con 0/1');
  const items = await readIdb<{ deletedAt: number | null }>(page, 'items');
  expect(items.filter((i) => i.deletedAt === null)).toHaveLength(1);
  expect(items.filter((i) => i.deletedAt !== null)).toHaveLength(1); // soft-deleted, not erased
});

test('Todo: form báo lỗi khi thiếu tên và không lưu', async ({ page }) => {
  await start(page);
  const dialog = await openTodo(page);
  await add(dialog, 'Tạm');
  await row(dialog, 'Tạm')
    .getByRole('button', { name: /^Sửa: / })
    .click();
  await dialog.getByLabel('Tên việc').fill('   ');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Hãy nhập tên việc.');
  await dialog.getByRole('button', { name: /Sửa việc/ }).click(); // back
  await expect(row(dialog, 'Tạm')).toBeVisible(); // unchanged
});

test('Todo: việc hằng ngày tự reset sang ngày mới (đồng hồ giả), việc thời vụ thì không', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 12, 0, 0) });
  await start(page);
  const dialog = await openTodo(page);
  await dialog.getByRole('button', { name: 'Hằng ngày', exact: true }).click();
  await add(dialog, 'Tập thể dục'); // a daily task, every day
  await dialog.getByRole('button', { name: 'Hôm nay', exact: true }).click();
  await expect(dialog.getByTestId('today-progress')).toContainText('0/1');

  await dialog.getByRole('button', { name: 'Đánh dấu xong: Tập thể dục' }).click();
  await expect(dialog.getByTestId('today-progress')).toContainText('1/1');
  const checks = await readIdb<{ date: string; done: boolean }>(page, 'checks');
  expect(checks).toEqual([expect.objectContaining({ date: '2026-11-20', done: true })]);

  await page.clock.fastForward('13:00:00'); // past midnight → 21/11
  await expect(dialog.getByTestId('today-progress')).toContainText('0/1');
  await expect(dialog.getByRole('button', { name: 'Đánh dấu xong: Tập thể dục' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('Todo: xóa có "Hoàn tác" 5 giây; không hoàn tác thì xóa mềm và biến mất sau khi tải lại', async ({
  page,
}) => {
  await start(page);
  const dialog = await openTodo(page);
  await add(dialog, 'Việc A');
  await add(dialog, 'Việc B');

  await row(dialog, 'Việc A')
    .getByRole('button', { name: /^Tùy chọn khác: / })
    .click();
  await row(dialog, 'Việc A').getByRole('button', { name: 'Xóa', exact: true }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa "Việc A"' });
  await expect(toast).toBeVisible();
  await expect(row(dialog, 'Việc A')).toHaveCount(0);
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row(dialog, 'Việc A')).toBeVisible();

  await row(dialog, 'Việc B')
    .getByRole('button', { name: /^Tùy chọn khác: / })
    .click();
  await row(dialog, 'Việc B').getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã xóa "Việc B"' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Đã xóa "Việc B"' })).toHaveCount(0, {
    timeout: 8_000,
  }); // toast expires

  await reloadApp(page);
  const again = await openTodo(page);
  await expect(row(again, 'Việc A')).toBeVisible();
  await expect(row(again, 'Việc B')).toHaveCount(0);
  const tasks = await readIdb<{ title: string; deletedAt: number | null }>(page, 'tasks');
  expect(tasks.find((t) => t.title === 'Việc B')!.deletedAt).not.toBeNull(); // tombstone, not erased
});

test('Todo: lưu trữ việc đã xong, xem trong Lưu trữ, tái sử dụng tạo bản sao mới chưa làm', async ({
  page,
}) => {
  await start(page);
  await seedIdb(page, {
    tasks: [rec({ id: 'a1', title: 'Báo cáo quý', status: 'done', completedAt: Date.now(), tagIds: [] })],
    items: [
      {
        id: 'i1',
        taskId: 'a1',
        title: 'Gửi mail',
        doneOn: '2026-11-01',
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
  });
  await reloadApp(page);
  const dialog = await openTodo(page);
  await dialog.getByRole('button', { name: 'Thời vụ', exact: true }).click();
  await row(dialog, 'Báo cáo quý')
    .getByRole('button', { name: /^Tùy chọn khác: / })
    .click();
  await row(dialog, 'Báo cáo quý').getByRole('button', { name: 'Lưu trữ', exact: true }).click();
  await expect(row(dialog, 'Báo cáo quý')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Lưu trữ', exact: true }).click(); // the Archive view chip
  const archived = row(dialog, 'Báo cáo quý');
  await expect(archived).toBeVisible();
  await archived.getByRole('button', { name: /^Tùy chọn khác: / }).click();
  await archived.getByRole('button', { name: 'Tái sử dụng' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã tạo bản sao' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Thời vụ', exact: true }).click();
  const copy = row(dialog, 'Báo cáo quý');
  await expect(copy).toHaveCount(1);
  await expect(copy.getByRole('button', { name: 'Đánh dấu xong: Báo cáo quý' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const tasks = await readIdb<{ id: string; status: string; archivedAt: number | null }>(page, 'tasks');
  expect(tasks).toHaveLength(2);
  expect(tasks.find((t) => t.id === 'a1')!.archivedAt).not.toBeNull(); // the original stays in the archive
  const items = await readIdb<{ taskId: string; doneOn: string | null }>(page, 'items');
  expect(items.find((i) => i.taskId !== 'a1')).toMatchObject({ doneOn: null }); // checklist copied, unticked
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

test('Todo: tìm không phân biệt dấu và hoa thường; lọc theo tag; sắp xếp', async ({ page }) => {
  await start(page);
  await seedIdb(page, {
    tags: [{ id: 'g1', name: 'Học', color: '#5AA9FF', createdAt: 1, updatedAt: 1, deletedAt: null }],
    tasks: [
      rec({ id: 'b1', title: 'Học tiếng Anh', status: 'doing', tagIds: ['g1'], priority: 0 }),
      rec({ id: 'b2', title: 'Dọn nhà', status: 'doing', priority: 2 }),
      rec({ id: 'b3', title: 'Đọc sách', status: 'doing', priority: 1, tagIds: ['g1'] }),
    ],
  });
  await reloadApp(page);
  const dialog = await openTodo(page);
  const titles = () => dialog.locator('li[data-task] .title').allInnerTexts();

  expect(await titles()).toEqual(['Dọn nhà', 'Đọc sách', 'Học tiếng Anh']); // by priority, high first
  await dialog.getByRole('searchbox', { name: 'Tìm việc' }).fill('HOC TIENG');
  expect(await titles()).toEqual(['Học tiếng Anh']);
  await dialog.getByRole('searchbox', { name: 'Tìm việc' }).fill('');

  await dialog.getByRole('group', { name: 'Lọc theo tag' }).getByRole('button', { name: 'Học' }).click();
  expect((await titles()).sort()).toEqual(['Học tiếng Anh', 'Đọc sách']);
  await dialog.getByRole('group', { name: 'Lọc theo tag' }).getByRole('button', { name: 'Mọi tag' }).click();

  await dialog.getByLabel('Sắp xếp').selectOption('title');
  expect(await titles()).toEqual(
    ['Dọn nhà', 'Học tiếng Anh', 'Đọc sách'].sort((a, b) => a.localeCompare(b, 'vi')),
  );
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

test('Todo: đổi sang tiếng Anh thì nhãn của danh sách và form đổi theo', async ({ page }) => {
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Focus').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'To-do' }).click();
  await add(dialog, 'Write report');
  await expect(dialog.getByRole('button', { name: 'Mark done: Write report' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Seasonal', exact: true })).toBeVisible();
  await expect(dialog.getByTestId('today-progress')).toContainText('0/1 tasks today');
  await row(dialog, 'Write report')
    .getByRole('button', { name: /^Edit: / })
    .click();
  await expect(dialog.getByLabel('Task name')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Create tag' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'High' })).toBeVisible();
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
  const small = await dialog.locator('li[data-task] button, button, input, select').evaluateAll(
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

test('Todo: cả 5 chế độ xem (Hôm nay … Lưu trữ) hiện đủ trong khung và bấm được', async ({ page }) => {
  await start(page);
  const dialog = await openTodo(page);
  await page.waitForTimeout(600); // bottom sheet settled
  const d = (await dialog.boundingBox())!;
  for (const name of ['Hôm nay', 'Hằng ngày', 'Thời vụ', 'Backlog', 'Lưu trữ']) {
    const chip = dialog.getByRole('button', { name, exact: true });
    const b = (await chip.boundingBox())!;
    expect(b.x, `${name} left`).toBeGreaterThanOrEqual(d.x);
    expect(b.x + b.width, `${name} right`).toBeLessThanOrEqual(d.x + d.width + 0.5);
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
});
