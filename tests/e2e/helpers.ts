import { expect, type Locator, type Page } from '@playwright/test';

export interface StartOptions {
  /** Raw value to put in localStorage `lofi.mix` before the app boots (once; a reload keeps whatever the app wrote). */
  mix?: string;
  /** Raw value for `lofi.settings`. */
  settings?: string;
  /** Replace the Screen Wake Lock API with a recorder, or remove it (`'missing'`). */
  wakeLock?: 'stub' | 'missing';
}

/**
 * Headless Chrome has no audio device, so tests assert state and DOM, not sound. `window.Audio` is wrapped to
 * record the media elements the app creates (`__audios[0]` is the music element, `[1]` the preloader).
 */
export async function start(page: Page, opts: StartOptions = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.addInitScript(
    ([mix, settings, wakeLock]) => {
      const w = window as unknown as { __audios: HTMLAudioElement[]; __wake: string[] };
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
    [opts.mix ?? null, opts.settings ?? null, opts.wakeLock ?? null] as const,
  );

  await page.goto('/');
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
