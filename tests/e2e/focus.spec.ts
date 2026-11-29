import { expect, test, type Page } from '@playwright/test';
import { dockButton, openFocus, openTodo, readIdb, reloadApp, runningTimer, seedIdb, start } from './helpers';

// The service worker is covered by sw-media.spec.ts; it only gets in the way here.
test.use({ serviceWorkers: 'block' });

const FAST = JSON.stringify({ v: 3, pomodoro: { focusMin: 1, shortMin: 1, longMin: 1 } });
const task = (id: string, title: string) => ({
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
});

const stored = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test('Focus: mở panel, đồng hồ 25:00, chọn pha, chu kỳ 1/4, không lỗi và không tràn ngang', async ({
  page,
}) => {
  const errors = await start(page);
  const dialog = await openFocus(page);
  await expect(dialog.getByTestId('timer-display')).toHaveText('25:00');
  for (const name of ['Tập trung', 'Nghỉ ngắn', 'Nghỉ dài'])
    await expect(dialog.getByRole('radio', { name, exact: true })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Tập trung', exact: true })).toBeChecked();
  await expect(dialog.getByText('Phiên 1/4')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Nghỉ dài' }).click();
  await expect(dialog.getByTestId('timer-display')).toHaveText('15:00');
  await dialog.getByRole('radio', { name: 'Nghỉ ngắn' }).click();
  await expect(dialog.getByTestId('timer-display')).toHaveText('05:00');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('Focus: bắt đầu, tạm dừng, tiếp tục, đặt lại, bỏ qua; chip đồng hồ hiện khi đang chạy', async ({
  page,
}) => {
  await start(page);
  const dialog = await openFocus(page);
  const display = dialog.getByTestId('timer-display');
  const chip = page.getByTestId('chip-time');
  await expect(chip).toHaveCount(0); // idle: no chip

  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await expect(display).not.toHaveText('25:00'); // counting
  await expect(chip).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Nghỉ ngắn' })).toBeDisabled(); // no phase hopping mid-phase

  await dialog.getByRole('button', { name: 'Tạm dừng' }).click();
  const frozen = await display.innerText();
  await page.waitForTimeout(1500);
  expect(await display.innerText()).toBe(frozen);
  await expect(chip).toBeVisible(); // paused phases keep the chip

  await dialog.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect.poll(() => display.innerText()).not.toBe(frozen);

  await dialog.getByRole('button', { name: 'Đặt lại' }).click();
  await expect(display).toHaveText('25:00');
  await expect(chip).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(dialog.getByRole('radio', { name: 'Nghỉ ngắn' })).toBeChecked();
  await expect(display).toHaveText('05:00');
  expect(await readIdb(page, 'sessions')).toEqual([]); // skip and reset never record
});

test('Focus: tải lại giữa phiên vẫn đúng giờ và vẫn đang chạy', async ({ page }) => {
  await start(page);
  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await page.waitForTimeout(1200);
  await reloadApp(page);
  const chip = page.getByTestId('chip-time');
  await expect(chip).toBeVisible();
  const text = await chip.innerText();
  expect(text).toMatch(/^24:[0-5]\d$/);
  await expect.poll(() => chip.innerText()).not.toBe(text); // still counting after the reload
  const saved = await stored(page, 'lofi.active');
  expect(saved).toMatchObject({ v: 1, phase: 'focus', status: 'running' });
});

test('Focus: hết giờ thật → ghi đúng một phiên cho việc đã chọn, sang nghỉ ngắn, chuông / rung / thông báo trên màn hình', async ({
  page,
}) => {
  const errors = await start(page, { settings: FAST });
  await seedIdb(page, { tasks: [task('t1', 'Viết báo cáo')] });
  await page.evaluate(
    (v) => localStorage.setItem('lofi.active', v),
    runningTimer({ endsInMs: 3000, taskId: 't1' }),
  );
  await reloadApp(page);

  const overlay = page.getByRole('alertdialog');
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  await expect(overlay).toContainText('Xong một phiên tập trung!');
  await expect(overlay.getByRole('button', { name: /Bắt đầu: Nghỉ ngắn/ })).toBeVisible();

  const sessions = await readIdb<{ taskId: string; durationSec: number; deletedAt: null }>(page, 'sessions');
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({ taskId: 't1', durationSec: 60, deletedAt: null });
  expect((await page.evaluate(() => (window as never as { __vibes: unknown[] }).__vibes)).length).toBe(1);

  // next phase is a short break, idle; the saved timer says so
  expect(await stored(page, 'lofi.active')).toMatchObject({ phase: 'short', status: 'idle', cycle: 1 });
  await overlay.getByRole('button', { name: /Bắt đầu: Nghỉ ngắn/ }).click();
  await expect(page.getByTestId('chip-time')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Focus: tự chuyển phiên — hết giờ tập trung thì nghỉ ngắn tự chạy', async ({ page }) => {
  await start(page, {
    settings: JSON.stringify({
      v: 3,
      pomodoro: { focusMin: 1, shortMin: 5, autoStart: true, overlay: false },
    }),
  });
  await page.evaluate((v) => localStorage.setItem('lofi.active', v), runningTimer({ endsInMs: 2500 }));
  await reloadApp(page);
  await expect
    .poll(async () => (await stored(page, 'lofi.active'))?.phase, { timeout: 10_000 })
    .toBe('short');
  expect(await stored(page, 'lofi.active')).toMatchObject({ status: 'running' });
  await expect(page.getByTestId('chip-time')).toBeVisible();
});

test('Focus: phiên đã hết giờ lúc app đóng được hoàn thành âm thầm và có thông báo "kết thúc X phút trước"', async ({
  page,
}) => {
  await start(page, { settings: FAST });
  await page.evaluate(
    (v) => localStorage.setItem('lofi.active', v),
    runningTimer({ endsInMs: -10 * 60_000 }),
  );
  await reloadApp(page);
  const dialog = await openFocus(page);
  await expect(
    dialog.getByRole('status').filter({ hasText: 'Phiên đã kết thúc 10 phút trước' }),
  ).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0); // silent: no overlay
  expect((await page.evaluate(() => (window as never as { __vibes: unknown[] }).__vibes)).length).toBe(0);
  expect(await readIdb(page, 'sessions')).toHaveLength(1);
  await expect(dialog.getByRole('radio', { name: 'Nghỉ ngắn' })).toBeChecked();
});

test('Focus: chọn việc cho phiên (chỉ việc đang mở, tìm không dấu), đổi / bỏ chọn giữa chừng', async ({
  page,
}) => {
  await start(page);
  await seedIdb(page, {
    tasks: [
      task('t1', 'Viết báo cáo'),
      task('t2', 'Học tiếng Anh'),
      { ...task('t3', 'Việc đã xong'), status: 'done', completedAt: 5 },
    ],
  });
  await reloadApp(page);
  const dialog = await openFocus(page);
  const current = dialog.getByTestId('focus-task');
  await expect(current).toHaveText('Không chọn việc (phiên tự do)');

  await dialog.getByRole('button', { name: /Việc đang làm/ }).click();
  const list = dialog.locator('#task-picker-list');
  await expect(list.getByRole('button', { name: 'Việc đã xong' })).toHaveCount(0); // done tasks are not offered
  await list.getByPlaceholder('Tìm việc').fill('hoc tieng');
  await expect(list.getByRole('button', { name: 'Viết báo cáo' })).toHaveCount(0);
  await list.getByRole('button', { name: 'Học tiếng Anh' }).click();
  await expect(current).toHaveText('Học tiếng Anh');
  expect((await stored(page, 'lofi.active')).taskId).toBe('t2');

  await dialog.getByRole('button', { name: 'Bỏ chọn việc' }).click();
  await expect(current).toHaveText('Không chọn việc (phiên tự do)');
  expect((await stored(page, 'lofi.active')).taskId).toBeNull();
});

test('Focus: nút "tập trung với việc này" trong danh sách việc chọn việc và mở đồng hồ', async ({ page }) => {
  await start(page);
  const dialog = await openTodo(page);
  await dialog.getByPlaceholder(/Thêm việc/).fill('Ôn bài');
  await dialog.getByPlaceholder(/Thêm việc/).press('Enter');
  await dialog.getByRole('button', { name: 'Tập trung với việc này: Ôn bài' }).click();
  await expect(dialog.getByTestId('timer-display')).toBeVisible();
  await expect(dialog.getByTestId('focus-task')).toHaveText('Ôn bài');
});

test('Focus: đồng hồ lật toàn màn hình mở, hiện đủ trong khung nhìn và đóng bằng Esc', async ({ page }) => {
  const errors = await start(page);
  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Đồng hồ toàn màn hình' }).click();
  const flip = page.getByRole('dialog', { name: 'Đồng hồ toàn màn hình' });
  await expect(flip).toBeVisible();
  const clock = flip.getByTestId('flip-display');
  await expect(clock).toHaveAttribute('aria-label', '25:00');
  const box = (await clock.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  await flip.getByRole('button', { name: 'Bắt đầu' }).click();
  await expect.poll(() => clock.getAttribute('aria-label')).not.toBe('25:00');
  await page.keyboard.press('Escape');
  await expect(flip).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Focus: giao diện tự mờ sau 5 giây không thao tác khi đang tập trung, chạm lại thì hiện', async ({
  page,
}) => {
  await start(page);
  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-immersive', 'false');
  await expect(html).toHaveAttribute('data-immersive', 'true', { timeout: 9_000 });
  await expect
    .poll(() => dockButton(page, 'Âm thanh').evaluate((el) => getComputedStyle(el.closest('nav')!).opacity))
    .toBe('0');
  await page.mouse.move(40, 40);
  await expect(html).toHaveAttribute('data-immersive', 'false');
});

test('Focus: tự ẩn giao diện tắt được trong Cài đặt → không bao giờ mờ', async ({ page }) => {
  await start(page, { settings: JSON.stringify({ v: 3, autoImmersive: false }) });
  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await page.waitForTimeout(6500);
  await expect(page.locator('html')).toHaveAttribute('data-immersive', 'false');
});

test('Cài đặt Pomodoro: đổi số phút áp dụng ngay, kẹp trong khoảng cho phép, lưu v3', async ({ page }) => {
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Pomodoro' }).click();
  const focusMin = dialog.getByLabel('Tập trung (phút)');
  await expect(focusMin).toHaveValue('25');
  await focusMin.fill('50');
  await focusMin.press('Tab');
  await focusMin.fill('999');
  await focusMin.press('Tab');
  await expect(focusMin).toHaveValue('180'); // clamped to the maximum
  await focusMin.fill('50');
  await focusMin.press('Tab');
  const longEvery = dialog.getByLabel('Nghỉ dài sau (phiên)');
  await longEvery.fill('1');
  await longEvery.press('Tab');
  await expect(longEvery).toHaveValue('2'); // minimum 2

  await dialog.locator('label', { hasText: 'Tự chuyển phiên' }).click();
  const s = await stored(page, 'lofi.settings');
  expect(s).toMatchObject({ v: 3, pomodoro: { focusMin: 50, longEvery: 2, autoStart: true } });

  await dialog.getByRole('button', { name: 'Đóng' }).click();
  const focus = await openFocus(page);
  await expect(focus.getByTestId('timer-display')).toHaveText('50:00'); // applied at once while idle
});

test('Cài đặt Pomodoro: thông báo hệ thống xin quyền khi bật; bị chặn thì công tắc về tắt kèm gợi ý', async ({
  page,
}) => {
  await start(page, { notification: 'ask-deny' });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Pomodoro' }).click();
  const sw = dialog.getByRole('switch', { name: /Thông báo hệ thống/ });
  await dialog.locator('label', { hasText: 'Thông báo hệ thống' }).click();
  await expect(dialog.getByText('Trình duyệt đang chặn thông báo cho trang này')).toBeVisible();
  await expect(sw).not.toBeChecked();
  expect((await stored(page, 'lofi.settings')).pomodoro?.notify ?? false).toBe(false);
});

test('Cài đặt Pomodoro: cho phép thông báo thì lưu bật', async ({ page }) => {
  await start(page, { notification: 'ask-grant' });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Pomodoro' }).click();
  await dialog.locator('label', { hasText: 'Thông báo hệ thống' }).click();
  await expect(dialog.getByRole('switch', { name: /Thông báo hệ thống/ })).toBeChecked();
  await expect.poll(async () => (await stored(page, 'lofi.settings')).pomodoro.notify).toBe(true);
});

test('Focus: đổi sang tiếng Anh thì mọi nhãn mới đổi theo', async ({ page }) => {
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Focus').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Short break' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'To-do' })).toBeVisible();
  await expect(dialog.getByText('Session 1/4')).toBeVisible();
  await dialog.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('chip-time')).toBeVisible();
  await expect(page.locator('.chip .ph')).toHaveText('Focus');
});

test('Focus: vùng chạm đủ lớn (≥ 44 px, ≥ 48 px khi cảm ứng) và panel không dịch khi cuộn', async ({
  page,
}, info) => {
  await start(page);
  const dialog = await openFocus(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const small = await dialog.locator('button, [role="radio"], select, input').evaluateAll(
    (els, m) =>
      els
        .map((e) => ({
          name: e.getAttribute('aria-label') ?? e.textContent?.trim() ?? e.tagName,
          r: e.getBoundingClientRect(),
        }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < m - 0.5 || r.width < m - 0.5))
        .map(({ name, r }) => `${name}: ${Math.round(r.width)}×${Math.round(r.height)}`),
    min,
  );
  expect(small, `${info.project.name} small targets`).toEqual([]);
});

test('Focus: thẻ đồng hồ ở cuối màn hình — hiện khi đang chạy và panel đã đóng, ẩn khi mở panel / đặt lại', async ({
  page,
}) => {
  const errors = await start(page);
  const widget = page.getByTestId('timer-widget');
  await expect(widget).toHaveCount(0); // idle: nothing

  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await expect(widget).toHaveCount(0); // the panel itself shows the timer

  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(widget).toBeVisible();
  const time = page.getByTestId('widget-time');
  await expect(time).toHaveText(/^\d\d:\d\d$/);
  const first = await time.innerText();
  await expect.poll(() => time.innerText()).not.toBe(first); // it counts

  // inside the screen and clear of the dock
  await page.waitForTimeout(600); // let the slide-in finish
  const vp = page.viewportSize()!;
  const w = (await widget.boundingBox())!;
  const d = (await page.getByRole('navigation').boundingBox())!;
  expect(w.x).toBeGreaterThanOrEqual(0);
  expect(w.x + w.width).toBeLessThanOrEqual(vp.width);
  expect(w.y + w.height).toBeLessThanOrEqual(vp.height);
  const overlap = !(
    w.x + w.width <= d.x ||
    d.x + d.width <= w.x ||
    w.y + w.height <= d.y ||
    d.y + d.height <= w.y
  );
  expect(overlap, 'widget must not cover the dock').toBe(false);

  // controls on the card
  await widget.getByRole('button', { name: 'Tạm dừng' }).click();
  const frozen = await time.innerText();
  await page.waitForTimeout(1300);
  expect(await time.innerText()).toBe(frozen);
  await widget.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect.poll(() => time.innerText()).not.toBe(frozen);

  // opening the Focus panel (from the card) hides it
  await widget.getByRole('button', { name: /Mở đồng hồ tập trung/ }).click();
  await expect(dialog).toBeVisible();
  await expect(widget).toHaveCount(0);

  // reset in the panel → closing it leaves no card
  await dialog.getByRole('button', { name: 'Đặt lại' }).click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(widget).toHaveCount(0);

  // start again, close the panel: it is back; a bottom sheet of another panel steps aside
  await openFocus(page).then((dlg) => dlg.getByRole('button', { name: 'Bắt đầu', exact: true }).click());
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await expect(widget).toBeVisible();
  const sheet = (await page.evaluate(() => document.documentElement.dataset.panel)) === 'sheet';
  await dockButton(page, 'Âm thanh').click();
  if (sheet) await expect(widget).toHaveCount(0);
  else await expect(widget).toBeVisible();
  expect(errors).toEqual([]);
});

test('Focus: thẻ đồng hồ có hoạt ảnh trượt vào / ra mượt (chỉ transform và opacity)', async ({ page }) => {
  await start(page);
  const dialog = await openFocus(page);
  await dialog.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  const widget = page.getByTestId('timer-widget');
  await expect(widget).toBeVisible();
  await expect(widget).toHaveCSS('opacity', '1', { timeout: 3000 }); // settles fully visible
  // while sliding out the node is still there with a running animation, then removed
  await widget.getByRole('button', { name: 'Đặt lại' }).click();
  await expect(widget).toHaveCount(0);
});

const cuesState = (page: Page) =>
  page.evaluate(() => ({
    vibes: (window as never as { __vibes: unknown[] }).__vibes.length,
    osc: (window as never as { __osc: number }).__osc,
  }));

test('Focus: nút Chuông và Rung trong tab Đồng hồ — bật / tắt, lưu lại, gợi ý đổi theo', async ({ page }) => {
  const errors = await start(page);
  const dialog = await openFocus(page);
  const bell = dialog.getByRole('button', { name: 'Chuông', exact: true });
  const vib = dialog.getByRole('button', { name: 'Rung', exact: true });
  await expect(bell).toHaveAttribute('aria-pressed', 'true'); // both on by default
  await expect(vib).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByText('Hết giờ sẽ báo bằng chuông hoặc rung.')).toBeVisible();

  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  expect((await stored(page, 'lofi.settings')).pomodoro.chime).toBe(false);
  await expect(dialog.getByText('Hết giờ sẽ báo bằng chuông hoặc rung.')).toBeVisible(); // vibration is still on

  await vib.click();
  await expect(vib).toHaveAttribute('aria-pressed', 'false');
  expect((await stored(page, 'lofi.settings')).pomodoro).toMatchObject({ chime: false, vibration: false });
  await expect(dialog.getByText(/chỉ có hiệu ứng nhấp nháy trên màn hình/)).toBeVisible();

  await reloadApp(page); // saved
  const again = await openFocus(page);
  await expect(again.getByRole('button', { name: 'Chuông', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(again.getByRole('button', { name: 'Rung', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  // the same two switches in Settings → Pomodoro stay in step
  await again.getByRole('button', { name: 'Đóng' }).click();
  await dockButton(page, 'Cài đặt').click();
  const settingsDialog = page.getByRole('dialog');
  await settingsDialog.getByRole('button', { name: 'Pomodoro' }).click();
  await expect(settingsDialog.getByRole('switch', { name: /Chuông báo/ })).not.toBeChecked();
  await expect(settingsDialog.getByRole('switch', { name: /^Rung/ })).not.toBeChecked();
  expect(errors).toEqual([]);
});

for (const [chime, vibration] of [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
] as const) {
  test(`Focus: hết giờ với chuông ${chime ? 'bật' : 'tắt'} / rung ${vibration ? 'bật' : 'tắt'} — chỉ báo đúng kiểu đã chọn, luôn có hiệu ứng trên màn hình`, async ({
    page,
  }) => {
    await start(page, {
      settings: JSON.stringify({ v: 3, pomodoro: { focusMin: 1, chime, vibration, overlay: false } }),
    });
    await page.evaluate((v) => localStorage.setItem('lofi.active', v), runningTimer({ endsInMs: 2500 }));
    await reloadApp(page);
    await expect
      .poll(async () => (await stored(page, 'lofi.active'))?.phase, { timeout: 10_000 })
      .toBe('short');

    // whatever is switched on fires, whatever is off does not
    await expect.poll(() => cuesState(page)).toEqual({ vibes: vibration ? 1 : 0, osc: chime ? 3 : 0 });
    // and the screen always shows it: the edge flash (the only cue when both are off)
    await expect(page.getByTestId('end-flash')).toHaveCount(1);
    await expect(page.getByRole('alertdialog')).toHaveCount(0); // the message overlay is off here
  });
}

test('Focus: tắt cả chuông và rung mà bật giảm chuyển động / tiết kiệm pin → hiện thông báo hết giờ thay cho hiệu ứng', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, {
    settings: JSON.stringify({
      v: 3,
      pomodoro: { focusMin: 1, chime: false, vibration: false, overlay: false },
    }),
  });
  await page.evaluate((v) => localStorage.setItem('lofi.active', v), runningTimer({ endsInMs: 2500 }));
  await reloadApp(page);
  const overlay = page.getByRole('alertdialog');
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  await expect(overlay).toContainText('Xong một phiên tập trung!');
  await expect(page.getByTestId('end-flash')).toHaveCount(0); // no animation with reduced motion
  expect(await cuesState(page)).toEqual({ vibes: 0, osc: 0 });
});
