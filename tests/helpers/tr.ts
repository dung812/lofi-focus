import { vi } from '../../src/lib/i18n/vi';
import { en } from '../../src/lib/i18n/en';
import { makeTranslate } from '../../src/lib/i18n/translate';

export const viT = makeTranslate(vi);
export const enT = makeTranslate(en, vi);
