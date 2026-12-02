import type { Translate, TranslateParams } from '$core/i18nPort';
import { i18n, t } from '../i18n/index.svelte';
import { makeTranslate } from '../i18n/translate';
import { wsVi } from './messages/vi';

/**
 * Translation for the task screens: their own words (`messages/*`) first, then the app dictionary (`status.*`,
 * `todo.*`, …). English is a small chunk of its own, asked for as soon as English is the language; until it is there
 * (a few ms, it is precached) the Vietnamese words show, like the app dictionary on a cold start.
 */
class WsMessages {
  en = $state.raw<Translate | null>(null);
  private loading = false;

  load(): void {
    if (this.en || this.loading) return;
    this.loading = true;
    void import('./messages/en')
      .then((m) => (this.en = makeTranslate(m.wsEn, wsVi)))
      .catch(() => (this.loading = false)); // offline without the chunk: Vietnamese
  }
}

const messages = new WsMessages();
const vi = makeTranslate(wsVi);

export function wt(key: string, params?: TranslateParams): string {
  if (!(key in wsVi)) return t(key, params);
  if (i18n.lang === 'en') {
    messages.load();
    if (messages.en) return messages.en(key, params);
  }
  return vi(key, params);
}
