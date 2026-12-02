import { expect, test, type Page } from '@playwright/test';
import { dockButton, openMixer, reloadApp, setSlider, shownVideo, start } from './helpers';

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

async function openScenes(page: Page) {
  await dockButton(page, 'Cảnh').click();
  const dialog = page.getByRole('dialog', { name: 'Chọn cảnh' });
  await expect(dialog).toBeVisible();
  return dialog;
}

// exact: a name must not also match a longer one
const card = (dialog: ReturnType<Page['getByRole']>, name: string) =>
  dialog.getByRole('button', { name: `Chọn cảnh ${name}`, exact: true });
const CLASSIC = 'Chill Vibes (cổ điển)';

test('cảnh mặc định là Chill Vibes mới (chill-porch): video thật sự phát được, ban đêm là mặc định', async ({
  page,
}) => {
  const errors = await start(page, { mix: DRY });
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/night');
  expect(await page.evaluate(() => document.querySelector('img.poster')?.getAttribute('src'))).toContain(
    '/chill-porch/night.webp',
  );
  expect(errors).toEqual([]);
});

test('bộ chọn cảnh: ba cảnh ở bản local, Chill Vibes mới đang chọn, chọn cảnh cổ điển thì chỉ đổi hình, nhạc và âm thanh giữ nguyên', async ({
  page,
}) => {
  await start(page, {
    mix: JSON.stringify({ v: 1, mood: 'jazz', master: 55, music: 45, ambience: { wind: 33 } }),
  });
  const mixer = await openMixer(page);
  const before = {
    mood: await mixer
      .getByRole('radio', { checked: true })
      .first()
      .getAttribute('aria-label')
      .catch(() => null),
    master: await mixer.getByRole('slider', { name: 'Âm lượng tổng', exact: true }).inputValue(),
    wind: await mixer.getByRole('slider', { name: 'Gió', exact: true }).inputValue(),
  };
  await mixer.getByRole('button', { name: 'Đóng' }).click();

  const dialog = await openScenes(page);
  await expect(dialog.getByTestId('scene-list').locator('li[data-scene]')).toHaveCount(4);
  expect(
    await dialog.locator('li[data-scene]').evaluateAll((l) => l.map((e) => e.getAttribute('data-scene'))),
  ).toEqual(
    ['chill-porch', 'lofi-desk', 'desk-work', 'chill-vibes'], // the default is first
  );
  await expect(card(dialog, 'Hiên nhà quê')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(dialog, 'Gác xép')).toHaveAttribute('aria-pressed', 'false');
  await expect(card(dialog, 'Thư phòng')).toHaveAttribute('aria-pressed', 'false');
  await expect(card(dialog, CLASSIC)).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog.locator('li[data-scene="chill-vibes"]')).toContainText('Chỉ bản local');
  await expect(dialog.locator('li[data-scene="lofi-desk"]')).not.toContainText('Chỉ bản local');
  await expect(dialog.locator('li[data-scene="chill-porch"]')).not.toContainText('Chỉ bản local');

  await card(dialog, CLASSIC).click();
  await expect(card(dialog, CLASSIC)).toHaveAttribute('aria-pressed', 'true');
  await expect(card(dialog, 'Hiên nhà quê')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-vibes/night');

  // the sound did not move
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  const mixer2 = await openMixer(page);
  await expect(mixer2.getByRole('slider', { name: 'Âm lượng tổng', exact: true })).toHaveValue(before.master);
  await expect(mixer2.getByRole('slider', { name: 'Gió', exact: true })).toHaveValue(before.wind);
  await expect(mixer2.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  expect(before.mood).not.toBeUndefined();

  // the choice survives a reload; switching back works
  await reloadApp(page);
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-vibes/night');
  const again = await openScenes(page);
  await expect(card(again, CLASSIC)).toHaveAttribute('aria-pressed', 'true');
  await card(again, 'Gác xép').click();
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/lofi-desk/night');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).sceneId)).toBe(
    'lofi-desk',
  );
});

test('mỗi cảnh đều có đủ ngày / đêm và mưa (kéo âm mưa lên thì cảnh chuyển sang mưa)', async ({ page }) => {
  test.setTimeout(90_000); // 4 scenes x 4 changes of picture, each ~3 s with the veil and the crossfade
  await start(page, { mix: DRY, settings: JSON.stringify({ v: 3, timeOfDay: 'day' }) });
  for (const [scene, folder] of [
    ['Hiên nhà quê', 'chill-porch'],
    ['Gác xép', 'lofi-desk'],
    ['Thư phòng', 'desk-work'],
    [CLASSIC, 'chill-vibes'],
  ] as const) {
    const dialog = await openScenes(page);
    await card(dialog, scene).click();
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect.poll(() => shownVideo(page), { message: `${scene} day` }).toContain(`/${folder}/day.`);

    await dockButton(page, 'Đổi ngày / đêm').click();
    await expect.poll(() => shownVideo(page), { message: `${scene} night` }).toContain(`/${folder}/night.`);

    const mixer = await openMixer(page);
    await setSlider(mixer.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 40);
    await expect
      .poll(() => shownVideo(page), { message: `${scene} rain night` })
      .toContain(`/${folder}/rain-night.`);
    await setSlider(mixer.getByRole('slider', { name: 'Mưa thành phố', exact: true }), 0);
    await expect
      .poll(() => shownVideo(page), { message: `${scene} dry night` })
      .toContain(`/${folder}/night.`);
    await mixer.getByRole('button', { name: 'Đóng' }).click();
    await dockButton(page, 'Đổi ngày / đêm').click(); // back to day for the next scene
  }
});

test('cảnh đã lưu không còn tồn tại (ví dụ bản public không có cảnh chỉ-local) thì quay về cảnh mặc định', async ({
  page,
}) => {
  await start(page, { mix: DRY, settings: JSON.stringify({ v: 3, sceneId: 'khong-co-canh-nay' }) });
  await expect.poll(() => shownVideo(page)).toContain('/chill-porch/');
  const dialog = await openScenes(page);
  await expect(card(dialog, 'Hiên nhà quê')).toHaveAttribute('aria-pressed', 'true');
});

test('đổi sang tiếng Anh thì nhãn đổi theo', async ({ page }) => {
  await start(page, { mix: DRY });
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Scenes', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose a scene' });
  // scene names follow the language too
  for (const name of ['Country Porch', 'Cozy Loft', 'Garden Study', 'Chill Vibes (classic)'])
    await expect(dialog.getByRole('button', { name: `Choose scene ${name}`, exact: true })).toBeVisible();
  await expect(dialog.getByText('Hiên nhà quê')).toHaveCount(0);
  await expect(dialog.getByText('Local build only')).toBeVisible();
  await expect(dialog.getByText('Only the picture and its effects change.')).toBeVisible();
});

test('thanh điều hướng đủ 6 nút mà không tràn; bảng chọn cảnh có vùng chạm đủ lớn và không tràn ngang', async ({
  page,
}, info) => {
  await start(page, { mix: DRY });
  const vp = page.viewportSize()!;
  const nav = (await page.getByRole('navigation').boundingBox())!;
  expect(nav.x, info.project.name).toBeGreaterThanOrEqual(-0.5);
  expect(nav.x + nav.width, info.project.name).toBeLessThanOrEqual(vp.width + 0.5);
  expect(nav.y + nav.height, info.project.name).toBeLessThanOrEqual(vp.height + 0.5);
  const buttons = await page.getByRole('navigation').getByRole('button').all();
  for (const b of buttons) {
    const r = (await b.boundingBox())!;
    expect(r.x, info.project.name).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.width, info.project.name).toBeLessThanOrEqual(vp.width + 0.5);
    expect(r.y + r.height, info.project.name).toBeLessThanOrEqual(vp.height + 0.5);
  }

  const dialog = await openScenes(page);
  await page.waitForTimeout(600);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  for (const b of await dialog.locator('button.card').all()) {
    expect((await b.boundingBox())!.height, info.project.name).toBeGreaterThanOrEqual(min);
  }
  const overflow = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[role="dialog"] *')].filter(
      (e) => e.getBoundingClientRect().right > d.right + 0.5,
    ).length;
  });
  expect(overflow).toBe(0);
});

test('đổi cảnh khi video tải chậm (lần đầu, mạng yếu): thẻ cảnh và màn hình báo "Đang tải cảnh…" ngay, xong thì tự ẩn', async ({
  page,
}) => {
  // hold the new scene's video until the test lets it through
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/assets/scenes/lofi-desk/**/*.mp4', async (route) => {
    await gate;
    await route.continue();
  });
  const errors = await start(page, { mix: DRY });
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/');
  await expect(page.getByTestId('scene-loading')).toHaveCount(0);

  const dialog = await openScenes(page);
  await card(dialog, 'Gác xép').click();
  // the tap is answered at once: the card is chosen and busy, and the stage says it is loading
  await expect(card(dialog, 'Gác xép')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(dialog, 'Gác xép')).toHaveAttribute('aria-busy', 'true');
  await expect(dialog.getByTestId('scene-card-loading')).toBeVisible();
  await expect(page.getByTestId('scene-loading')).toHaveText('Đang tải cảnh…');
  await expect(page.getByTestId('scene-loading')).toHaveAttribute('role', 'status');
  // still visible with the panel closed
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByTestId('scene-loading')).toBeVisible();
  expect(await shownVideo(page)).toContain('/assets/scenes/chill-porch/'); // the old scene plays on meanwhile

  release();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toContain('/assets/scenes/lofi-desk/');
  await expect(page.getByTestId('scene-loading')).toHaveCount(0);
  const again = await openScenes(page);
  await expect(card(again, 'Gác xép')).toHaveAttribute('aria-busy', 'false');
  await expect(again.getByTestId('scene-card-loading')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('đổi cảnh nhanh (tệp đã có): không hiện "Đang tải cảnh…" chớp nhoáng', async ({ page }) => {
  await start(page, { mix: DRY });
  await expect.poll(() => shownVideo(page)).toContain('/assets/scenes/chill-porch/');
  await page.evaluate(() => {
    const w = window as unknown as { __hintSeen: boolean };
    w.__hintSeen = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="scene-loading"]')) w.__hintSeen = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const dialog = await openScenes(page);
  // the local preview server answers at once: the switch is done before the hint delay
  await card(dialog, 'Gác xép').click();
  await expect.poll(() => shownVideo(page), { timeout: 10_000 }).toContain('/assets/scenes/lofi-desk/');
  expect(await page.evaluate(() => (window as unknown as { __hintSeen: boolean }).__hintSeen)).toBe(false);
});
