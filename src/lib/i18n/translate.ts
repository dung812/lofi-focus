import type { Translate, TranslateParams } from '../../core/i18nPort';

/** Dịch thuần (không phụ thuộc Svelte): tra từ điển, rơi về từ điển dự phòng, rồi thay {tham số}. */
export function makeTranslate(
  dict: Record<string, string>,
  fallback: Record<string, string> = dict,
): Translate {
  return (key: string, params?: TranslateParams): string => {
    const raw = dict[key] ?? fallback[key] ?? key;
    return params
      ? raw.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m))
      : raw;
  };
}
