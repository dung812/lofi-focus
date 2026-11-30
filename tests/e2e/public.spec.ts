import { expect, test } from '@playwright/test';
import { dockButton, shownVideo, start } from './helpers';

/**
 * The PUBLIC build (`vite build --mode public`: what gets deployed), served on its own port by playwright.config.ts and run
 * only by the `public` project. It has no lofi.co content: no lofi.co scene and no ambient sounds (they are all lofi.co's).
 * The rest of the app must work exactly as before, and nothing may still ask for a file that is not there.
 */
test.use({ serviceWorkers: 'block' });

const MOODS = ['Chill', 'Jazz', 'Piano', 'Buồn ngủ'];
const LOCAL_ONLY_URL =
  /\/assets\/ambience\/|\/ambience-icons\/|\/scenes\/chill-vibes\/|\/scene-thumbs\/chill-vibes/;

async function openMixerNoAmbience(page: import('@playwright/test').Page) {
  await dockButton(page, 'Âm thanh').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('track-label')).toBeVisible();
  return dialog;
}

test('bản public: mixer chỉ có nhạc (không âm nền), không có cảnh lofi.co, không tải tệp nào của lofi.co', async ({
  page,
}) => {
  const requested: string[] = [];
  page.on('request', (r) => requested.push(new URL(r.url()).pathname));
  const errors = await start(page);

  // the Work scene, and no scene picker (only one scene)
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/night');
  await expect(dockButton(page, 'Cảnh')).toHaveCount(0);
  await dockButton(page, 'Đổi ngày / đêm').click();
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/day');

  // the mixer: master and music only, no ambient groups, no "silence ambient sounds"; reset and presets stay
  const dialog = await openMixerNoAmbience(page);
  await expect(dialog.locator('input[type="range"]')).toHaveCount(2);
  for (const group of ['Thành phố', 'Ấm cúng', 'Thiên nhiên', 'Nước và thời tiết'])
    await expect(dialog.getByRole('heading', { name: group })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Tắt hết âm nền' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Mặc định' })).toBeVisible();

  // every mood still has music that plays
  for (const mood of MOODS) {
    await dialog.getByRole('radio', { name: mood }).click();
    await expect(dialog.getByTestId('track-label').locator('.name')).not.toHaveText('');
    await expect
      .poll(() => page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.src))
      .toContain(
        `/assets/music/${{ Chill: 'chill', Jazz: 'jazz', Piano: 'piano', 'Buồn ngủ': 'sleepy' }[mood]}/`,
      );
  }

  // presets work without any ambient sound
  await dialog.getByLabel('Tên preset').fill('Public');
  await dialog.getByRole('button', { name: 'Lưu mix này' }).click();
  await expect(dialog.getByRole('button', { name: 'Áp dụng preset Public' })).toBeVisible();

  // nothing asked for a lofi.co file, and the files are really not on the server
  expect(requested.filter((p) => LOCAL_ONLY_URL.test(p))).toEqual([]);
  for (const path of [
    '/assets/ambience/wind.mp3',
    '/assets/scenes/chill-vibes/day.webp',
    '/assets/ui/ambience-icons/wind.svg',
  ]) {
    const res = await page.request.get(path);
    expect(res.headers()['content-type'] ?? '', path).toContain('text/html'); // the app page (SPA fallback), not the file
  }
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('bản public: Cài đặt không nhắc lofi.co; gói ngoại tuyến chỉ có nhạc và video; nguồn asset chỉ còn các pack công khai', async ({
  page,
}) => {
  await start(page);
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('button', { name: 'Nhạc và giấy phép' }).click();
  await expect(dialog.getByTestId('credits-packs').locator('li[data-pack]')).toHaveCount(3);
  for (const id of ['core', 'personal', 'cc-music'])
    await expect(dialog.locator(`li[data-pack="${id}"]`)).toHaveCount(1);
  await expect(dialog.locator('li[data-pack="lofi-co-legacy"], li[data-pack="lofi-co-scenes"]')).toHaveCount(
    0,
  );
  expect((await dialog.innerText()).toLowerCase()).not.toContain('lofi.co');

  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dùng ngoại tuyến' }).click();
  const offline = page.getByRole('dialog');
  await expect(offline.locator('li[data-kind]')).toHaveCount(2);
  await expect(offline.locator('li[data-kind="music"]')).toBeVisible();
  await expect(offline.locator('li[data-kind="video"]')).toBeVisible();
  await expect(offline.locator('li[data-kind="ambience"]')).toHaveCount(0);
  // only the Work scene's dry variants (2 pictures), nothing for rain that can never happen
  await expect(offline.locator('li[data-kind="video"]')).toContainText('/ 2');
});

test('bản public: hộp gợi ý lần đầu nói về nhạc, không nhắc âm nền hay mưa', async ({ page }) => {
  await start(page, { coach: true });
  const card = page.getByRole('region', { name: 'Gợi ý sử dụng' });
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(card.getByTestId('coach-text')).toContainText('Chọn nhạc');
  await expect(card.getByTestId('coach-text')).not.toContainText('mưa');
});

test('bản public: mix đã lưu từ bản local (có âm nền) vẫn mở được, âm nền lạ bị bỏ qua, cảnh không chuyển sang mưa', async ({
  page,
}) => {
  const errors = await start(page, {
    mix: JSON.stringify({
      v: 1,
      mood: 'jazz',
      master: 55,
      music: 45,
      ambience: { 'city-rain': 60, wind: 30 },
    }),
    settings: JSON.stringify({ v: 3, sceneId: 'chill-vibes', timeOfDay: 'day' }),
  });
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/day'); // the saved lofi.co scene falls back to Work
  expect(await shownVideo(page)).not.toContain('rain');
  const dialog = await openMixerNoAmbience(page);
  await expect(dialog.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  await expect(dialog.getByRole('slider', { name: 'Âm lượng tổng', exact: true })).toHaveValue('55');
  // the next change rewrites the saved mix: only the sounds this build has remain in it (none)
  await dialog.getByRole('slider', { name: 'Nhạc', exact: true }).fill('50');
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.mix')!));
  expect(Object.keys(stored.ambience ?? {})).toEqual([]);
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});
