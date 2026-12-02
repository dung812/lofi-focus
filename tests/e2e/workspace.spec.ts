import { expect, test, type Locator, type Page } from '@playwright/test';
import { dockButton, openTodo, readIdb, reloadApp, seedIdb, start } from './helpers';

/**
 * The task board ("Bảng việc"): the large window opened from the Focus panel. Wide (desktop) = rail + list + detail
 * column; medium (tablet landscape) = compact rail + detail slide-over; narrow (phone, tablet portrait) = full screen
 * with tabs and the detail as its own page.
 */

test.use({ serviceWorkers: 'block' });

type TaskRec = {
  id: string;
  title: string;
  status: string;
  priority: number;
  order?: number;
  [k: string]: unknown;
};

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

const tag = (id: string, name: string, color = '#5AA9FF') => ({
  id,
  name,
  color,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
});

async function seed(page: Page, records: Parameters<typeof seedIdb>[1]): Promise<string[]> {
  const errors = await start(page);
  await seedIdb(page, records);
  await reloadApp(page);
  return errors;
}

async function openBoard(page: Page): Promise<Locator> {
  const expand = page.getByRole('button', { name: /^(Mở Bảng việc|Open the task board)$/ });
  // the Focus panel stays open behind the board: after closing the board, reopen it from there
  if (!(await expand.isVisible())) await openTodo(page);
  await expand.click();
  const board = page.getByRole('dialog', { name: /Bảng việc|Task board/ });
  await expect(board).toBeVisible();
  return board;
}

/** A view button in the rail (wide / medium) or the tab strip (narrow); its name carries the count badge. */
const view = (board: Locator, name: string) =>
  board
    .getByRole('navigation', { name: /Các danh sách|Lists/ })
    .getByRole('button', { name: new RegExp(`^${name}`) });

/** Phone: the tag / group / sort boxes sit behind the "Lọc" button; open it if it is there. */
async function showTools(board: Locator): Promise<void> {
  const fold = board.getByRole('button', { name: /^Lọc, nhóm và sắp xếp/ });
  if ((await fold.isVisible()) && (await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
}

const row = (board: Locator, title: string) => board.locator('li[data-task]').filter({ hasText: title });
const detail = (board: Locator) => board.getByRole('article', { name: /^(Chi tiết|Details): / });
const titles = (board: Locator) => board.locator('li[data-task] .title').allInnerTexts();

test('Bảng việc: mở từ panel, đổi danh sách, đóng bằng nút ✕, Esc và nút Back (Android)', async ({
  page,
}, info) => {
  const errors = await seed(page, {
    tasks: [rec({ id: 'a', title: 'Viết báo cáo', status: 'doing' })],
  });
  let board = await openBoard(page);
  for (const name of ['Hôm nay', 'Hằng ngày', 'Thời vụ', 'Backlog', 'Kanban', 'Lưu trữ']) {
    await view(board, name).click();
    await expect(view(board, name)).toHaveAttribute('aria-current', 'page');
  }
  await board.getByRole('button', { name: 'Đóng Bảng việc' }).click();
  await expect(board).toHaveCount(0);

  board = await openBoard(page);
  await page.keyboard.press('Escape');
  await expect(board).toHaveCount(0);

  // Back: on small screens it closes the detail page first, then the board
  board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  await row(board, 'Viết báo cáo').getByRole('button', { name: 'Mở chi tiết: Viết báo cáo' }).click();
  await expect(detail(board)).toBeVisible();
  await page.goBack();
  if (info.project.name !== 'desktop') {
    await expect(detail(board)).toHaveCount(0);
    await expect(board).toBeVisible();
    await page.goBack();
  }
  await expect(board).toHaveCount(0);
  await expect(page.getByRole('navigation').first()).toBeVisible(); // still in the app
  expect(errors).toEqual([]);
});

test('Bảng việc: chi tiết tự lưu từng thay đổi, "Hoàn tác thay đổi" đưa việc về như lúc mở', async ({
  page,
}) => {
  await seed(page, { tasks: [rec({ id: 'd1', title: 'Dự án Alpha', status: 'todo', priority: 1 })] });
  const board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  await row(board, 'Dự án Alpha')
    .getByRole('button', { name: /^Mở chi tiết/ })
    .click();
  const d = detail(board);
  await expect(d.getByText('Tự lưu khi bạn sửa')).toBeVisible();

  await d.getByRole('textbox', { name: 'Tên việc' }).fill('Dự án Beta');
  await d.getByRole('radio', { name: 'Cao' }).click();
  await d.getByRole('group', { name: 'Trạng thái' }).getByRole('button', { name: 'Đang làm' }).click();
  await d.getByLabel('Ghi chú').fill('Bản demo');
  await d.getByLabel('Ghi chú').blur();
  await d.getByPlaceholder('Thêm mục con').fill('Soạn slide');
  await d.getByPlaceholder('Thêm mục con').press('Enter');
  await expect(d.getByText('Đã lưu')).toBeVisible();

  await expect
    .poll(async () => (await readIdb<TaskRec>(page, 'tasks'))[0])
    .toMatchObject({ title: 'Dự án Beta', priority: 2, status: 'doing', note: 'Bản demo' });
  expect((await readIdb(page, 'items')).length).toBe(1);

  await d.getByRole('button', { name: 'Hoàn tác thay đổi' }).click();
  await expect(d.getByRole('textbox', { name: 'Tên việc' })).toHaveValue('Dự án Alpha');
  await expect
    .poll(async () => (await readIdb<TaskRec>(page, 'tasks'))[0])
    .toMatchObject({ title: 'Dự án Alpha', priority: 1, status: 'todo', note: '' });
  const items = await readIdb<{ deletedAt: number | null }>(page, 'items');
  expect(items.every((i) => i.deletedAt !== null)).toBe(true); // the new checklist item is gone again
});

test('Bảng việc: tên trống không được lưu; xóa từ chi tiết có Hoàn tác', async ({ page }) => {
  await seed(page, { tasks: [rec({ id: 'e1', title: 'Tạm', status: 'doing' })] });
  const board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  await row(board, 'Tạm')
    .getByRole('button', { name: /^Mở chi tiết/ })
    .click();
  const d = detail(board);
  const name = d.getByRole('textbox', { name: 'Tên việc' });
  await name.fill('   ');
  await expect(d.getByRole('alert')).toHaveText('Hãy nhập tên việc.');
  await name.blur(); // leaving the field empty puts the old name back
  await expect(name).toHaveValue('Tạm');
  await expect(d.getByRole('alert')).toHaveCount(0);
  expect((await readIdb<TaskRec>(page, 'tasks'))[0]!.title).toBe('Tạm');

  await d.getByRole('button', { name: 'Xóa', exact: true }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa "Tạm"' });
  await expect(toast).toBeVisible();
  await expect(row(board, 'Tạm')).toHaveCount(0);
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(row(board, 'Tạm')).toBeVisible();
});

test('Bảng việc: thêm nhanh theo danh sách đang mở + cú pháp @mai *canlam, *hangngay', async ({ page }) => {
  await start(page);
  const board = await openBoard(page);
  await view(board, 'Backlog').click();
  const input = board.getByPlaceholder(/Thêm việc/);
  await input.fill('Ý tưởng A');
  await input.press('Enter');
  await expect(row(board, 'Ý tưởng A')).toBeVisible(); // added to the open list (Backlog)

  await input.fill('Nộp hồ sơ @mai *canlam');
  await input.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Đã thêm "Nộp hồ sơ" vào Cần làm' })).toBeVisible();
  await input.fill('Thiền 10 phút *hangngay');
  await input.press('Enter');
  await view(board, 'Hằng ngày').click();
  await expect(row(board, 'Thiền 10 phút')).toBeVisible();

  const tasks = await readIdb<TaskRec>(page, 'tasks');
  const tomorrow = new Date(Date.now() + 86_400_000);
  const key = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  expect(tasks.find((t) => t.title === 'Ý tưởng A')).toMatchObject({ status: 'backlog' });
  expect(tasks.find((t) => t.title === 'Nộp hồ sơ')).toMatchObject({ status: 'todo', dueDate: key });
  expect(tasks.find((t) => t.title === 'Thiền 10 phút')).toMatchObject({ kind: 'daily' });
});

test('Bảng việc: tìm không dấu, lọc theo tag, sắp xếp, gom nhóm theo tag', async ({ page }, info) => {
  await seed(page, {
    tags: [tag('g1', 'Học')],
    tasks: [
      rec({ id: 'b1', title: 'Học tiếng Anh', status: 'doing', tagIds: ['g1'], priority: 0 }),
      rec({ id: 'b2', title: 'Dọn nhà', status: 'doing', priority: 2 }),
      rec({ id: 'b3', title: 'Đọc sách', status: 'doing', priority: 1, tagIds: ['g1'] }),
    ],
  });
  const board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  const phone = info.project.name === 'phone';
  const fold = board.getByRole('button', { name: /^Lọc, nhóm và sắp xếp/ });
  if (phone) {
    // phone: tag / group / sort hide behind one "Lọc" button
    await expect(board.getByRole('combobox', { name: 'Sắp xếp' })).toHaveCount(0);
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
  } else {
    await expect(fold).toHaveCount(0);
  }
  await board.getByRole('combobox', { name: 'Sắp xếp' }).selectOption('priority');
  expect(await titles(board)).toEqual(['Dọn nhà', 'Đọc sách', 'Học tiếng Anh']);

  await board.getByRole('searchbox', { name: 'Tìm việc' }).fill('HOC TIENG');
  expect(await titles(board)).toEqual(['Học tiếng Anh']);
  await board.getByRole('searchbox', { name: 'Tìm việc' }).fill('');

  if (info.project.name === 'desktop') {
    await board.getByRole('button', { name: 'Học', exact: true }).click(); // tag in the rail
  } else {
    await board.getByRole('combobox', { name: 'Lọc theo tag' }).selectOption('g1');
  }
  expect((await titles(board)).sort()).toEqual(['Học tiếng Anh', 'Đọc sách']);
  await expect(board.getByText('Đang lọc theo tag Học')).toBeVisible();
  if (phone) {
    await fold.click(); // folded again: the button still says a filter is on
    await expect(board.getByRole('combobox', { name: 'Lọc theo tag' })).toHaveCount(0);
    await expect(board.getByRole('button', { name: 'Lọc, nhóm và sắp xếp (1)' })).toBeVisible();
    await fold.click();
  }
  await board.getByRole('button', { name: 'Bỏ lọc tag' }).click();
  expect(await titles(board)).toHaveLength(3);

  await board.getByRole('combobox', { name: 'Sắp xếp' }).selectOption('title');
  expect(await titles(board)).toEqual(
    ['Dọn nhà', 'Học tiếng Anh', 'Đọc sách'].sort((a, b) => a.localeCompare(b, 'vi')),
  );

  await board.getByRole('combobox', { name: 'Nhóm theo' }).selectOption('tag');
  await expect(board.getByRole('heading', { name: /Học/ })).toBeVisible();
  await expect(board.getByRole('heading', { name: /Chưa có tag/ })).toBeVisible();
});

test('Kanban: sang cột kế, menu ⋯ (tập trung, cột kế, chọn cột); điện thoại chỉ hiện nút ⋯ trên thẻ', async ({
  page,
}, info) => {
  await seed(page, {
    tasks: [
      rec({ id: 'k1', title: 'Thẻ một', status: 'todo' }),
      rec({ id: 'k2', title: 'Thẻ hai', status: 'doing' }),
    ],
  });
  const board = await openBoard(page);
  await view(board, 'Kanban').click();
  const col = (name: string) => board.getByRole('region', { name });
  const menu = page.getByRole('dialog', { name: 'Thao tác' });
  const phone = info.project.name === 'phone';
  const nextOne = board.getByRole('button', { name: 'Chuyển sang Đang làm: Thẻ một' });
  const focusOne = board.getByRole('button', { name: 'Tập trung với việc này: Thẻ một' });

  if (phone) {
    // the card keeps one button; everything else is in its menu
    await expect(nextOne).toBeHidden();
    await expect(focusOne).toBeHidden();
    await board.getByRole('button', { name: 'Thao tác: Thẻ một' }).click();
    await menu.getByRole('button', { name: 'Chuyển sang Đang làm' }).click();
  } else {
    await nextOne.click();
  }
  await expect(col('Đang làm').locator('li[data-task]')).toHaveCount(2);
  await expect(
    page.getByRole('status').filter({ hasText: 'Đã chuyển "Thẻ một" sang Đang làm' }),
  ).toBeVisible();

  await board.getByRole('button', { name: 'Thao tác: Thẻ hai' }).click();
  await expect(menu.getByRole('button', { name: 'Tập trung với việc này' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Chuyển sang Đã xong' })).toBeVisible();
  await menu.getByRole('button', { name: 'Backlog', exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(col('Backlog').locator('li[data-task]')).toHaveCount(1);
  expect((await readIdb<TaskRec>(page, 'tasks')).find((t) => t.id === 'k2')!.status).toBe('backlog');

  if (phone) {
    await board.getByRole('button', { name: 'Thao tác: Thẻ một' }).click();
    await menu.getByRole('button', { name: 'Tập trung với việc này' }).click();
  } else {
    await focusOne.click();
  }
  await expect(board).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Đang tập trung: Thẻ một' })).toBeVisible();
  await expect(page.getByTestId('timer-display')).toBeVisible();
});

test('Kanban (chuột): kéo thẻ sang cột khác; kéo đổi thứ tự trong cột thì chuyển sang "Thứ tự của tôi"', async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== 'desktop',
    'mouse drag is checked on desktop; touch drag needs the real device',
  );
  await seed(page, {
    tasks: [
      rec({ id: 'm1', title: 'Một', status: 'todo', priority: 2, createdAt: 10 }),
      rec({ id: 'm2', title: 'Hai', status: 'todo', priority: 1, createdAt: 20 }),
      rec({ id: 'm3', title: 'Ba', status: 'todo', priority: 0, createdAt: 30 }),
    ],
  });
  const board = await openBoard(page);
  await view(board, 'Kanban').click();
  await board.getByRole('combobox', { name: 'Sắp xếp' }).selectOption('priority');
  const todo = board.getByRole('region', { name: 'Cần làm' });
  const doing = board.getByRole('region', { name: 'Đang làm' });
  const cardTitles = (col: Locator) => col.locator('li[data-task] .title').allInnerTexts();
  expect(await cardTitles(todo)).toEqual(['Một', 'Hai', 'Ba']);

  const drag = async (from: Locator, to: { x: number; y: number }) => {
    const b = (await from.boundingBox())!;
    await page.mouse.move(b.x + 40, b.y + 16);
    await page.mouse.down();
    await page.mouse.move(b.x + 50, b.y + 30, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  };

  // across columns: drop "Ba" into the empty Đang làm column
  const doingBox = (await doing.boundingBox())!;
  await drag(todo.locator('li[data-task]').filter({ hasText: 'Ba' }), {
    x: doingBox.x + doingBox.width / 2,
    y: doingBox.y + 120,
  });
  await expect(doing.locator('li[data-task]')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: 'Đã chuyển "Ba" sang Đang làm' })).toBeVisible();

  // within a column: drop "Hai" above "Một"
  const first = (await todo.locator('li[data-task]').first().boundingBox())!;
  await drag(todo.locator('li[data-task]').filter({ hasText: 'Hai' }), { x: first.x + 60, y: first.y + 6 });
  await expect.poll(() => cardTitles(todo)).toEqual(['Hai', 'Một']);
  await expect(board.getByRole('combobox', { name: 'Sắp xếp' })).toHaveValue('manual');
  await expect(page.getByRole('status').filter({ hasText: 'Thứ tự của tôi' })).toBeVisible();

  const tasks = await readIdb<TaskRec>(page, 'tasks');
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  expect(byId.m3!.status).toBe('doing');
  const key = (t: TaskRec) => t.order ?? (t.createdAt as number);
  expect(key(byId.m2!)).toBeLessThan(key(byId.m1!));

  // the order survives a reload
  await reloadApp(page);
  const again = await openBoard(page);
  await view(again, 'Kanban').click();
  expect(await cardTitles(again.getByRole('region', { name: 'Cần làm' }))).toEqual(['Hai', 'Một']);
});

test('Danh sách: tay nắm kéo dùng được bằng bàn phím (mũi tên lên/xuống) để đổi thứ tự', async ({ page }) => {
  await seed(page, {
    tasks: [
      rec({ id: 'r1', title: 'Đầu', status: 'backlog', priority: 2 }),
      rec({ id: 'r2', title: 'Giữa', status: 'backlog', priority: 1 }),
      rec({ id: 'r3', title: 'Cuối', status: 'backlog', priority: 0 }),
    ],
  });
  const board = await openBoard(page);
  await view(board, 'Backlog').click();
  await showTools(board);
  await board.getByRole('combobox', { name: 'Sắp xếp' }).selectOption('priority');
  expect(await titles(board)).toEqual(['Đầu', 'Giữa', 'Cuối']);
  await board.getByRole('button', { name: 'Sắp xếp: Cuối' }).focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => titles(board)).toEqual(['Đầu', 'Cuối', 'Giữa']);
  await expect(board.getByRole('button', { name: 'Sắp xếp: Cuối' })).toBeFocused(); // focus follows the row
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => titles(board)).toEqual(['Cuối', 'Đầu', 'Giữa']);
  await expect(board.getByRole('combobox', { name: 'Sắp xếp' })).toHaveValue('manual');
});

test('Phím tắt (máy tính): số đổi danh sách, n thêm, / tìm, j/k chọn, Space xong, Enter mở, ? hướng dẫn', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard shortcuts are a desktop feature');
  await seed(page, {
    tasks: [
      rec({ id: 's1', title: 'Phím A', status: 'doing', priority: 2 }),
      rec({ id: 's2', title: 'Phím B', status: 'doing', priority: 1 }),
    ],
  });
  const board = await openBoard(page);
  await page.keyboard.press('3');
  await expect(view(board, 'Thời vụ')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('5');
  await expect(view(board, 'Kanban')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('3');

  await page.keyboard.press('n');
  await expect(board.getByPlaceholder(/Thêm việc/)).toBeFocused();
  await page.keyboard.press('Escape'); // leaves the field…
  await board.getByRole('heading', { name: 'Bảng việc' }).click();
  await page.keyboard.press('/');
  await expect(board.getByRole('searchbox', { name: 'Tìm việc' })).toBeFocused();
  await board.getByRole('heading', { name: 'Bảng việc' }).click();

  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await page.keyboard.press(' ');
  await expect(board.getByRole('button', { name: 'Mở lại: Phím B' })).toBeVisible();
  await page.keyboard.press('k');
  await page.keyboard.press('Enter');
  await expect(detail(board)).toHaveAttribute('aria-label', 'Chi tiết: Phím A');
  await board.getByRole('heading', { name: 'Bảng việc' }).click();
  await page.keyboard.press('?');
  await expect(board.getByRole('button', { name: /Bắt đầu nhanh/ })).toBeVisible();
});

test('Chọn nhiều: đổi ưu tiên, gắn tag, đánh dấu xong và xóa cả nhóm có Hoàn tác', async ({ page }) => {
  await seed(page, {
    tags: [tag('g1', 'Nhà')],
    tasks: [
      rec({ id: 'x1', title: 'Việc 1', status: 'todo', priority: 0 }),
      rec({ id: 'x2', title: 'Việc 2', status: 'todo', priority: 0 }),
      rec({ id: 'x3', title: 'Việc 3', status: 'todo', priority: 0 }),
    ],
  });
  const board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  await board.getByRole('button', { name: 'Chọn', exact: true }).click();
  const bar = board.getByRole('toolbar', { name: 'Thao tác với việc đã chọn' });
  await board.getByRole('button', { name: 'Chọn: Việc 1' }).click();
  await board.getByRole('button', { name: 'Chọn: Việc 2' }).click();
  await expect(bar).toContainText('Đã chọn 2');

  await bar.getByLabel('Ưu tiên…').selectOption('2');
  await bar.getByLabel('Gắn tag…').selectOption('g1');
  await expect
    .poll(async () =>
      (await readIdb<TaskRec>(page, 'tasks'))
        .filter((t) => t.priority === 2)
        .map((t) => t.id)
        .sort(),
    )
    .toEqual(['x1', 'x2']);
  expect((await readIdb<TaskRec>(page, 'tasks')).find((t) => t.id === 'x1')!.tagIds).toEqual(['g1']);

  await bar.getByRole('button', { name: 'Xóa' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa 2 việc' });
  await expect(toast).toBeVisible();
  await expect(board.locator('li[data-task]')).toHaveCount(1);
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(board.locator('li[data-task]')).toHaveCount(3);
  await expect(bar).toHaveCount(0); // deleting leaves select mode

  await board.getByRole('button', { name: 'Chọn', exact: true }).click();
  await bar.getByRole('button', { name: 'Chọn tất cả' }).click();
  await expect(bar).toContainText('Đã chọn 3');
  await bar.getByRole('button', { name: 'Xong' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã đánh dấu xong 3 việc' })).toBeVisible();
  expect((await readIdb<TaskRec>(page, 'tasks')).every((t) => t.status === 'done')).toBe(true);
  await bar.getByRole('button', { name: 'Thoát chế độ chọn' }).click();
  await expect(bar).toHaveCount(0);
});

test('Tag: tạo, đổi tên, đổi màu, xem việc theo tag, xóa có Hoàn tác (việc vẫn còn)', async ({ page }) => {
  await seed(page, {
    tags: [tag('g1', 'Cũ', '#FF6B57')],
    tasks: [rec({ id: 't1', title: 'Việc gắn tag', status: 'doing', tagIds: ['g1'] })],
  });
  const board = await openBoard(page);
  await board.getByRole('button', { name: 'Tag', exact: true }).last().click();
  await board.getByPlaceholder('Tên tag mới').fill('Sức khỏe');
  await board.getByRole('button', { name: 'Tạo tag' }).click();
  await expect(board.getByRole('main').getByText('Sức khỏe')).toBeVisible();

  await board.getByRole('button', { name: 'Sửa tag Cũ' }).click();
  await board.getByLabel('Tên tag', { exact: true }).fill('Mới');
  await board.getByRole('button', { name: 'Đổi tên' }).click();
  if (!(await board.getByRole('radiogroup', { name: 'Màu tag' }).isVisible())) {
    await board.getByRole('button', { name: 'Sửa tag Mới' }).click(); // renaming closes the editor
  }
  await board.getByRole('radiogroup', { name: 'Màu tag' }).getByRole('radio').nth(3).click();
  await expect
    .poll(async () =>
      (await readIdb<{ id: string; name: string; color: string }>(page, 'tags')).find((t) => t.id === 'g1'),
    )
    .toMatchObject({ name: 'Mới' });
  expect(
    (await readIdb<{ id: string; color: string }>(page, 'tags')).find((t) => t.id === 'g1')!.color,
  ).not.toBe('#FF6B57');

  await board.getByRole('button', { name: 'Xem các việc có tag Mới' }).click();
  await expect(board.getByText('Đang lọc theo tag Mới')).toBeVisible();
  await expect(row(board, 'Việc gắn tag')).toBeVisible();

  await board.getByRole('button', { name: 'Tag', exact: true }).last().click();
  await board.getByRole('button', { name: 'Sửa tag Mới' }).click();
  await board.getByRole('button', { name: 'Xóa tag' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa tag "Mới"' });
  await expect(toast).toBeVisible();
  expect((await readIdb<TaskRec>(page, 'tasks'))[0]!.deletedAt).toBeNull();
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(board.getByRole('button', { name: 'Sửa tag Mới' })).toBeVisible();
});

test('Lưu trữ: lưu trữ việc đã xong, tái sử dụng tạo bản sao mới chưa làm', async ({ page }) => {
  await seed(page, {
    tasks: [rec({ id: 'a1', title: 'Báo cáo quý', status: 'done', completedAt: Date.now() })],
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
  const board = await openBoard(page);
  await view(board, 'Thời vụ').click();
  await row(board, 'Báo cáo quý')
    .getByRole('button', { name: /^Mở chi tiết/ })
    .click();
  await detail(board).getByRole('button', { name: 'Lưu trữ', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu trữ "Báo cáo quý"' })).toBeVisible();
  if (await detail(board).isVisible())
    await detail(board)
      .getByRole('button', { name: /Quay lại|Đóng chi tiết/ })
      .first()
      .click();

  await view(board, 'Lưu trữ').click();
  await board.getByRole('button', { name: 'Tái sử dụng: Báo cáo quý' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã tạo bản sao' })).toBeVisible();
  await view(board, 'Thời vụ').click();
  await expect(board.getByRole('button', { name: 'Đánh dấu xong: Báo cáo quý' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const tasks = await readIdb<{ id: string; archivedAt: number | null }>(page, 'tasks');
  expect(tasks).toHaveLength(2);
  expect(tasks.find((t) => t.id === 'a1')!.archivedAt).not.toBeNull();
  const items = await readIdb<{ taskId: string; doneOn: string | null }>(page, 'items');
  expect(items.find((i) => i.taskId !== 'a1')).toMatchObject({ doneOn: null });
});

test('Hướng dẫn: mở từ panel, mở/thu tất cả các mục, có phần ba loại việc', async ({ page }) => {
  await start(page);
  const panel = await openTodo(page);
  await panel.getByRole('button', { name: 'Hướng dẫn phân loại việc' }).click();
  const board = page.getByRole('dialog', { name: 'Bảng việc' });
  await expect(board.getByRole('heading', { name: 'Hướng dẫn' })).toBeVisible();
  const kinds = board.getByRole('button', { name: /Ba loại việc/ });
  await expect(kinds).toHaveAttribute('aria-expanded', 'false');
  await board.getByRole('button', { name: 'Mở tất cả' }).click();
  await expect(kinds).toHaveAttribute('aria-expanded', 'true');
  await expect(board.getByText('Hằng ngày', { exact: true }).first()).toBeVisible();
  await board.getByRole('button', { name: 'Thu gọn', exact: true }).click();
  await expect(kinds).toHaveAttribute('aria-expanded', 'false');
});

test('Bảng việc tiếng Anh: tiêu đề, danh sách, chi tiết và hướng dẫn đều đổi ngôn ngữ', async ({ page }) => {
  await seed(page, { tasks: [rec({ id: 'en1', title: 'Write report', status: 'doing' })] });
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Focus').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'To-do' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Open the task board \d/ })
    .click();
  const board = page.getByRole('dialog', { name: 'Task board' });
  await expect(board).toBeVisible();
  await view(board, 'Seasonal').click();
  await expect(board.getByPlaceholder('Add a task… #tag !high @tomorrow ~30')).toBeVisible();
  await board.getByRole('button', { name: 'Open details: Write report' }).click();
  await expect(detail(board).getByText('Saved as you edit')).toBeVisible();
  await expect(detail(board).getByRole('radio', { name: 'High' })).toBeVisible();
  await board.getByRole('button', { name: 'Guide' }).click();
  await expect(board.getByRole('button', { name: /Three kinds of tasks/ })).toBeVisible();
});

test('Bảng việc: không tràn ngang, vùng chạm đủ lớn, không lỗi console ở mọi trang', async ({
  page,
}, info) => {
  const errors = await seed(page, {
    tags: [tag('g1', 'Công việc'), tag('g2', 'Một tag có tên khá dài để thử')],
    tasks: Array.from({ length: 14 }, (_, i) =>
      rec({
        id: `l${i}`,
        title:
          i === 0
            ? 'Một việc có tên rất dài để xem dòng có xuống hàng gọn gàng hay không khi màn hẹp'
            : `Việc ${i}`,
        status: ['doing', 'todo', 'backlog', 'done'][i % 4],
        priority: i % 3,
        tagIds: i % 2 ? ['g1'] : ['g2'],
        dueDate: i % 5 === 0 ? '2026-01-01' : null,
      }),
    ),
  });
  const board = await openBoard(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const check = async (where: string) => {
    await page.waitForTimeout(350); // slide-in settled
    const small = await board.locator('button:not([tabindex="-1"]), input, select').evaluateAll(
      (els, m) =>
        els
          .filter(
            (e) => (e as HTMLElement).offsetParent && !(e as HTMLInputElement).type?.includes('checkbox'),
          )
          .map((e) => ({
            name: e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.tagName,
            r: e.getBoundingClientRect(),
          }))
          .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < m - 0.5 || r.width < m - 0.5))
          .map(({ name, r }) => `${name}: ${Math.round(r.width)}×${Math.round(r.height)}`),
      min,
    );
    expect(small, `${info.project.name} ${where} small targets`).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${where} overflow`).toBeLessThanOrEqual(0);
    const win = (await board.locator('section.win').boundingBox())!;
    const vp = page.viewportSize()!;
    expect(win.x, `${where} left`).toBeGreaterThanOrEqual(-0.5);
    expect(win.x + win.width, `${where} right`).toBeLessThanOrEqual(vp.width + 0.5);
  };
  for (const name of ['Hôm nay', 'Thời vụ', 'Kanban', 'Lưu trữ']) {
    await view(board, name).click();
    await check(name);
  }
  await view(board, 'Thời vụ').click();
  await board.getByRole('button', { name: /^Mở chi tiết: Một việc/ }).click();
  await check('detail');
  await page.keyboard.press('Escape');
  await board.getByRole('button', { name: 'Hướng dẫn', exact: true }).click();
  await check('guide');
  expect(errors).toEqual([]);
});
