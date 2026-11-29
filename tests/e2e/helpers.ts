import { expect, type Locator, type Page } from '@playwright/test';

export interface StartOptions {
  /** Raw value to put in localStorage `lofi.mix` before the app boots (once; a reload keeps whatever the app wrote). */
  mix?: string;
  /** Raw value for `lofi.settings`. */
  settings?: string;
  /** Replace the Screen Wake Lock API with a recorder, or remove it (`'missing'`). */
  wakeLock?: 'stub' | 'missing';
  /** Raw value for `lofi.active` (a saved timer), e.g. a running phase that is about to end. */
  active?: string;
  /**
   * Replace the Notification API: 'granted' (already allowed), or 'ask-grant' / 'ask-deny' (permission is "default" and
   * the prompt is answered that way). Shown notifications end up in `window.__notes`; vibrations in `window.__vibes`.
   */
  notification?: 'granted' | 'ask-grant' | 'ask-deny';
  /** Show the first-run hints (by default they are marked as seen so they never cover the dock in other tests). */
  coach?: boolean;
}

/**
 * Headless Chrome has no audio device, so tests assert state and DOM, not sound. `window.Audio` is wrapped to
 * record the media elements the app creates (`__audios[0]` is the music element, `[1]` the preloader).
 */
export async function start(page: Page, opts: StartOptions = {}, hash = ''): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.addInitScript(
    ([mix, settings, wakeLock, active, notification, coach]) => {
      const w = window as unknown as {
        __audios: HTMLAudioElement[];
        __wake: string[];
        __notes: string[];
        __vibes: unknown[];
      };
      w.__notes = [];
      w.__vibes = [];
      // the end-of-phase chime builds three oscillators: counting them tells whether it played
      (window as unknown as { __osc: number }).__osc = 0;
      const nativeOsc = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function (this: AudioContext) {
        (window as unknown as { __osc: number }).__osc++;
        return nativeOsc.call(this);
      };
      navigator.vibrate = (pattern) => {
        w.__vibes.push(pattern);
        return true;
      };
      if (notification) {
        const grant = notification === 'granted' || notification === 'ask-grant';
        class FakeNotification {
          static permission: NotificationPermission = notification === 'granted' ? 'granted' : 'default';
          static async requestPermission() {
            FakeNotification.permission = grant ? 'granted' : 'denied';
            return FakeNotification.permission;
          }
          constructor(title: string, opts?: NotificationOptions) {
            w.__notes.push(`${title}|${opts?.body ?? ''}`);
          }
        }
        (window as unknown as { Notification: unknown }).Notification = FakeNotification;
      }
      w.__audios = [];
      const Native = window.Audio;
      window.Audio = function (...args: ConstructorParameters<typeof Audio>) {
        const el = new Native(...args);
        w.__audios.push(el);
        return el;
      } as unknown as typeof Audio;

      if (!localStorage.getItem('e2e-seeded')) {
        if (mix !== null) localStorage.setItem('lofi.mix', mix);
        if (settings !== null) localStorage.setItem('lofi.settings', settings);
        if (active !== null) localStorage.setItem('lofi.active', active);
        if (!coach) localStorage.setItem('lofi.coach', '1');
        localStorage.setItem('e2e-seeded', '1');
      }

      w.__wake = [];
      if (wakeLock === 'missing') {
        delete (Navigator.prototype as unknown as Record<string, unknown>).wakeLock;
      } else if (wakeLock === 'stub') {
        Object.defineProperty(navigator, 'wakeLock', {
          configurable: true,
          value: {
            request: async (type: string) => {
              w.__wake.push(`request:${type}`);
              const target = new EventTarget();
              return Object.assign(target, {
                release: async () => {
                  w.__wake.push('release');
                  target.dispatchEvent(new Event('release'));
                },
              });
            },
          },
        });
      }
    },
    [
      opts.mix ?? null,
      opts.settings ?? null,
      opts.wakeLock ?? null,
      opts.active ?? null,
      opts.notification ?? null,
      opts.coach ?? false,
    ] as const,
  );

  await page.goto('/' + hash);
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  return errors;
}

export const dockButton = (page: Page, name: string): Locator =>
  page.getByRole('navigation').getByRole('button', { name, exact: true });

export async function openMixer(page: Page): Promise<Locator> {
  await dockButton(page, 'Âm thanh').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('slider', { name: 'Mưa thành phố' })).toBeAttached();
  return dialog;
}

export async function closePanel(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Sets a range input the way a drag would end: set the value and fire `input`. */
export async function setSlider(slider: Locator, value: number): Promise<void> {
  await slider.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    input.value = String(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

/** `src` of the video layer that is currently faded in. */
export const shownVideo = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const v = [...document.querySelectorAll('video')].find((el) => el.classList.contains('on'));
    return v?.getAttribute('src') ?? '';
  });

export const playingVideoCount = (page: Page): Promise<number> =>
  page.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.src && !v.paused).length);

export const storedMix = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('lofi.mix');
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  });

/** Reloads and taps the start overlay again (the app never plays or starts anything on its own). */
export async function reloadApp(page: Page): Promise<void> {
  await page.reload();
  await page.getByRole('button', { name: /Chạm để bắt đầu/ }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
}

export async function openFocus(page: Page): Promise<Locator> {
  await dockButton(page, 'Tập trung').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByTestId('timer-display').or(dialog.getByPlaceholder(/Thêm việc|Add a task/)),
  ).toBeVisible();
  return dialog;
}

export async function openTodo(page: Page): Promise<Locator> {
  const dialog = await openFocus(page);
  await dialog.getByRole('radio', { name: 'Việc cần làm' }).click();
  await expect(dialog.getByPlaceholder(/Thêm việc|Add a task/)).toBeVisible();
  return dialog;
}

type StoreName = 'tasks' | 'tags' | 'items' | 'checks' | 'sessions' | 'presets';

/** Reads a whole IndexedDB object store of the app. */
export const readIdb = <T = Record<string, unknown>>(page: Page, store: StoreName): Promise<T[]> =>
  page.evaluate(
    (name) =>
      new Promise<T[]>((resolve, reject) => {
        const open = indexedDB.open('lofi-focus');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction(name, 'readonly').objectStore(name).getAll();
          req.onsuccess = () => {
            db.close();
            resolve(req.result as T[]);
          };
          req.onerror = () => reject(req.error);
        };
      }),
    store,
  );

/** Writes records into object stores (the app must have opened the database once). Reload afterwards. */
export const seedIdb = (page: Page, records: Partial<Record<StoreName, object[]>>): Promise<void> =>
  page.evaluate(
    (recs) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('lofi-focus');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const names = Object.keys(recs);
          const tx = db.transaction(names, 'readwrite');
          for (const n of names) for (const r of recs[n as StoreName] ?? []) tx.objectStore(n).put(r);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    records,
  );

/** A saved running timer in `lofi.active` format. */
export function runningTimer(opts: {
  phase?: 'focus' | 'short' | 'long';
  durationMs?: number;
  endsInMs: number;
  cycle?: number;
  taskId?: string | null;
}): string {
  const now = Date.now();
  const durationMs = opts.durationMs ?? 60_000;
  return JSON.stringify({
    v: 1,
    phase: opts.phase ?? 'focus',
    status: 'running',
    durationMs,
    remainingMs: durationMs,
    endAt: now + opts.endsInMs,
    startedAt: now + opts.endsInMs - durationMs,
    cycle: opts.cycle ?? 0,
    taskId: opts.taskId ?? null,
  });
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
