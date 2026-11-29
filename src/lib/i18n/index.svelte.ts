import { vi, type MessageKey } from './vi';
import { en } from './en';
import type { Translate } from '../../core/i18nPort';
import { makeTranslate } from './translate';
import { readStorage, writeStorage } from '../data/storage';

export type Lang = 'vi' | 'en';
const STORAGE_KEY = 'lofi.lang';

const translators: Record<Lang, Translate> = {
  vi: makeTranslate(vi),
  en: makeTranslate(en, vi),
};

function detect(): Lang {
  const saved = readStorage(STORAGE_KEY);
  if (saved === 'vi' || saved === 'en') return saved;
  return 'vi'; // mặc định tiếng Việt, kể cả khi trình duyệt là tiếng Anh
}

class I18n {
  lang = $state<Lang>(detect());

  constructor() {
    this.applyToDocument();
  }

  /**
   * Dịch theo key, thay {tham số}. Đọc `lang` trong $state nên mọi nơi dùng t() tự cập nhật ngay khi đổi ngôn ngữ.
   * Key lạ (chưa có trong từ điển) trả về chính key để lỗi dễ thấy thay vì hiện chuỗi rỗng.
   */
  t = (key: MessageKey | (string & {}), params?: Record<string, string | number>): string =>
    translators[this.lang](key, params);

  set(lang: Lang): void {
    this.lang = lang;
    writeStorage(STORAGE_KEY, lang);
    this.applyToDocument();
  }

  private applyToDocument(): void {
    if (typeof document !== 'undefined') document.documentElement.lang = this.lang;
  }
}

export const i18n = new I18n();
export const t = i18n.t;
export type { MessageKey };
