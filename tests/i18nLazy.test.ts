import { afterEach, beforeEach, describe, expect, it, vi as vitest } from 'vitest';
import { vi } from '../src/lib/i18n/vi';
import { en } from '../src/lib/i18n/en';

/** A fresh i18n module over a fake localStorage (the module reads the saved language when it loads). */
async function fresh(saved?: string) {
  const store = new Map<string, string>(saved ? [['lofi.lang', saved]] : []);
  vitest.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vitest.resetModules();
  const { i18n } = await import('../src/lib/i18n/index.svelte');
  return { i18n, store };
}

describe('i18n: English is loaded only when it is needed', () => {
  beforeEach(() => vitest.unstubAllGlobals());
  afterEach(() => vitest.unstubAllGlobals());

  it('Vietnamese by default, ready at once', async () => {
    const { i18n } = await fresh();
    await i18n.ready;
    expect(i18n.lang).toBe('vi');
    expect(i18n.t('pwa.reload')).toBe(vi['pwa.reload']);
  });

  it('a saved English is shown once its chunk is loaded: never a mix, Vietnamese until then', async () => {
    const { i18n } = await fresh('en');
    expect(i18n.lang).toBe('vi');
    expect(i18n.t('pwa.reload')).toBe(vi['pwa.reload']);
    await i18n.ready;
    expect(i18n.lang).toBe('en');
    expect(i18n.t('pwa.reload')).toBe(en['pwa.reload']);
  });

  it('switching to English loads it, then saves the choice and counts it as a change of preferences', async () => {
    const { i18n, store } = await fresh();
    i18n.set('en');
    await vitest.waitFor(() => expect(i18n.lang).toBe('en'));
    expect(i18n.t('scenes.loading')).toBe(en['scenes.loading']);
    expect(store.get('lofi.lang')).toBe('en');
    expect(Number(store.get('lofi.prefsAt'))).toBeGreaterThan(0);
    // back to Vietnamese, and to English again: both synchronous now
    i18n.set('vi');
    expect(i18n.lang).toBe('vi');
    i18n.set('en');
    expect(i18n.lang).toBe('en');
  });

  it('the latest choice wins over English still loading; a synced language does not count as a local change', async () => {
    const { i18n, store } = await fresh();
    i18n.set('en', true);
    i18n.set('vi', true);
    await new Promise((r) => setTimeout(r, 50));
    expect(i18n.lang).toBe('vi');
    expect(store.get('lofi.lang')).toBe('vi');
    expect(store.has('lofi.prefsAt')).toBe(false);
  });
});
