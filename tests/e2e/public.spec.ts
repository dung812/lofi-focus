import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { allAmbiences } from '../../src/content';
import { vi } from '../../src/lib/i18n/vi';
import { dockButton, openMixer, setSlider, shownVideo, start } from './helpers';

/**
 * The PUBLIC build (`vite build --mode public`: what gets deployed), served on its own port by playwright.config.ts and run
 * only by the `public` project. It has no lofi.co content: no lofi.co scene (the two scenes are the app's own: the new
 * Chill Vibes and Work), and the 16 ambient sounds are the ones the app makes by code (no files) plus the owner's rain. Everything else must work exactly as in the local build, and nothing may ask for a file that is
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
  /\/assets\/ambience\/(?!gentle-rain\.mp3|wind-chimes-juskiddink\.mp3)|\/ambience-icons\/|\/scenes\/chill-vibes\/|\/scene-thumbs\/chill-vibes/;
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

test('bản public: âm nền do app tự tạo hoạt động đủ 16 âm, mưa vẫn chuyển cảnh, không có cảnh lofi.co, không tải tệp nào của lofi.co', async ({
  page,
}) => {
  expect(AMBIENT_NAMES).toHaveLength(16);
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

  // the new Chill Vibes is the default; the picker has exactly the two scenes of the app, none local-only
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/night');
  await dockButton(page, 'Cảnh').click();
  const picker = page.getByRole('dialog', { name: 'Chọn cảnh' });
  await expect(picker.locator('li[data-scene]')).toHaveCount(3); // evaluateAll below does not wait
  const ids = await picker
    .locator('li[data-scene]')
    .evaluateAll((list) => list.map((e) => e.getAttribute('data-scene')));
  expect(ids).toEqual(['chill-porch', 'lofi-desk', 'desk-work']);
  await expect(picker.getByText('Chỉ bản local')).toHaveCount(0);
  await expect(picker.getByText('lofi.co')).toHaveCount(0);
  await picker.getByRole('button', { name: 'Đóng' }).click();

  // the mixer: master + music + all 16 sounds, in four groups, each with an icon
  const dialog = await openMixer(page);
  await expect(dialog.locator('input[type="range"]')).toHaveCount(18);
  for (const group of ['Thành phố', 'Ấm cúng', 'Thiên nhiên', 'Nước và thời tiết'])
    await expect(dialog.getByRole('heading', { name: group })).toBeAttached();
  await expect(dialog.locator('.row[data-ambience] .ico svg')).toHaveCount(16);
  await expect(dialog.getByRole('button', { name: 'Tắt hết âm nền' })).toBeDisabled(); // nothing is playing yet

  // turning up the city rain plays the owner's rain recording (a file) and the scene turns rainy
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 40);
  await expect
    .poll(() => shownVideo(page), { timeout: 10_000 })
    .toContain('/assets/scenes/chill-porch/rain-night');
  await expect.poll(() => requested, { timeout: 10_000 }).toContain('/assets/ambience/gentle-rain.mp3');
  expect(await bufferStats(page)).toHaveLength(0); // nothing was made by code for the rain
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 0);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toContain('rain');

  // every one of the 16 sounds can be turned on: 14 are made by code (the rain above and the wind chimes are files)
  for (const name of AMBIENT_NAMES) await setSlider(dialog.getByRole('slider', { name, exact: true }), 12);
  await expect
    .poll(async () => (await bufferStats(page)).length, { timeout: 30_000 })
    .toBeGreaterThanOrEqual(14);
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
  await expect(dialog.getByTestId('credits-packs').locator('li[data-pack]')).toHaveCount(5);
  await expect(dialog.locator('li[data-credit-ambience="wind-chimes"]')).toContainText('juskiddink');
  for (const id of ['core', 'own-sounds', 'cc-sounds', 'personal', 'cc-music'])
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
  await expect(offline.locator('li[data-kind]')).toHaveCount(3);
  await expect(offline.locator('li[data-kind="music"]')).toBeVisible();
  await expect(offline.locator('li[data-kind="ambience"]')).toContainText('/ 2'); // the rain and the wind chimes are files
  // the two scenes of the app, each with day, night, rain day, rain night (rain can happen again)
  await expect(offline.locator('li[data-kind="video"]')).toContainText('/ 12');
});

test('bản public: lần đầu dùng, mix gợi ý của Chill Vibes mới (mưa 20 %, chuông gió 15 %) tự bật và cảnh chuyển sang mưa', async ({
  page,
}) => {
  await start(page);
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true })).toHaveValue('20');
  await expect(dialog.getByRole('slider', { name: 'Chuông gió', exact: true })).toHaveValue('15');
  await expect(dialog.getByRole('slider', { name: 'Lò sưởi', exact: true })).toHaveValue('0');
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/rain-night');
});

test('bản public: hộp gợi ý lần đầu nhắc âm nền và mưa như bản local', async ({ page }) => {
  await start(page, { coach: true });
  const card = page.getByRole('region', { name: 'Gợi ý sử dụng' });
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(card.getByTestId('coach-text')).toContainText('âm thanh nền');
});

test('bản public: mix đã lưu từ bản local giữ nguyên âm nền (cùng id), cảnh lofi.co đã lưu quay về cảnh mặc định', async ({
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
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/rain-day'); // rain from the saved city rain
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố', exact: true })).toHaveValue('60');
  await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('30');
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('bản public: nhập cảnh lofi.co từ tệp trên máy vẫn dùng được, dù các tệp đó không có trên máy chủ', async ({
  page,
}) => {
  const sample = fileURLToPath(new URL('../../public/assets/scenes/chill-vibes', import.meta.url));
  const files = readdirSync(sample).map((n) => join(sample, n));
  const requested: string[] = [];
  page.on('request', (r) => requested.push(new URL(r.url()).pathname));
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
  });
  await dockButton(page, 'Cảnh').click();
  const dialog = page.getByRole('dialog', { name: 'Chọn cảnh' });
  await dialog.getByTestId('scene-import-input').setInputFiles(files);
  await expect(dialog.getByTestId('scene-import-found')).toContainText('Nhận ra 12 tệp');
  await dialog.getByLabel('Tên cảnh').fill('Chill Vibes (lofi.co)');
  await dialog.getByRole('button', { name: 'Nhập cảnh' }).click();
  await expect(dialog.locator('li[data-scene^="imported-"]')).toContainText('Nhập từ máy này');
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/^blob:/);
  expect(requested.filter((p) => LOCAL_ONLY_URL.test(p))).toEqual([]); // nothing was fetched from the server
  expect(errors.filter((e) => !/favicon/.test(e))).toEqual([]);
});
