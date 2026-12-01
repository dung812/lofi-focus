import { expect, test } from '@playwright/test';
import { allAmbiences, tracks, tracksOfMood, type TrackDef } from '../../src/content';
import { formatClock } from '../../src/core/clock';
import {
  closePanel,
  dockButton,
  openMixer,
  playingVideoCount,
  setSlider,
  shownVideo,
  start,
  storedMix,
} from './helpers';

const DRY = JSON.stringify({ v: 1, mood: 'chill', master: 70, music: 60, shuffle: true, ambience: {} });

// The service worker is covered by sw-media.spec.ts; blocking it here lets page.route() mock failing media files.
test.use({ serviceWorkers: 'block' });

/**
 * Track expectations come from the content manifest (src/content/tracks.ts), so adding or removing a track there does
 * not break these tests. Labels follow the Vietnamese UI: the source title, or "<mood> <n>" for numbered tracks.
 */
const MOOD_VI = { chill: 'Chill', jazz: 'Jazz', piano: 'Piano', sleepy: 'Buồn ngủ' } as const;
const labelOf = (tr: TrackDef): string => tr.title ?? `${MOOD_VI[tr.mood]} ${tr.index}`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const JAZZ_TITLE = new RegExp(
  `^(${tracksOfMood('jazz')
    .map((tr) => escapeRe(labelOf(tr)))
    .join('|')})$`,
);
const CHILL_TITLE = new RegExp(
  `^(${tracksOfMood('chill')
    .map((tr) => escapeRe(labelOf(tr)))
    .join('|')})$`,
);
const jazz = tracksOfMood('jazz');
const credited = tracks().filter((tr) => tr.license);

test('mixer: nhóm, thanh trượt và điều khiển nhạc đều có tên đọc được', async ({ page }) => {
  const errors = await start(page);
  const dialog = await openMixer(page);

  for (const mood of ['Chill', 'Jazz', 'Piano', 'Buồn ngủ'])
    await expect(dialog.getByRole('radio', { name: mood })).toBeVisible();
  for (const name of ['Phát ngẫu nhiên', 'Bài trước', 'Bài kế tiếp'])
    await expect(dialog.getByRole('button', { name })).toBeVisible();
  for (const group of ['Thành phố', 'Ấm cúng', 'Thiên nhiên', 'Nước và thời tiết'])
    await expect(dialog.getByRole('heading', { name: group })).toBeAttached();

  // master + music + 16 ambience sounds
  const sliders = dialog.locator('input[type="range"]');
  await expect(sliders).toHaveCount(18);
  for (const el of await sliders.all()) {
    await expect(el).toHaveAttribute('aria-label', /.+/);
    await expect(el).toHaveAttribute('aria-valuetext', /^\d+%$/);
  }
  expect(errors).toEqual([]);
});

test('lần đầu dùng mix gợi ý của cảnh mặc định (Chill Vibes mới): mưa 20 %, chuông gió 15 %, không lò sưởi, và cảnh chuyển sang mưa', async ({
  page,
}) => {
  await start(page);
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố' })).toHaveValue('20');
  await expect(dialog.getByRole('slider', { name: 'Chuông gió' })).toHaveValue('15'); // the porch has a wind bell
  await expect(dialog.getByRole('slider', { name: 'Lò sưởi' })).toHaveValue('0'); // and no fireplace
  await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('0');
  await expect(dialog.getByRole('slider', { name: 'Âm lượng tổng' })).toHaveValue('70');
  await expect(dialog.getByRole('slider', { name: 'Nhạc' })).toHaveValue('60');
  await expect.poll(() => shownVideo(page)).toMatch(/rain-night/);
});

test('thanh trượt: dùng được bằng bàn phím và chuột/cảm ứng', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const fan = dialog.getByRole('slider', { name: 'Quạt máy' });

  await fan.focus();
  await page.keyboard.press('ArrowRight');
  await expect(fan).toHaveValue('1');
  await page.keyboard.press('End');
  await expect(fan).toHaveValue('100');
  await page.keyboard.press('Home');
  await expect(fan).toHaveValue('0');
  await page.keyboard.press('PageUp');
  await expect(fan).toHaveValue('10');
  await expect(fan).toHaveAttribute('aria-valuetext', '10%');

  // pointer: a click in the middle of the track sets about half
  await fan.scrollIntoViewIfNeeded();
  const box = (await fan.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const mid = Number(await fan.inputValue());
  expect(mid).toBeGreaterThan(35);
  expect(mid).toBeLessThan(65);
  await expect(dialog.locator('[data-ambience="fan"]')).toHaveClass(/active/);
});

test('thanh trượt: vùng chạm cao đủ lớn', async ({ page }, info) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  for (const el of await dialog.locator('input[type="range"]').all()) {
    const box = (await el.boundingBox())!;
    expect(box.height, `${info.project.name} slider height`).toBeGreaterThanOrEqual(min - 0.5);
  }
});

test('kéo thanh trượt không làm bottom sheet / panel dịch chuyển, trang không tràn ngang', async ({
  page,
}) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const slider = dialog.getByRole('slider', { name: 'Gió', exact: true });
  await slider.scrollIntoViewIfNeeded();
  const before = (await dialog.boundingBox())!;
  const box = (await slider.boundingBox())!;

  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2 + 90, { steps: 8 }); // drag drifts downward
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2 - 60, { steps: 8 });
  await page.mouse.up();

  const after = (await dialog.boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  expect(Number(await slider.inputValue())).toBeGreaterThan(40);

  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    const wide = [...document.querySelectorAll('[role="dialog"] *')].filter(
      (e) => e.getBoundingClientRect().right > d.right + 1,
    ).length;
    return { page: root.scrollWidth - root.clientWidth, wide };
  });
  expect(overflow).toEqual({ page: expect.any(Number), wide: 0 });
  expect(overflow.page).toBeLessThanOrEqual(0);
});

test('mưa thành phố: ≥ 10 % bật cảnh mưa, < 5 % tắt, vùng 5–10 % giữ nguyên', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const rain = dialog.getByRole('slider', { name: 'Mưa thành phố' });

  await expect.poll(() => shownVideo(page)).toMatch(/\/night\.\d+\.mp4$/);

  await setSlider(rain, 8); // below the "on" threshold: nothing happens
  await page.waitForTimeout(900);
  expect(await shownVideo(page)).not.toMatch(/rain/);

  await setSlider(rain, 30);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain-night/);
  await page.waitForTimeout(1500); // let the crossfade finish
  expect(await playingVideoCount(page)).toBe(1);

  await setSlider(rain, 7); // inside the dead band: stays rainy
  await page.waitForTimeout(900);
  expect(await shownVideo(page)).toMatch(/rain-night/);

  await setSlider(rain, 3);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/\/night\.\d+\.mp4$/);
  expect(await shownVideo(page)).not.toMatch(/rain/);
});

test('mưa không nhấp nháy khi kéo qua ngưỡng nhanh', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const rain = dialog.getByRole('slider', { name: 'Mưa thành phố' });
  await expect.poll(() => shownVideo(page)).toMatch(/\/night\.\d+\.mp4$/);

  for (let i = 0; i < 10; i++) {
    await setSlider(rain, 40);
    await page.waitForTimeout(60);
    await setSlider(rain, 0);
    await page.waitForTimeout(60);
  }
  // it ends dry; a picture change takes the veil (0.7 s) plus the crossfade, so wait for it instead of a fixed delay
  await expect.poll(() => shownVideo(page), { timeout: 5_000 }).not.toMatch(/rain/);
});

test('đổi ngày / đêm khi đang mưa giữ biến thể mưa, vẫn chỉ một video giải mã', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố' }), 25);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain-night/);
  await closePanel(page);

  await dockButton(page, 'Đổi ngày / đêm').click();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain-day/);
  await page.waitForTimeout(1600);
  expect(await playingVideoCount(page)).toBe(1);

  await dockButton(page, 'Đổi ngày / đêm').click();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain-night/);
  await page.waitForTimeout(1600);
  expect(await playingVideoCount(page)).toBe(1);
});

test('Mặc định đặt lại mix gợi ý; Tắt hết âm nền đưa mọi thanh về 0 và tắt mưa', async ({ page }) => {
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  await setSlider(dialog.getByRole('slider', { name: 'Chim hót' }), 60);
  await setSlider(dialog.getByRole('slider', { name: 'Mưa thành phố' }), 50);
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain/);

  await dialog.getByRole('button', { name: 'Tắt hết âm nền' }).click();
  for (const name of ['Chim hót', 'Mưa thành phố', 'Lò sưởi'])
    await expect(dialog.getByRole('slider', { name })).toHaveValue('0');
  await expect(dialog.getByRole('button', { name: 'Tắt hết âm nền' })).toBeDisabled();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).not.toMatch(/rain/);

  await dialog.getByRole('button', { name: 'Mặc định' }).click();
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố' })).toHaveValue('20');
  await expect(dialog.getByRole('slider', { name: 'Chuông gió' })).toHaveValue('15');
  await expect(dialog.getByRole('slider', { name: 'Lò sưởi' })).toHaveValue('0');
  await expect(dialog.getByRole('slider', { name: 'Chim hót' })).toHaveValue('0');
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toMatch(/rain/);
});

test('mix được lưu và khôi phục sau khi tải lại trang', async ({ page }) => {
  await start(page, { mix: DRY });
  let dialog = await openMixer(page);
  await setSlider(dialog.getByRole('slider', { name: 'Sóng biển' }), 42);
  await setSlider(dialog.getByRole('slider', { name: 'Âm lượng tổng' }), 33);
  await setSlider(dialog.getByRole('slider', { name: 'Nhạc' }), 81);
  await dialog.getByRole('radio', { name: 'Jazz' }).click();
  await dialog.getByRole('button', { name: 'Phát ngẫu nhiên' }).click(); // shuffle off
  await page.waitForTimeout(500); // debounce

  const stored = await storedMix(page);
  expect(stored).toMatchObject({
    v: 1,
    mood: 'jazz',
    master: 33,
    music: 81,
    shuffle: false,
    ambience: { waves: 42 },
  });

  await page.reload();
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  dialog = await openMixer(page);
  await expect(dialog.getByRole('slider', { name: 'Sóng biển' })).toHaveValue('42');
  await expect(dialog.getByRole('slider', { name: 'Âm lượng tổng' })).toHaveValue('33');
  await expect(dialog.getByRole('slider', { name: 'Nhạc' })).toHaveValue('81');
  await expect(dialog.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Phát ngẫu nhiên' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(dialog.getByTestId('track-label').locator('.name')).toHaveText(JAZZ_TITLE);
});

for (const [name, raw] of [
  ['JSON hỏng', '{"v":1,'],
  ['không phải object', '"xin chào"'],
  ['phiên bản tương lai', JSON.stringify({ v: 99, mood: 'jazz', ambience: { wind: 80 } })],
] as const) {
  test(`lofi.mix ${name}: quay về mặc định, không lỗi console`, async ({ page }) => {
    const errors = await start(page, { mix: raw });
    const dialog = await openMixer(page);
    await expect(dialog.getByRole('slider', { name: 'Mưa thành phố' })).toHaveValue('20');
    await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('0');
    await expect(dialog.getByRole('radio', { name: 'Chill' })).toBeChecked();
    expect(errors).toEqual([]);
  });
}

test('id lạ và số ngoài khoảng trong lofi.mix bị loại / kẹp lại', async ({ page }) => {
  await start(page, {
    mix: JSON.stringify({
      v: 1,
      mood: 'chill',
      master: 999,
      music: -5,
      shuffle: true,
      ambience: { 'khong-co': 70, wind: 500, birds: 'to' },
    }),
  });
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('slider', { name: 'Âm lượng tổng' })).toHaveValue('100');
  await expect(dialog.getByRole('slider', { name: 'Nhạc' })).toHaveValue('0');
  await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('100');
  await expect(dialog.getByRole('slider', { name: 'Chim hót' })).toHaveValue('0');
});

test('nhạc: chọn mood, phát / dừng, bài kế tiếp không lặp lại bài đang phát', async ({ page }) => {
  const errors = await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const label = dialog.getByTestId('track-label').locator('.name');
  await expect(label).toHaveText(CHILL_TITLE);
  await expect(dialog.getByRole('button', { name: 'Tạm dừng' })).toBeVisible(); // started playing on the tap

  // the media element really got a chill track and was asked to play
  await expect
    .poll(() => page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.src))
    .toMatch(/\/assets\/music\/chill\/[^/]+\.mp3$/);

  await dialog.getByRole('button', { name: 'Tạm dừng' }).click();
  await expect(dialog.getByRole('button', { name: 'Phát', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Phát', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Tạm dừng' })).toBeVisible();

  for (let i = 0; i < 6; i++) {
    const prev = await label.innerText();
    await dialog.getByRole('button', { name: 'Bài kế tiếp' }).click();
    await expect(label).not.toHaveText(prev);
  }

  await dialog.getByRole('radio', { name: 'Jazz' }).click();
  await expect(label).toHaveText(JAZZ_TITLE);
  await expect
    .poll(() => page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.src), {
      timeout: 5000,
    })
    .toMatch(new RegExp(`(${jazz.map((tr) => escapeRe(tr.src)).join('|')})$`));

  await dialog.getByRole('radio', { name: 'Buồn ngủ' }).click();
  await expect(label).toHaveText(
    new RegExp(
      `^(${tracksOfMood('sleepy')
        .map((tr) => escapeRe(labelOf(tr)))
        .join('|')})$`,
    ),
  );
  expect(errors).toEqual([]);
});

test('danh sách bài: sổ ra, chọn trực tiếp, bài mới giữ nguyên tên gốc', async ({ page }) => {
  const errors = await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  const trigger = dialog.getByRole('button', { name: /^Chọn bài hát/ });
  const list = dialog.getByRole('list', { name: 'Chọn bài hát' });

  // Chill: only the three numbered lofi.co tracks
  await expect(list).toHaveCount(0);
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByRole('button')).toHaveText(
    tracksOfMood('chill').map((tr) => new RegExp(escapeRe(labelOf(tr)))),
  );
  await expect(list.locator('[aria-current="true"]')).toHaveCount(1);
  await page.keyboard.press('Escape'); // closes the list, not the panel
  await expect(list).toHaveCount(0);
  await expect(dialog).toBeVisible();

  // Jazz: every manifest track, in order, with its title, author · licence (if any) and duration
  await dialog.getByRole('radio', { name: 'Jazz' }).click();
  await trigger.click();
  const items = list.getByRole('button');
  await expect(items).toHaveCount(jazz.length);
  for (const [i, tr] of jazz.entries()) {
    await expect(items.nth(i)).toContainText(labelOf(tr));
    // manifest length, or (when the manifest has none) the length the browser reads from the file itself
    const seconds =
      tr.durationSec ??
      (await page.evaluate(
        (src) =>
          new Promise<number>((resolve) => {
            const a = document.createElement('audio');
            a.preload = 'metadata';
            a.onloadedmetadata = () => resolve(a.duration);
            a.onerror = () => resolve(Number.NaN);
            a.src = src;
          }),
        tr.src,
      ));
    if (Number.isFinite(seconds)) await expect(items.nth(i)).toContainText(formatClock(seconds));
    if (tr.artist)
      await expect(items.nth(i)).toContainText(tr.license ? `${tr.artist} · ${tr.license.name}` : tr.artist);
  }

  // pick the last one: it plays, the label is the source title, the list closes
  const picked = jazz[jazz.length - 1]!;
  await items.nth(jazz.length - 1).click();
  await expect(list).toHaveCount(0);
  await expect(dialog.getByTestId('track-label').locator('.name')).toHaveText(labelOf(picked));
  await expect
    .poll(() => page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.src))
    .toMatch(new RegExp(`${escapeRe(picked.src)}$`));
  await expect
    .poll(() =>
      page.evaluate(
        () => navigator.mediaSession.metadata?.title + ' | ' + navigator.mediaSession.metadata?.artist,
      ),
    )
    .toBe(`${labelOf(picked)} | ${picked.artist ?? 'Lofi Focus'}`);

  // an outside tap closes the list; the list marks the current track
  await trigger.click();
  await expect(list.locator('[aria-current="true"]')).toContainText(labelOf(picked));
  await dialog.getByRole('heading', { name: 'Nước và thời tiết' }).click();
  await expect(list).toHaveCount(0);

  // the choice is remembered
  await page.waitForTimeout(500);
  expect(await storedMix(page)).toMatchObject({ mood: 'jazz', trackId: picked.id });
  expect(errors).toEqual([]);
});

test('danh sách bài: hàng đủ lớn để chạm và không tràn panel', async ({ page }) => {
  await start(page, { mix: JSON.stringify({ v: 1, mood: 'jazz', master: 70, music: 60, ambience: {} }) });
  const dialog = await openMixer(page);
  await dialog.getByRole('button', { name: /^Chọn bài hát/ }).click();
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const d = (await dialog.boundingBox())!;
  for (const el of await dialog.getByRole('list', { name: 'Chọn bài hát' }).getByRole('button').all()) {
    const b = (await el.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual((coarse ? 48 : 44) - 0.5);
    expect(b.x).toBeGreaterThanOrEqual(d.x);
    expect(b.x + b.width).toBeLessThanOrEqual(d.x + d.width + 1);
  }
});

test('Cài đặt: trang "Nhạc và giấy phép" liệt kê tác giả, giấy phép và liên kết nguồn', async ({ page }) => {
  await start(page, { mix: DRY });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Nhạc và giấy phép' }).click();
  for (const tr of credited) {
    await expect(dialog.getByRole('link', { name: labelOf(tr), exact: true })).toHaveAttribute(
      'href',
      tr.sourceUrl ?? '',
    );
    await expect(
      dialog.getByRole('link', { name: `Giấy phép: ${tr.license!.name}` }).first(),
    ).toHaveAttribute('href', tr.license!.url);
  }
  // the credited recordings of ambient sounds (the wind chimes) are listed with the tracks
  const sounds = allAmbiences.filter((a) => a.credit);
  for (const a of sounds)
    await expect(dialog.getByRole('link', { name: a.credit!.title, exact: true })).toHaveAttribute(
      'href',
      a.credit!.sourceUrl,
    );
  // the credits list only: the asset packs are listed below it in their own list
  await expect(dialog.locator('ul:not([data-testid="credits-packs"]) > li')).toHaveCount(
    credited.length + sounds.length,
  );
});

test('Media Session có tên bài, nghệ sĩ và trạng thái phát', async ({ page }) => {
  await start(page, { mix: DRY });
  await expect
    .poll(() =>
      page.evaluate(() => ({
        title: navigator.mediaSession.metadata?.title,
        artist: navigator.mediaSession.metadata?.artist,
        state: navigator.mediaSession.playbackState,
        art: navigator.mediaSession.metadata?.artwork.length,
      })),
    )
    .toMatchObject({ title: expect.stringMatching(CHILL_TITLE), state: 'playing', art: 2 });
  // the artist is the track's own (credited tracks) or the app name
  const meta = await page.evaluate(() => ({
    title: navigator.mediaSession.metadata?.title,
    artist: navigator.mediaSession.metadata?.artist,
  }));
  const track = tracksOfMood('chill').find((tr) => labelOf(tr) === meta.title)!;
  expect(meta.artist).toBe(track.artist ?? 'Lofi Focus');
  const dialog = await openMixer(page);
  await dialog.getByRole('button', { name: 'Tạm dừng' }).click();
  await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe('paused');
});

test('đổi ngôn ngữ: nhãn của mixer đổi sang tiếng Anh', async ({ page }) => {
  await start(page, { mix: DRY });
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await dockButton(page, 'Sounds').click();
  const dialog = page.getByRole('dialog', { name: 'Sounds' });
  await expect(dialog.getByRole('slider', { name: 'City rain' })).toBeAttached();
  await expect(dialog.getByRole('radio', { name: 'Sleepy' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Next track' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Water & weather' })).toBeAttached();
  await expect(dialog.getByRole('slider', { name: 'City rain' })).toHaveAttribute('aria-valuetext', '0%');
  await expect(dialog.getByTestId('track-label').locator('.name')).toHaveText(CHILL_TITLE);
});

test('âm nền chỉ tải khi dùng; file lỗi hoặc không giải mã được đưa thanh về 0 mà không sập', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const requested: string[] = [];
  page.on('request', (r) => {
    const m = /\/assets\/ambience\/([\w-]+)\.mp3$/.exec(new URL(r.url()).pathname);
    if (m) requested.push(m[1]!);
  });
  await page.route('**/assets/ambience/wind.mp3', (route) => route.fulfill({ status: 404, body: 'nope' }));
  await page.route('**/assets/ambience/river.mp3', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from('this is not audio at all') }),
  );

  await start(page, { mix: JSON.stringify({ v: 1, mood: 'chill', ambience: { fireplace: 30 } }) });
  const dialog = await openMixer(page);
  await expect.poll(() => requested).toContain('fireplace');
  expect(requested).not.toContain('birds'); // untouched sounds are never fetched

  await setSlider(dialog.getByRole('slider', { name: 'Chim hót' }), 40);
  await expect.poll(() => requested).toContain('birds');

  await setSlider(dialog.getByRole('slider', { name: 'Gió', exact: true }), 50);
  await expect(dialog.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue('0'); // 404 → back to 0
  await setSlider(dialog.getByRole('slider', { name: 'Suối' }), 50);
  await expect(dialog.getByRole('slider', { name: 'Suối' })).toHaveValue('0'); // undecodable → back to 0

  // the app is still usable
  await setSlider(dialog.getByRole('slider', { name: 'Chim hót' }), 55);
  await expect(dialog.getByRole('slider', { name: 'Chim hót' })).toHaveValue('55');
  expect(pageErrors).toEqual([]);
});

test('Cài đặt: công tắc "Giữ màn hình sáng" xin và nhả Wake Lock', async ({ page }) => {
  await start(page, { wakeLock: 'stub' });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  const toggle = dialog.getByRole('switch', { name: /Giữ màn hình sáng/ });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked(); // off by default
  expect(await page.evaluate(() => (window as never as { __wake: string[] }).__wake)).toEqual([]);

  await dialog.locator('label', { hasText: 'Giữ màn hình sáng' }).click(); // the visible row, like a user
  await expect(toggle).toBeChecked();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __wake: string[] }).__wake))
    .toEqual(['request:screen']);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).keepAwake))
    .toBe(true);

  await dialog.locator('label', { hasText: 'Giữ màn hình sáng' }).click();
  await expect(toggle).not.toBeChecked();
  await expect
    .poll(() => page.evaluate(() => (window as never as { __wake: string[] }).__wake))
    .toEqual(['request:screen', 'release']);
});

test('Cài đặt: không hỗ trợ Wake Lock thì công tắc bị khóa kèm gợi ý', async ({ page }) => {
  await start(page, { wakeLock: 'missing' });
  await dockButton(page, 'Cài đặt').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('switch', { name: /Giữ màn hình sáng/ })).toBeDisabled();
  await expect(dialog.getByText('Trình duyệt này không hỗ trợ giữ màn hình sáng')).toBeVisible();
});

test('cài đặt cũ (v1, chưa có keepAwake) vẫn đọc được', async ({ page }) => {
  await start(page, {
    settings: JSON.stringify({ v: 1, timeOfDay: 'day', batterySaver: true }),
    wakeLock: 'stub',
  });
  await expect(page.locator('html')).toHaveAttribute('data-battery-saver', 'true');
  await dockButton(page, 'Cài đặt').click();
  await expect(page.getByRole('dialog').getByRole('switch', { name: /Giữ màn hình sáng/ })).not.toBeChecked();
});

test('lặp một bài: bật lặp thì phần tử nhạc tự lặp (loop), lưu và khôi phục sau khi tải lại, Tiếp theo vẫn đổi bài', async ({
  page,
}) => {
  const errors = await start(page, { mix: DRY });
  let dialog = await openMixer(page);
  const repeat = dialog.getByRole('button', { name: 'Lặp lại bài đang phát' });
  const loop = () =>
    page.evaluate(() => (window as never as { __audios: HTMLAudioElement[] }).__audios[0]!.loop);

  await expect(repeat).toHaveAttribute('aria-pressed', 'false');
  expect(await loop()).toBe(false);

  await repeat.click();
  await expect(repeat).toHaveAttribute('aria-pressed', 'true');
  expect(await loop()).toBe(true);

  // "Next" still moves on to another track while repeat is on
  const label = dialog.getByTestId('track-label').locator('.name');
  const before = await label.innerText();
  await dialog.getByRole('button', { name: 'Bài kế tiếp' }).click();
  await expect(label).not.toHaveText(before);
  expect(await loop()).toBe(true);

  await page.waitForTimeout(500);
  expect(await storedMix(page)).toMatchObject({ repeat: true });

  await page.reload();
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  dialog = await openMixer(page);
  await expect(dialog.getByRole('button', { name: 'Lặp lại bài đang phát' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await loop()).toBe(true);

  // no horizontal overflow with the extra button
  const overflow = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[role="dialog"] .moodrow > *')].filter(
      (e) => e.getBoundingClientRect().right > d.right + 0.5,
    ).length;
  });
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});
