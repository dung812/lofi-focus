import { vi, type MessageKey } from './vi';
import type { Translate } from '../../core/i18nPort';
import { makeTranslate } from './translate';
import { readStorage, writeStorage } from '../data/storage';
import { touchPrefs } from '../data/prefsMeta';

export type Lang = 'vi' | 'en';
const STORAGE_KEY = 'lofi.lang';

/**
 * Vietnamese (the default) is in the main bundle; English is its own chunk (about 7 KB gzip), loaded the first time it is
 * needed: when the person picks it, or before the first paint when it was saved (main.ts awaits `i18n.ready`).
 */
const translators: Partial<Record<Lang, Translate>> = { vi: makeTranslate(vi) };
const loaders: Record<Lang, () => Promise<Translate>> = {
  vi: async () => makeTranslate(vi),
  en: () => import('./en').then((m) => makeTranslate(m.en, vi)),
};
function ensure(lang: Lang): Promise<void> | null {
  if (translators[lang]) return null;
  return loaders[lang]().then((tr) => {
    translators[lang] = tr;
  });
}

function detect(): Lang {
  const saved = readStorage(STORAGE_KEY);
  if (saved === 'vi' || saved === 'en') return saved;
  return 'vi'; // mặc định tiếng Việt, kể cả khi trình duyệt là tiếng Anh
}

class I18n {
  /** The language shown. It changes only once its dictionary is loaded, so the text never flashes in the other one. */
  lang = $state<Lang>('vi');
  /** Resolves when the saved language is ready to be shown. */
  readonly ready: Promise<void>;
  private request = 0;

  constructor() {
    const saved = detect();
    this.ready = this.show(saved).catch(() => undefined); // offline without the chunk: stay in Vietnamese
  }

  /**
   * Dịch theo key, thay {tham số}. Đọc `lang` trong $state nên mọi nơi dùng t() tự cập nhật ngay khi đổi ngôn ngữ.
   * Key lạ (chưa có trong từ điển) trả về chính key để lỗi dễ thấy thay vì hiện chuỗi rỗng.
   */
  t = (key: MessageKey | (string & {}), params?: Record<string, string | number>): string =>
    (translators[this.lang] ?? translators.vi!)(key, params);

  /**
   * `fromSync`: the language came from another device, so it must not count as a new local change. Synchronous when the
   * dictionary is already loaded; the first switch to English waits for its chunk (a precached file, a few ms).
   */
  set(lang: Lang, fromSync = false): void {
    void this.show(lang, () => {
      writeStorage(STORAGE_KEY, lang);
      if (!fromSync) touchPrefs();
    }).catch(() => undefined);
  }

  /** Shows `lang` once its dictionary is there; a later request wins over an older one still loading. */
  private show(lang: Lang, then?: () => void): Promise<void> {
    const request = ++this.request;
    const apply = () => {
      if (request !== this.request) return;
      this.lang = lang;
      this.applyToDocument();
      then?.();
    };
    const loading = ensure(lang);
    if (!loading) {
      apply();
      return Promise.resolve();
    }
    return loading.then(apply);
  }

  private applyToDocument(): void {
    if (typeof document !== 'undefined') document.documentElement.lang = this.lang;
  }
}

export const i18n = new I18n();
export const t = i18n.t;
export type { MessageKey };
