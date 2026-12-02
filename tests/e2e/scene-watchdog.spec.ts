import { expect, test, type Page } from '@playwright/test';
import { dockButton, shownVideo, start } from './helpers';

/**
 * The scene video must not stay frozen (core/videoWatch.ts). On a real Chrome, a GPU process restart (sleep, display off, driver
 * reset) leaves the playing <video> paused with `error.code === 3` and its last frame on screen; that was reproduced with the
 * DevTools protocol (`Browser.crashGpuProcess`), which Playwright's headless browser cannot do. Here the same end state is put on
 * the element by hand: an `error` getter returning code 3, a pause, and the `error` event.
 */
test.use({ serviceWorkers: 'block' });

const DRY = JSON.stringify({
  v: 1,
  mood: 'chill',
  master: 70,
  music: 60,
  shuffle: true,
  repeat: false,
  ambience: {},
});

const shownLayer = (page: Page) =>
  page.evaluate(() => {
    const vids = [...document.querySelectorAll('video')];
    const i = vids.findIndex((v) => v.classList.contains('on'));
    const v = vids[i];
    return { index: i, time: v?.currentTime ?? 0, paused: v?.paused ?? true };
  });

/** What Chrome leaves after a GPU process restart: a decode error, paused, the frame still shown. */
const breakShownVideo = (page: Page, dispatch = true) =>
  page.evaluate((dispatch) => {
    const v = document.querySelector<HTMLVideoElement>('video.on')!;
    Object.defineProperty(v, 'error', {
      configurable: true,
      get: () => ({ code: 3, message: 'PIPELINE_ERROR_DECODE (test)' }),
    });
    v.pause();
    if (dispatch) v.dispatchEvent(new Event('error'));
  }, dispatch);

/** Makes the page look hidden / visible to the app (`document.hidden` + the event). */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

async function startPlaying(page: Page) {
  const errors = await start(page, { mix: DRY });
  const h264 = await page.evaluate(() =>
    document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"'),
  );
  test.skip(!h264, 'this browser build cannot play the H.264 scene videos');
  await expect.poll(() => shownVideo(page)).toContain('/chill-porch/night');
  await expect.poll(async () => (await shownLayer(page)).time).toBeGreaterThan(0.2);
  return errors;
}

async function recoveryRow(page: Page) {
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Kiểm tra thiết bị' }).click();
  return dialog.locator('.row', { hasText: 'Video cảnh tự chạy lại' });
}

test('video cảnh hỏng vì lỗi giải mã (GPU khởi động lại) thì tự tải lại và chạy tiếp, Kiểm tra thiết bị ghi lại', async ({
  page,
}) => {
  const errors = await startPlaying(page);
  const before = await shownLayer(page);
  await breakShownVideo(page);

  // the other layer takes over with the same file and moves
  await expect.poll(async () => (await shownLayer(page)).index).toBe(1 - before.index);
  expect(await shownVideo(page)).toContain('/chill-porch/night');
  const t = (await shownLayer(page)).time;
  await expect.poll(async () => (await shownLayer(page)).time).not.toBe(t);
  expect((await shownLayer(page)).paused).toBe(false);

  const row = await recoveryRow(page);
  await expect(row).toContainText('1 lần');
  await expect(row).toContainText('lỗi giải mã');
  expect(errors).toEqual([]);
});

test('lỗi xảy ra lúc tab đang ẩn: không tải lại trong nền, tải lại ngay khi quay về', async ({ page }) => {
  await startPlaying(page);
  const before = await shownLayer(page);
  await setHidden(page, true);
  await expect.poll(async () => (await shownLayer(page)).paused).toBe(true);
  await breakShownVideo(page);
  await page.waitForTimeout(1_000);
  expect((await shownLayer(page)).index).toBe(before.index); // nothing loads while hidden

  await setHidden(page, false);
  await expect.poll(async () => (await shownLayer(page)).index).toBe(1 - before.index);
  await expect.poll(async () => (await shownLayer(page)).paused).toBe(false);
});

test('video bị dừng ngoài ý muốn (không lỗi) thì được chạy lại ở nhịp kiểm tra sau, không cần tải lại', async ({
  page,
}) => {
  await startPlaying(page);
  const before = await shownLayer(page);
  await page.evaluate(() => document.querySelector<HTMLVideoElement>('video.on')!.pause());
  // the heartbeat runs every 5 s
  await expect.poll(async () => (await shownLayer(page)).paused, { timeout: 10_000 }).toBe(false);
  expect((await shownLayer(page)).index).toBe(before.index);
  await expect(await recoveryRow(page)).toContainText('Chưa lần nào');
});
