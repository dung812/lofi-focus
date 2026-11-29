import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dockButton, openTodo, readIdb, reloadApp, seedIdb, start } from './helpers';

// The service worker is covered by sw-media.spec.ts; it only gets in the way here.
test.use({ serviceWorkers: 'block' });

/** Friday 20 November 2026, noon: every number below is computed for this day. */
const NOW = new Date(2026, 10, 20, 12, 0, 0);
const end = (day: number, h: number, m: number) => new Date(2026, 10, day, h, m).getTime();

const task = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  note: '',
  kind: 'seasonal',
  priority: 1,
  weekdays: 0,
  status: 'doing',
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

const sess = (id: string, taskId: string | null, endedAt: number, minutes: number) => ({
  id,
  taskId,
  startedAt: endedAt - minutes * 60_000,
  endedAt,
  durationSec: minutes * 60,
  updatedAt: endedAt,
  deletedAt: null,
});

/**
 * Week 16–22 Nov: s1 + s2 + s3 + s4 + s5 = 25 + 25 + 25 + 50 + 25 = 150 min (5 sessions); previous week (same 5 days) has s6 = 100 min.
 * Today (20th): s1 s2 s3 = 75 min. Streak: 19th and 20th = 2 days. All time: 250 min in 6 sessions.
 */
const TAGS = [{ id: 'g1', name: 'Học', color: '#5AA9FF', createdAt: 1, updatedAt: 1, deletedAt: null }];
const TASKS = [
  task('t1', 'Viết báo cáo', { tagIds: ['g1'] }),
  task('t2', 'Dọn nhà'),
  task('t3', 'Việc đã xóa', { deletedAt: 5, updatedAt: 5 }),
];
const SESSIONS = [
  sess('s1', 't1', end(20, 9, 25), 25),
  sess('s2', 't2', end(20, 10, 25), 25),
  sess('s3', null, end(20, 11, 25), 25),
  sess('s4', 't1', end(19, 9, 25), 50),
  sess('s5', 't2', end(17, 9, 25), 25),
  sess('s6', 't1', end(12, 9, 25), 100),
];

async function seeded(page: Page): Promise<string[]> {
  await page.clock.install({ time: NOW });
  const errors = await start(page);
  await seedIdb(page, { tags: TAGS, tasks: TASKS, sessions: SESSIONS });
  await reloadApp(page);
  return errors;
}

async function openStats(page: Page, tab?: string): Promise<Locator> {
  await dockButton(page, 'Thống kê').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (tab) await dialog.getByRole('radio', { name: tab }).click();
  return dialog;
}

async function openData(page: Page): Promise<Locator> {
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Dữ liệu và sao lưu' }).click();
  await expect(dialog.getByRole('button', { name: 'Xuất sao lưu (JSON)' })).toBeVisible();
  return dialog;
}

const liveSessions = async (page: Page) =>
  (await readIdb<{ deletedAt: number | null }>(page, 'sessions')).filter((s) => s.deletedAt === null);

test('Thống kê: ba ô, tổng kỳ, so với kỳ trước, biểu đồ cột, theo tag, việc nhiều nhất', async ({ page }) => {
  const errors = await seeded(page);
  const dialog = await openStats(page);

  await expect(dialog.getByTestId('tile-today')).toContainText('1 giờ 15');
  await expect(dialog.getByTestId('tile-today')).toContainText('3 phiên');
  await expect(dialog.getByTestId('tile-streak')).toContainText('2 ngày');
  await expect(dialog.getByTestId('tile-total')).toContainText('4 giờ 10');
  await expect(dialog.getByTestId('tile-total')).toContainText('6 phiên');

  await expect(dialog.getByTestId('period-label')).toContainText('Tuần này');
  await expect(dialog.getByTestId('period-label')).toContainText('16/11 – 22/11');
  await expect(dialog.getByTestId('period-total')).toHaveText('2 giờ 30');
  await expect(dialog.getByTestId('period-delta')).toHaveText('+50% so với kỳ trước');

  const chart = dialog.getByRole('img', { name: 'Thời gian tập trung theo ngày' });
  await expect(chart.locator('g[data-key]')).toHaveCount(7);
  await expect(chart.locator('g[data-key="2026-11-20"]')).toHaveAttribute('data-value', '75');
  await expect(chart.locator('g[data-key="2026-11-19"]')).toHaveAttribute('data-value', '50');
  await expect(chart.locator('g[data-key="2026-11-18"]')).toHaveAttribute('data-value', '0');

  const byTag = dialog.getByTestId('by-tag').locator('li');
  await expect(byTag).toHaveCount(3);
  await expect(byTag.nth(0)).toContainText('Học');
  await expect(byTag.nth(0)).toContainText('1 giờ 15');
  await expect(byTag.nth(1)).toContainText('Việc chưa gắn tag');
  await expect(byTag.nth(1)).toContainText('50 phút');
  await expect(byTag.nth(2)).toContainText('Phiên tự do');
  await expect(byTag.nth(2)).toContainText('25 phút');

  const tops = dialog.getByTestId('top-tasks').locator('li');
  await expect(tops.nth(0)).toContainText('Viết báo cáo');
  await expect(tops.nth(0)).toContainText('2 phiên');
  await expect(tops.nth(1)).toContainText('Dọn nhà');
  expect(errors).toEqual([]);
});

test('Thống kê: chuyển Tuần / Tháng, kỳ trước / kỳ sau, kỳ trống', async ({ page }) => {
  await seeded(page);
  const dialog = await openStats(page);
  const next = dialog.getByRole('button', { name: 'Kỳ sau' });
  await expect(next).toBeDisabled(); // nothing after the current period

  await dialog.getByRole('button', { name: 'Kỳ trước' }).click();
  await expect(dialog.getByTestId('period-label')).toContainText('Tuần trước');
  await expect(dialog.getByTestId('period-total')).toHaveText('1 giờ 40');
  await expect(next).toBeEnabled();

  await dialog.getByRole('button', { name: 'Kỳ trước' }).click();
  await expect(dialog.getByText('Chưa có phiên tập trung nào trong kỳ này.')).toBeVisible();
  await expect(dialog.getByTestId('period-total')).toHaveText('0 phút');
  await expect(dialog.getByTestId('period-delta')).toHaveText('Chưa có kỳ trước để so sánh');

  await dialog.getByRole('radio', { name: 'Tháng' }).click();
  await expect(dialog.getByTestId('period-label')).toContainText('Tháng này');
  await expect(dialog.getByTestId('period-total')).toHaveText('4 giờ 10'); // the whole of November
  await expect(
    dialog.getByRole('img', { name: 'Thời gian tập trung theo ngày' }).locator('g[data-key]'),
  ).toHaveCount(30);
  await expect(next).toBeDisabled(); // switching kind goes back to the current period
});

test('Thống kê: tab Chi tiết — chuỗi dài nhất, trung bình, bản đồ nhiệt 12 tuần, giờ trong ngày', async ({
  page,
}) => {
  await seeded(page);
  const dialog = await openStats(page, 'Chi tiết');
  await expect(dialog.getByTestId('tile-longest')).toContainText('2 ngày');
  await expect(dialog.getByTestId('tile-active')).toContainText('4'); // 12th, 17th, 19th, 20th
  await expect(dialog.getByTestId('tile-avg')).toContainText('1 giờ 3'); // 250 min / 4 days = 62.5 → 63
  const cells = dialog.getByTestId('heatmap').locator('.cell');
  await expect(cells).toHaveCount(84);
  await expect(dialog.getByTestId('heatmap').locator('[data-date="2026-11-20"]')).toHaveAttribute(
    'data-minutes',
    '75',
  );
  await expect(dialog.getByTestId('heatmap').locator('[data-date="2026-11-20"]')).toHaveClass(/lv3/);
  await expect(dialog.getByTestId('heatmap').locator('[data-date="2026-11-21"]')).toHaveClass(/future/);
  await expect(
    dialog.getByRole('img', { name: 'Giờ tập trung trong ngày' }).locator('g[data-key]'),
  ).toHaveCount(24);
});

test('Lịch sử: phiên theo ngày (mới nhất trước), xóa một phiên có hoàn tác, số liệu thống kê cập nhật theo', async ({
  page,
}) => {
  await seeded(page);
  const dialog = await openStats(page, 'Lịch sử');
  const days = dialog.locator('section[data-day]');
  await expect(days.first()).toHaveAttribute('data-day', '2026-11-20');
  await expect(days.first()).toContainText('Thứ Sáu, 20/11/2026');
  await expect(days.first()).toContainText('3 phiên · 1 giờ 15');
  const rows = days.first().locator('li[data-session]');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('11:00 – 11:25'); // newest first
  await expect(rows.first()).toContainText('Phiên tự do');
  await expect(rows.nth(1)).toContainText('Dọn nhà');
  await expect(rows.nth(2)).toContainText('Viết báo cáo');

  // delete the 10:00 session → toast with Undo; the day total drops
  await rows
    .nth(1)
    .getByRole('button', { name: /^Xóa phiên lúc 10:00/ })
    .click();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa một phiên' });
  await expect(toast).toBeVisible();
  await expect(days.first()).toContainText('2 phiên · 50 phút');
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(days.first()).toContainText('3 phiên · 1 giờ 15');

  await rows
    .nth(1)
    .getByRole('button', { name: /^Xóa phiên lúc 10:00/ })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã xóa một phiên' })).toHaveCount(0, {
    timeout: 8000,
  });
  const all = await readIdb<{ id: string; deletedAt: number | null }>(page, 'sessions');
  expect(all.find((s) => s.id === 's2')!.deletedAt).not.toBeNull(); // a tombstone, not erased

  await dialog.getByRole('radio', { name: 'Tổng quan' }).click();
  await expect(dialog.getByTestId('tile-today')).toContainText('50 phút');
  await expect(dialog.getByTestId('tile-total')).toContainText('3 giờ 45');
});

test('Lịch sử: trống thì có lời nhắn; ngày cũ hơn nằm sau nút "Xem thêm"', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await start(page);
  let dialog = await openStats(page, 'Lịch sử');
  await expect(dialog.getByText('Chưa có phiên nào được ghi.')).toBeVisible();

  // 20 different days: 14 shown first, the rest behind the button
  await seedIdb(page, {
    sessions: Array.from({ length: 20 }, (_, i) =>
      sess(`d${i}`, null, new Date(2026, 9, 1 + i, 10, 0).getTime(), 25),
    ),
  });
  await reloadApp(page);
  dialog = await openStats(page, 'Lịch sử');
  await expect(dialog.locator('section[data-day]')).toHaveCount(14);
  await dialog.getByRole('button', { name: 'Xem thêm ngày cũ hơn' }).click();
  await expect(dialog.locator('section[data-day]')).toHaveCount(20);
  await expect(dialog.getByRole('button', { name: 'Xem thêm ngày cũ hơn' })).toHaveCount(0);
});

test('Sao lưu: xuất JSON đầy đủ (kể cả phiên và đánh dấu hằng ngày) và CSV phiên', async ({ page }) => {
  await seeded(page);
  await seedIdb(page, {
    checks: [{ key: 't2:2026-11-20', taskId: 't2', date: '2026-11-20', done: true, updatedAt: 3 }],
  });
  await reloadApp(page);
  const dialog = await openData(page);

  const [json] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /^Xuất sao lưu \(JSON\)/ }).click(),
  ]);
  expect(json.suggestedFilename()).toMatch(/^lofi-focus-\d{8}-\d{4}\.json$/);
  const file = JSON.parse(readFileSync((await json.path())!, 'utf8'));
  expect(file).toMatchObject({
    format: 'lofi-focus',
    version: 1,
    counts: { tasks: 2, tags: 1, checklist: 0, dailyChecks: 1, sessions: 6 },
  });
  expect(file.tasks).toHaveLength(3); // the deleted task is a tombstone in the file
  expect(file.sessions).toHaveLength(6);
  expect(file.dailyChecks).toHaveLength(1);
  expect(file.settings.pomodoro.focusMin).toBe(25);

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /^Xuất lịch sử phiên \(CSV\)/ }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/^lofi-focus-sessions-\d{8}\.csv$/);
  const text = readFileSync((await csv.path())!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff); // BOM so Excel reads Vietnamese
  const lines = text.slice(1).trim().split(/\r?\n/);
  expect(lines[0]).toBe('date,start,end,minutes,task,task_id,session_id');
  expect(lines).toHaveLength(7); // header + 6 sessions
  expect(lines[1]).toContain('2026-11-12,07:45,09:25,100,Viết báo cáo,t1,s6'); // oldest first
  expect(lines.some((l) => l.includes('Dọn nhà'))).toBe(true);
});

test('Sao lưu: xóa lịch sử cần xác nhận; nhập lại với "khôi phục mục đã xóa" đưa phiên trở lại; nhập lần hai không nhân đôi', async ({
  page,
}) => {
  await seeded(page);
  const dialog = await openData(page);
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /^Xuất sao lưu \(JSON\)/ }).click(),
  ]);
  const backup = readFileSync((await dl.path())!);
  expect(await liveSessions(page)).toHaveLength(6);

  // confirmation step: "keep" does nothing
  await dialog.getByRole('button', { name: 'Xóa toàn bộ lịch sử phiên' }).click();
  const confirm = dialog.getByRole('alertdialog');
  await expect(confirm).toContainText('Xóa tất cả 6 phiên?');
  await confirm.getByRole('button', { name: 'Giữ lại' }).click();
  expect(await liveSessions(page)).toHaveLength(6);
  await dialog.getByRole('button', { name: 'Xóa toàn bộ lịch sử phiên' }).click();
  await dialog.getByRole('alertdialog').getByRole('button', { name: 'Xóa tất cả' }).click();
  await expect(dialog.getByTestId('data-message')).toHaveText('Đã xóa lịch sử phiên.');
  expect(await liveSessions(page)).toHaveLength(0);
  expect((await readIdb(page, 'tasks')).length).toBe(3); // the task list is untouched

  // import the old backup: the local deletions are newer, so by default nothing is brought back
  const input = dialog.getByTestId('import-file');
  await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
  const preview = dialog.getByTestId('import-preview');
  await expect(preview).toContainText('File sao lưu Lofi Focus');
  await expect(preview).toContainText('Phiên: thêm 0, cập nhật 0');
  await preview.getByRole('checkbox', { name: /Khôi phục cả những mục đã xóa/ }).check();
  await expect(preview).toContainText('Phiên: thêm 0, cập nhật 6');
  await preview.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(dialog.getByTestId('data-message')).toHaveText('Đã nhập xong.');
  expect(await liveSessions(page)).toHaveLength(6);

  // importing the same file again changes nothing
  await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
  await expect(dialog.getByTestId('data-message')).toHaveText('Không có gì mới để nhập.');
  expect(await liveSessions(page)).toHaveLength(6);
  expect((await readIdb(page, 'sessions')).length).toBe(6); // no duplicates
});

test('Sao lưu: nhập vào một app trống khôi phục đúng việc, tag, mục con, phiên', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await start(page);
  const backup = {
    format: 'lofi-focus',
    version: 1,
    exportedAt: 1,
    settings: null,
    tasks: [task('t1', 'Viết báo cáo', { tagIds: ['g1'] })],
    tags: TAGS,
    checklist: [
      {
        id: 'i1',
        taskId: 't1',
        title: 'Soạn slide',
        doneOn: null,
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
    dailyChecks: [],
    sessions: [sess('s1', 't1', end(20, 9, 25), 25), { id: 'bad' }],
  };
  const dialog = await openData(page);
  await dialog.getByTestId('import-file').setInputFiles({
    name: 'b.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  const preview = dialog.getByTestId('import-preview');
  await expect(preview).toContainText('Việc: thêm 1, cập nhật 0, xóa 0');
  await expect(preview).toContainText('Tag: thêm 1');
  await expect(preview).toContainText('Mục con: thêm 1');
  await expect(preview).toContainText('Phiên: thêm 1');
  await expect(preview).toContainText('1 bản ghi lỗi đã bị bỏ qua.');
  await preview.getByRole('button', { name: 'Hủy' }).click();
  expect(await readIdb(page, 'tasks')).toHaveLength(0); // cancel writes nothing

  await dialog.getByTestId('import-file').setInputFiles({
    name: 'b.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await dialog.getByTestId('import-preview').getByRole('button', { name: 'Áp dụng' }).click();
  await expect(dialog.getByTestId('data-message')).toContainText('Đã nhập xong.');
  expect(await readIdb(page, 'tasks')).toHaveLength(1);
  expect(await readIdb(page, 'items')).toHaveLength(1);
  expect(await liveSessions(page)).toHaveLength(1);

  await reloadApp(page); // it is really stored
  const todo = await openTodo(page);
  await expect(todo.locator('li[data-task]').filter({ hasText: 'Viết báo cáo' })).toContainText(
    'Mục con 0/1',
  );
});

test('Sao lưu: nhập file xuất từ Cà Chua (cachua-todo v1) — xem trước rồi áp dụng; file sai báo lỗi dễ hiểu', async ({
  page,
}) => {
  await start(page);
  const cachua = {
    format: 'cachua-todo',
    version: 1,
    exportedAt: 1700000000000,
    counts: { tasks: 2, tags: 1, checklist: 1 },
    tasks: [
      { ...task('c1', 'Mua sữa', { status: 'todo', tagIds: ['ct'] }), deletedAt: null },
      { ...task('c2', 'Trả bài', { kind: 'daily', weekdays: 31, status: 'todo' }), deletedAt: null },
    ],
    tags: [{ id: 'ct', name: 'Nhà', color: '#35D0A0', createdAt: 1, updatedAt: 1, deletedAt: null }],
    checklist: [
      {
        id: 'ci',
        taskId: 'c1',
        title: 'Sữa tươi',
        doneOn: null,
        position: 0,
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
  };
  const dialog = await openData(page);
  const input = dialog.getByTestId('import-file');
  await input.setInputFiles({
    name: 'cachua.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(cachua)),
  });
  const preview = dialog.getByTestId('import-preview');
  await expect(preview).toContainText('File từ Cà Chua');
  await expect(preview).toContainText('Việc: thêm 2');
  await expect(preview).not.toContainText('Phiên:'); // a Cà Chua file has no sessions
  await preview.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(dialog.getByTestId('data-message')).toContainText('Đã nhập xong.');

  await input.setInputFiles({
    name: 'cachua.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(cachua)),
  });
  await expect(dialog.getByTestId('data-message')).toHaveText('Không có gì mới để nhập.'); // idempotent
  expect(await readIdb(page, 'tasks')).toHaveLength(2);

  // wrong files
  await input.setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('không phải json'),
  });
  await expect(dialog.getByTestId('data-message')).toContainText('không đúng định dạng');
  await input.setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"khac"}'),
  });
  await expect(dialog.getByTestId('data-message')).toContainText('không phải file sao lưu của Lofi Focus');
  await input.setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"lofi-focus","version":99}'),
  });
  await expect(dialog.getByTestId('data-message')).toBeVisible();
  expect(await readIdb(page, 'tasks')).toHaveLength(2); // still untouched
});

test('Thống kê và Sao lưu: đổi sang tiếng Anh thì mọi nhãn đổi theo', async ({ page }) => {
  await seeded(page);
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Stats').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Overview' })).toBeVisible();
  await expect(dialog.getByTestId('period-label')).toContainText('This week');
  await expect(dialog.getByTestId('period-delta')).toHaveText('+50% vs previous period');
  await expect(dialog.getByTestId('by-tag')).toContainText('Tasks without a tag');
  await dialog.getByRole('radio', { name: 'History' }).click();
  await expect(dialog.locator('section[data-day]').first()).toContainText('Friday, 20/11/2026');
  await expect(dialog.getByRole('button', { name: /^Delete the session at/ }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Settings').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Data and backup' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: /^Export backup \(JSON\)/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Delete the whole session history' }),
  ).toBeVisible();
});

test('Thống kê và Sao lưu: vùng chạm đủ lớn, không tràn ngang, không lỗi console', async ({ page }, info) => {
  const errors = await seeded(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const small = (dialog: Locator) =>
    dialog.locator('button, input[type="search"], select, [role="radio"]').evaluateAll(
      (els, m) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => ({
            name: e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.tagName,
            r: e.getBoundingClientRect(),
          }))
          .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < m - 0.5 || r.width < m - 0.5))
          .map(({ name, r }) => `${name}: ${Math.round(r.width)}×${Math.round(r.height)}`),
      min,
    );

  const stats = await openStats(page);
  await page.waitForTimeout(600);
  for (const tab of ['Tổng quan', 'Chi tiết', 'Lịch sử']) {
    await stats.getByRole('radio', { name: tab }).click();
    expect(await small(stats), `${info.project.name} ${tab}`).toEqual([]);
    const overflow = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
      return [...document.querySelectorAll('[role="dialog"] *')].filter(
        (e) => e.getBoundingClientRect().right > d.right + 1 && e.getBoundingClientRect().width > 0,
      ).length;
    });
    expect(overflow, `${tab} overflow`).toBe(0);
  }
  await stats.getByRole('button', { name: 'Đóng' }).click();
  const data = await openData(page);
  await page.waitForTimeout(600);
  expect(await small(data), `${info.project.name} data`).toEqual([]);
  expect(errors).toEqual([]);
});

test('Thống kê: với 10 000 phiên vẫn mở nhanh và đúng tổng', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await start(page);
  await seedIdb(page, {
    sessions: Array.from({ length: 10_000 }, (_, i) =>
      sess(`m${i}`, null, end(20, 12, 0) - (i % 300) * 86_400_000 - i, 20),
    ),
  });
  await reloadApp(page);
  const t0 = Date.now();
  const dialog = await openStats(page);
  await expect(dialog.getByTestId('tile-total')).toContainText('10000 phiên');
  expect(Date.now() - t0).toBeLessThan(5000);
  await expect(dialog.getByTestId('tile-total')).toContainText('3333 giờ 20'); // 10 000 × 20 min
});
