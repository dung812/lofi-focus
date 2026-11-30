import { expect, test, type Page } from '@playwright/test';
import { allAmbiences } from '../../src/content';
import { vi } from '../../src/lib/i18n/vi';
import { dockButton, openMixer, setSlider, shownVideo, start } from './helpers';

/**
 * The PUBLIC build (`vite build --mode public`: what gets deployed), served on its own port by playwright.config.ts and run
 * only by the `public` project. It has no lofi.co content: no lofi.co scene, and the 15 ambient sounds are the ones the app
 * makes by code (no files). Everything else must work exactly as in the local build, and nothing may ask for a file that is
 * not there.
 */
test.use({ serviceWorkers: 'block' });

const MOODS = ['Chill', 'Jazz', 'Piano', 'Buồn ngủ'];
const MOOD_FOLDER: Record<string, string> = {
  Chill: 'chill',
  Jazz: 'jazz',
  Piano: 'piano',
  'Buồn ngủ': 'sleepy',
};
const LOCAL_ONLY_URL =
  /\/assets\/ambience\/|\/ambience-icons\/|\/scenes\/chill-vibes\/|\/scene-thumbs\/chill-vibes/;
// the two sets of sounds share ids, groups and names, so the names come from the manifest
const AMBIENT_NAMES = allAmbiences.map((a) => vi[a.nameKey as keyof typeof vi] as string);

/** Records every AudioBuffer the app creates, so a test can look at the samples of the sounds made by code. */
async function recordBuffers(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __buffers: AudioBuffer[] };
    w.__buffers = [];
    const native = AudioContext.prototype.createBuffer;
    AudioContext.prototype.createBuffer = function (this: AudioContext, ...args: Parameters<typeof native>) {
      const buffer = native.apply(this, args);
      w.__buffers.push(buffer);
      return buffer;
    };
  });
}

const bufferStats = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __buffers: AudioBuffer[] }).__buffers.map((b) => {
      const x = b.getChannelData(0);
      let sum = 0;
      let peak = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        const v = x[i]!;
        if (!Number.isFinite(v)) bad++;
        sum += v * v;
        peak = Math.max(peak, Math.abs(v));
      }
      return {
        channels: b.numberOfChannels,
        length: b.length,
        rate: b.sampleRate,
        rms: Math.sqrt(sum / x.length),
        peak,
        bad,
      };
    }),
  );

test('bản public: âm nền do app tự tạo hoạt động đủ 15 âm, mưa vẫn chuyển cảnh, không có cảnh lofi.co, không tải tệp nào của lofi.co', async ({
  page,
}) => {
  expect(AMBIENT_NAMES).toHaveLength(15);
  const requested: string[] = [];
  const warnings: string[] = [];
  page.on('request', (r) => requested.push(new URL(r.url()).pathname));
  page.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  await recordBuffers(page);
  const errors = await start(page, {
    mix: JSON.stringify({
      v: 1,
      mood: 'chill',
      master: 70,
      music: 60,
      shuffle: true,
      repeat: false,
      ambience: {},
    }),
    settings: JSON.stringify({ v: 3, timeOfDay: 'night' }),
  });

  // the Work scene, and no scene picker (only one scene)
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/night');
  await expect(dockButton(page, 'Cảnh')).toHaveCount(0);

  // the mixer: master + music + all 15 sounds, in four groups, each with an icon
  const dialog = await openMixer(page);
  await expect(dialog.locator('input[type="range"]')).toHaveCount(17);
  for (const group of ['Thành phố', 'Ấm cúng', 'Thiên nhiên', 'Nước và thời tiết'])
    await expect(dialog.getByRole('heading', { name: group })).toBeAttached();
  await expect(dialog.locator('.row[data-ambience] .ico svg')).toHaveCount(15);
  await expect(dialog.getByRole('button', { name: 'Tắt hết âm nền' })).toBeDisabled(); // nothing is playing yet

  // turning up the city rain renders its sound (two channels, the common loudness) and the scene turns rainy
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 40);
  await expect
    .poll(() => shownVideo(page), { timeout: 10_000 })
    .toContain('/assets/scenes/lofi-desk/rain-night');
  await expect
    .poll(async () => (await bufferStats(page)).length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
  const rain = (await bufferStats(page))[0]!;
  expect(rain).toMatchObject({ channels: 2, length: 24_000 * 30, rate: 24_000, bad: 0 });
  expect(rain.rms).toBeGreaterThan(0.05);
  expect(rain.rms).toBeLessThan(0.08);
  expect(rain.peak).toBeLessThanOrEqual(0.97);
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 0);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toContain('rain');

  // every one of the 15 sounds can be turned on and renders without a problem
  for (const name of AMBIENT_NAMES) await setSlider(dialog.getByRole('slider', { name, exact: true }), 12);
  await expect
    .poll(async () => (await bufferStats(page)).length, { timeout: 30_000 })
    .toBeGreaterThanOrEqual(15);
  for (const [i, b] of (await bufferStats(page)).entries()) {
    expect(b.bad, `buffer ${i}`).toBe(0);
    expect(b.rms, `buffer ${i}`).toBeGreaterThan(0.03);
    expect(b.length, `buffer ${i}`).toBe(24_000 * 30);
  }
  await expect(dialog.getByRole('button', { name: 'Tắt hết âm nền' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Tắt hết âm nền' }).click();
  for (const name of AMBIENT_NAMES)
    await expect(dialog.getByRole('slider', { name, exact: true })).toHaveValue('0');

  // the music still works for every mood, and presets work with the sounds
  for (const mood of MOODS) {
    await dialog.getByRole('radio', { name: mood }).click();
    await expect(dialog.getByTestId('track-label').locator('.name')).not.toHaveText('');
    await expect
      .poll(() => page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.src))
      .toContain(`/assets/music/${MOOD_FOLDER[mood]}/`);
  }
  await setSlider(dialog.getByRole('slider', { name: 'Gió', exact: true }), 30);
  await dialog.getByLabel('Tên preset').fill('Public');
  await dialog.getByRole('button', { name: 'Lưu mix này' }).click();
  await expect(dialog.getByRole('button', { name: 'Áp dụng preset Public' })).toBeVisible();

  // no row is wider than the panel
  const overflow = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[role="dialog"] *')].filter(
      (e) => e.getBoundingClientRect().right > d.right + 1,
    ).length;
  });
  expect(overflow).toBe(0);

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
  expect(warnings.filter((w) => /could not load ambience/.test(w))).toEqual([]);
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('bản public: Cài đặt không nhắc lofi.co, nói rõ âm nền là do app tự tạo; gói ngoại tuyến chỉ có nhạc và video (không tệp âm nền)', async ({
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
  await expect(dialog.getByText('do app tự tạo bằng code')).toBeVisible();
  expect((await dialog.innerText()).toLowerCase()).not.toContain('lofi.co');

  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dùng ngoại tuyến' }).click();
  const offline = page.getByRole('dialog');
  await expect(offline.locator('li[data-kind]')).toHaveCount(2);
  await expect(offline.locator('li[data-kind="music"]')).toBeVisible();
  await expect(offline.locator('li[data-kind="ambience"]')).toHaveCount(0); // the sounds are code, not files
  // the Work scene: day, night, rain day, rain night (rain can happen again)
  await expect(offline.locator('li[data-kind="video"]')).toContainText('/ 4');
});

test('bản public: lần đầu dùng, mix gợi ý của cảnh Work (mưa thành phố 20 %) tự bật và cảnh chuyển sang mưa', async ({
  page,
}) => {
  await start(page);
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true })).toHaveValue('20');
  await expect(dialog.getByRole('slider', { name: 'Lò sưởi', exact: true })).toHaveValue('0'); // the Work room has no fireplace
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/rain-night');
});

test('bản public: hộp gợi ý lần đầu nhắc âm nền và mưa như bản local', async ({ page }) => {
  await start(page, { coach: true });
  const card = page.getByRole('region', { name: 'Gợi ý sử dụng' });
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(card.getByTestId('coach-text')).toContainText('âm thanh nền');
});

test('bản public: mix đã lưu từ bản local giữ nguyên âm nền (cùng id), cảnh lofi.co đã lưu quay về Work', async ({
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
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/rain-day'); // rain from the saved city rain
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true })).toHaveValue('60');
  await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('30');
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});
