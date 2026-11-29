import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { dockButton, openMixer, reloadApp, seedIdb, setSlider, start } from './helpers';

// The service worker is covered by sw-media.spec.ts / offline.spec.ts; it only gets in the way here.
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

const slider = (dialog: Locator, name: string) => dialog.getByRole('slider', { name, exact: true });
const presetRow = (dialog: Locator, name: string) =>
  dialog.locator('li[data-preset]').filter({ hasText: name });
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function savePreset(dialog: Locator, name: string) {
  await dialog.getByLabel('Tên preset').fill(name);
  await dialog.getByRole('button', { name: 'Lưu mix này' }).click();
  await expect(dialog.getByLabel('Tên preset')).toHaveValue('');
}

test('Liên kết chia sẻ: nếu không sao chép tự động được thì hiện sẵn liên kết để chép tay', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
      configurable: true,
    });
  });
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  await dialog.getByRole('button', { name: 'Sao chép liên kết của mix hiện tại' }).click();
  const manual = dialog.getByLabel('Không sao chép tự động được. Hãy chép liên kết này:');
  await expect(manual).toBeVisible();
  await expect(manual).toHaveValue(/#mix=[A-Za-z0-9_-]+$/);
});

test('Liên kết chia sẻ: liên kết hỏng hoặc độc hại bị bỏ qua (không lỗi), giá trị được kẹp lại', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript((mix) => {
    try {
      if (!localStorage.getItem('e2e-seeded')) {
        localStorage.setItem('lofi.mix', mix);
        localStorage.setItem('e2e-seeded', '1');
      }
    } catch {
      /* about:blank has no storage */
    }
  }, DRY);
  const open = async (hash: string) => {
    await page.goto('about:blank'); // a hash-only change would not reload the app
    await page.goto('/' + hash);
    await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
    await expect(page.getByRole('navigation')).toBeVisible();
  };

  // garbage → a message, the saved mix is untouched
  await open('#mix=%%%not-a-mix');
  await expect(page.getByRole('status').filter({ hasText: 'Liên kết mix không hợp lệ' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  const dialog = await openMixer(page);
  await expect(dialog.getByRole('radio', { name: 'Chill' })).toBeChecked();
  await expect(slider(dialog, 'Âm lượng tổng')).toHaveValue('70');

  // an oversized code, valid base64 of the wrong thing, a version we do not know
  for (const hash of [
    '#mix=' + 'A'.repeat(5000),
    '#mix=' + b64url([1, 2, 3]),
    '#mix=' + b64url({ v: 9, m: 'jazz' }),
  ]) {
    await open(hash);
    await expect(page.getByRole('status').filter({ hasText: 'Liên kết mix không hợp lệ' })).toBeVisible();
  }

  // hostile but well-formed: unknown mood / ids dropped, numbers clamped, markup is just text
  const hostile = b64url({
    v: 1,
    d: 'x',
    m: '<script>alert(1)</script>',
    a: 99999,
    u: -7,
    s: 3,
    b: { wind: 1e9, ghost: 50, '<img>': 5 },
    extra: '<b>x</b>',
  });
  await open('#mix=' + hostile);
  await expect(page.getByRole('status').filter({ hasText: 'Đã áp dụng mix từ liên kết' })).toBeVisible();
  const mixer = await openMixer(page);
  await expect(slider(mixer, 'Âm lượng tổng')).toHaveValue('100');
  await expect(slider(mixer, 'Nhạc')).toHaveValue('0');
  await expect(slider(mixer, 'Gió')).toHaveValue('100');
  await expect(mixer.getByRole('radio', { name: 'Chill' })).toBeChecked(); // the bad mood fell back
  expect(await page.evaluate(() => document.body.innerHTML.includes('<script>alert'))).toBe(false);
  expect(errors).toEqual([]);
});

test('Preset nằm trong file sao lưu và được nhập lại (kể cả khôi phục preset đã xóa)', async ({ page }) => {
  await start(page, { mix: DRY });
  let dialog = await openMixer(page);
  await setSlider(slider(dialog, 'Sóng biển'), 60);
  await savePreset(dialog, 'Biển');
  await dialog.getByRole('button', { name: 'Đóng' }).click();

  await dockButton(page, 'Cài đặt').click();
  const settings = page.getByRole('dialog');
  await settings.getByRole('button', { name: 'Dữ liệu và sao lưu' }).click();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    settings.getByRole('button', { name: /^Xuất sao lưu \(JSON\)/ }).click(),
  ]);
  const backup = readFileSync((await dl.path())!);
  const file = JSON.parse(backup.toString('utf8'));
  expect(file.counts.presets).toBe(1);
  expect(file.presets[0]).toMatchObject({ name: 'Biển', deletedAt: null, mix: { ambience: { waves: 60 } } });

  // delete the preset on this device, then import the backup: the deletion is newer, so "restore deleted" is needed
  await settings.getByRole('button', { name: 'Đóng' }).click();
  dialog = await openMixer(page);
  await presetRow(dialog, 'Biển').getByRole('button', { name: 'Tùy chọn: Biển' }).click();
  await presetRow(dialog, 'Biển').getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(presetRow(dialog, 'Biển')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Đóng' }).click();

  await dockButton(page, 'Cài đặt').click();
  const s2 = page.getByRole('dialog');
  await s2.getByRole('button', { name: 'Dữ liệu và sao lưu' }).click();
  await s2
    .getByTestId('import-file')
    .setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
  const preview = s2.getByTestId('import-preview');
  await expect(preview).toContainText('Preset: thêm 0, cập nhật 0');
  await preview.getByRole('checkbox', { name: /Khôi phục cả những mục đã xóa/ }).check();
  await expect(preview).toContainText('Preset: thêm 0, cập nhật 1');
  await preview.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(s2.getByTestId('data-message')).toHaveText('Đã nhập xong.');
  await s2.getByRole('button', { name: 'Đóng' }).click();
  dialog = await openMixer(page);
  await expect(presetRow(dialog, 'Biển')).toBeVisible();
});

test('Preset: đổi sang tiếng Anh thì mọi nhãn đổi theo', async ({ page }) => {
  await start(page, { mix: DRY });
  await dockButton(page, 'Cài đặt').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'English' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await dockButton(page, 'Sounds').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Presets' })).toBeAttached();
  await dialog.getByLabel('Preset name').fill('Rainy');
  await dialog.getByRole('button', { name: 'Save this mix' }).click();
  await expect(dialog.getByRole('button', { name: 'Apply preset Rainy' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy a link to the current mix' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Options: Rainy' }).click();
  await expect(dialog.getByRole('button', { name: 'Rename' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeVisible();
});

test('Preset: vùng chạm đủ lớn và không tràn ngang', async ({ page }, info) => {
  await start(page, { mix: DRY });
  await seedIdb(page, {
    presets: Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      name: `Preset dài số ${i + 1} cho thử nghiệm`,
      mix: {
        timeOfDay: 'night',
        mood: 'chill',
        master: 70,
        music: 60,
        shuffle: true,
        repeat: false,
        ambience: {},
      },
      createdAt: i,
      updatedAt: i,
      deletedAt: null,
    })),
  });
  await reloadApp(page);
  const dialog = await openMixer(page);
  await page.waitForTimeout(600);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const min = coarse ? 48 : 44;
  const small = await dialog
    .locator('[data-testid="presets"] button, [data-testid="presets"] input')
    .evaluateAll(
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
  expect(small, `${info.project.name} small targets`).toEqual([]);
  const overflow = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll('[data-testid="presets"] *')].filter(
      (e) => e.getBoundingClientRect().right > d.right + 0.5,
    ).length;
  });
  expect(overflow).toBe(0);
});
