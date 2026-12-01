import { expect, test, type Locator } from '@playwright/test';
import { openMixer, readIdb, reloadApp, seedIdb, setSlider, shownVideo, start } from './helpers';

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

async function savePreset(dialog: Locator, name: string) {
  await dialog.getByLabel('Tên preset').fill(name);
  await dialog.getByRole('button', { name: 'Lưu mix này' }).click();
  await expect(dialog.getByLabel('Tên preset')).toHaveValue('');
}

test('Preset: lưu mix hiện tại, áp dụng lại, đánh dấu preset đang khớp, đổi tên, xóa có Hoàn tác, còn sau khi tải lại', async ({
  page,
}) => {
  const errors = await start(page, { mix: DRY });
  let dialog = await openMixer(page);
  await expect(dialog.getByText('Chưa có preset.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Lưu mix này' })).toBeDisabled(); // needs a name

  await setSlider(slider(dialog, 'Chim hót'), 40);
  await setSlider(slider(dialog, 'Âm lượng tổng'), 55);
  await dialog.getByRole('radio', { name: 'Jazz' }).click();
  await savePreset(dialog, '  Chiều   mưa ');
  const row = presetRow(dialog, 'Chiều mưa');
  await expect(row).toBeVisible(); // the name was cleaned
  await expect(row.getByRole('button', { name: 'Áp dụng preset Chiều mưa' })).toHaveAttribute(
    'aria-pressed',
    'true',
  ); // it matches the current mix

  // change the mix: the preset is no longer the active one; applying it brings everything back
  await setSlider(slider(dialog, 'Chim hót'), 0);
  await setSlider(slider(dialog, 'Gió'), 70);
  await setSlider(slider(dialog, 'Âm lượng tổng'), 90);
  await dialog.getByRole('radio', { name: 'Chill' }).click();
  await expect(row.getByRole('button', { name: /^Áp dụng preset/ })).toHaveAttribute('aria-pressed', 'false');
  await row.getByRole('button', { name: 'Áp dụng preset Chiều mưa' }).click();
  await expect(slider(dialog, 'Chim hót')).toHaveValue('40');
  await expect(slider(dialog, 'Gió')).toHaveValue('0');
  await expect(slider(dialog, 'Âm lượng tổng')).toHaveValue('55');
  await expect(dialog.getByRole('radio', { name: 'Jazz' })).toBeChecked();
  await expect(row.getByRole('button', { name: /^Áp dụng preset/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Đã áp dụng "Chiều mưa"' })).toBeVisible();

  // rename
  await row.getByRole('button', { name: 'Tùy chọn: Chiều mưa' }).click();
  await row.getByRole('button', { name: 'Đổi tên' }).click();
  await dialog.getByRole('textbox', { name: 'Đổi tên' }).fill('Mưa chiều');
  await dialog.getByRole('button', { name: 'Lưu tên' }).click();
  await expect(presetRow(dialog, 'Mưa chiều')).toBeVisible();
  await expect(presetRow(dialog, 'Chiều mưa')).toHaveCount(0);

  // stored in IndexedDB (schema v2) with sync-ready fields
  const stored = await readIdb<{
    name: string;
    deletedAt: number | null;
    updatedAt: number;
    mix: Record<string, unknown>;
  }>(page, 'presets');
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({
    name: 'Mưa chiều',
    deletedAt: null,
    mix: { timeOfDay: 'night', mood: 'jazz', master: 55, ambience: { birds: 40 } },
  });
  expect(stored[0]!.mix).not.toHaveProperty('trackId'); // a preset never pins a track

  // reload: still there and still applicable
  await reloadApp(page);
  dialog = await openMixer(page);
  await expect(presetRow(dialog, 'Mưa chiều')).toBeVisible();

  // delete → Undo; delete again → it expires and stays deleted (tombstone)
  const del = async () => {
    await presetRow(dialog, 'Mưa chiều').getByRole('button', { name: 'Tùy chọn: Mưa chiều' }).click();
    await presetRow(dialog, 'Mưa chiều').getByRole('button', { name: 'Xóa', exact: true }).click();
  };
  await del();
  const toast = page.getByRole('status').filter({ hasText: 'Đã xóa preset "Mưa chiều"' });
  await expect(toast).toBeVisible();
  await expect(presetRow(dialog, 'Mưa chiều')).toHaveCount(0);
  await toast.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(presetRow(dialog, 'Mưa chiều')).toBeVisible();
  await del();
  await expect(toast).toHaveCount(0, { timeout: 8000 });
  const all = await readIdb<{ deletedAt: number | null }>(page, 'presets');
  expect(all).toHaveLength(1);
  expect(all[0]!.deletedAt).not.toBeNull();
  expect(errors).toEqual([]);
});

test('Preset: áp dụng đổi cả ngày / đêm và cảnh mưa, mood; tên rỗng không lưu được', async ({ page }) => {
  await start(page, { mix: DRY });
  await seedIdb(page, {
    presets: [
      {
        id: 'p1',
        name: 'Ngày mưa',
        mix: {
          timeOfDay: 'day',
          mood: 'sleepy',
          master: 80,
          music: 40,
          shuffle: false,
          repeat: true,
          ambience: { 'city-rain': 45, fireplace: 20 },
        },
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
  });
  await reloadApp(page);
  const dialog = await openMixer(page);
  await expect.poll(() => shownVideo(page)).toMatch(/\/night\.\d+\.mp4$/);

  await presetRow(dialog, 'Ngày mưa')
    .getByRole('button', { name: /^Áp dụng preset/ })
    .click();
  await expect(dialog.getByRole('radio', { name: 'Buồn ngủ' })).toBeChecked();
  await expect(slider(dialog, 'Mưa thành phố')).toHaveValue('45');
  await expect(slider(dialog, 'Lò sưởi')).toHaveValue('20');
  await expect(slider(dialog, 'Nhạc')).toHaveValue('40');
  await expect(dialog.getByRole('button', { name: 'Phát ngẫu nhiên' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(dialog.getByRole('button', { name: 'Lặp lại bài đang phát' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => shownVideo(page), { timeout: 12_000 }).toMatch(/rain-day/); // day + rain
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lofi.settings')!).timeOfDay)).toBe('day');

  await dialog.getByLabel('Tên preset').fill('    ');
  await expect(dialog.getByRole('button', { name: 'Lưu mix này' })).toBeDisabled();
});

test('Lược đồ IndexedDB v1 → v3: dữ liệu cũ còn nguyên, kho preset và kho cảnh được thêm', async ({
  page,
}) => {
  // A browser that used Phase 3: a v1 database with a task and a session, created before the app ever opens it.
  // a bare SVG document makes Chrome ask for /favicon.ico (a 404 that is not the app's business)
  await page.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
  await page.goto('/favicon.svg');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lofi-focus', 1);
        open.onupgradeneeded = () => {
          const db = open.result;
          for (const [name, key] of [
            ['tasks', 'id'],
            ['tags', 'id'],
            ['items', 'id'],
            ['checks', 'key'],
            ['sessions', 'id'],
          ] as const)
            db.createObjectStore(name, { keyPath: key });
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['tasks', 'sessions'], 'readwrite');
          tx.objectStore('tasks').put({
            id: 'old',
            title: 'Việc từ bản cũ',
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
          tx.objectStore('sessions').put({
            id: 'os',
            taskId: 'old',
            startedAt: 1,
            endedAt: 2,
            durationSec: 1500,
            updatedAt: 2,
            deletedAt: null,
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
  );
  const errors = await start(page, { mix: DRY });
  const info = await page.evaluate(
    () =>
      new Promise<{ version: number; stores: string[] }>((resolve) => {
        const open = indexedDB.open('lofi-focus');
        open.onsuccess = () => {
          const db = open.result;
          const out = { version: db.version, stores: [...db.objectStoreNames].sort() };
          db.close();
          resolve(out);
        };
      }),
  );
  expect(info).toEqual({
    version: 3,
    stores: ['checks', 'items', 'presets', 'scenes', 'sessions', 'tags', 'tasks'],
  });
  expect((await readIdb<{ title: string }>(page, 'tasks')).map((t) => t.title)).toEqual(['Việc từ bản cũ']);
  expect(await readIdb(page, 'sessions')).toHaveLength(1);
  expect(await readIdb(page, 'presets')).toEqual([]);

  // and it works: save a preset, the old data is untouched
  const dialog = await openMixer(page);
  await savePreset(dialog, 'Sau nâng cấp');
  expect(await readIdb(page, 'presets')).toHaveLength(1);
  expect(await readIdb(page, 'tasks')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('Liên kết chia sẻ: sao chép, mở trong tab mới thì áp dụng sau cú chạm bắt đầu, địa chỉ được dọn, không chứa bài hát hay dữ liệu cá nhân', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await start(page, { mix: DRY });
  const dialog = await openMixer(page);
  await setSlider(slider(dialog, 'Gió'), 35);
  await setSlider(slider(dialog, 'Nhạc'), 25);
  await dialog.getByRole('radio', { name: 'Buồn ngủ' }).click();
  await dialog.getByRole('button', { name: 'Sao chép liên kết của mix hiện tại' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã sao chép liên kết' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#mix=[A-Za-z0-9_-]+$/);
  expect(link.length).toBeLessThan(500);

  // the payload: only the compact mix fields, no track, no names
  const code = link.split('#mix=')[1]!;
  const payload = JSON.parse(Buffer.from(code, 'base64url').toString());
  expect(Object.keys(payload).sort()).toEqual(['a', 'b', 'd', 'm', 'r', 's', 'u', 'v']);
  expect(payload).toMatchObject({ v: 1, m: 'sleepy', u: 25, b: { wind: 35 } });

  // open it somewhere else (a fresh profile): nothing is applied before the tap, everything after
  const other = await page.context().browser()!.newContext({ viewport: page.viewportSize()! });
  const p2 = await other.newPage();
  const errs: string[] = [];
  p2.on('pageerror', (e) => errs.push(e.message));
  p2.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p2.goto(link);
  await p2.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  await expect(p2.getByRole('navigation')).toBeVisible();
  await expect(p2.getByRole('status').filter({ hasText: 'Đã áp dụng mix từ liên kết' })).toBeVisible();
  expect(new URL(p2.url()).hash).toBe(''); // the hash is gone from the address bar
  const mixer = await openMixer(p2);
  await expect(mixer.getByRole('radio', { name: 'Buồn ngủ' })).toBeChecked();
  await expect(slider(mixer, 'Gió')).toHaveValue('35');
  await expect(slider(mixer, 'Nhạc')).toHaveValue('25');
  await expect(slider(mixer, 'Mưa thành phố')).toHaveValue('0'); // a link replaces the whole mix: the first-run suggestion is gone
  expect(errs).toEqual([]);
  await other.close();
});
