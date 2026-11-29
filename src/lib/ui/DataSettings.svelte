<script lang="ts">
  import Icon from './Icon.svelte';
  import IDown from '~icons/lucide/download';
  import IUp from '~icons/lucide/upload';
  import ITable from '~icons/lucide/table';
  import ITrash from '~icons/lucide/trash-2';
  import {
    BACKUP_FORMAT,
    type BackupData,
    backupFileName,
    buildBackup,
    isBackupNoop,
    parseBackup,
    sessionsToCsv,
    type BackupPlan,
  } from '$core/backup';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { downloadText } from '../data/download';
  import { settings } from '../data/settings.svelte';

  let fileInput: HTMLInputElement | undefined = $state();
  // $state.raw: the plan holds plain records that go straight to IndexedDB, which cannot clone Svelte's proxies
  let pending = $state.raw<{
    plan: BackupPlan;
    kind: 'lofi' | 'cachua';
    dropped: number;
    incoming: BackupData;
  } | null>(null);
  let restoreDeleted = $state(false);
  let message = $state<{ ok: boolean; text: string } | null>(null);
  let confirmClear = $state(false);
  let busy = $state(false);

  const stamp = () => new Date();

  async function exportJson() {
    await data.load();
    const file = buildBackup(data.backupData(), Date.now(), { pomodoro: $state.snapshot(settings.pomodoro) });
    downloadText(backupFileName(stamp()), JSON.stringify(file, null, 2), 'application/json');
    message = null;
  }

  async function exportCsv() {
    await data.load();
    const csv = sessionsToCsv(data.liveSessionList, (id) => data.taskTitle(id) ?? '');
    const d = stamp();
    const p = (n: number) => String(n).padStart(2, '0');
    downloadText(
      `lofi-focus-sessions-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
    message = null;
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    if (!file) return;
    pending = null;
    message = null;
    busy = true;
    try {
      const parsed = parseBackup(await file.text());
      if (!parsed.ok) {
        message = { ok: false, text: t(parsed.error) };
        return;
      }
      const plan = await data.planImport(parsed.data);
      if (isBackupNoop(plan) && !(await hasRevivable(parsed.data)))
        message = { ok: true, text: t('data.import.nothing') };
      else {
        restoreDeleted = false;
        pending = { plan, kind: parsed.kind, dropped: parsed.dropped, incoming: parsed.data };
      }
    } catch {
      message = { ok: false, text: t('transfer.error.notJson') };
    } finally {
      busy = false;
    }
  }

  async function apply() {
    if (!pending) return;
    busy = true;
    const { plan, dropped } = pending;
    pending = null;
    await data.applyImport(plan);
    message = {
      ok: true,
      text: t('data.import.done') + (dropped > 0 ? ' ' + t('data.import.dropped', { n: dropped }) : ''),
    };
    busy = false;
  }

  function clearAll() {
    const n = data.clearHistory();
    confirmClear = false;
    message = { ok: true, text: n > 0 ? t('data.clear.done') : t('data.clear.none') };
  }

  const sum = $derived(pending?.plan.summary);

  /** true when the file holds live records that this device has deleted (so the "restore" option would change something) */
  async function hasRevivable(incoming: BackupData): Promise<boolean> {
    return !isBackupNoop(await data.planImport(incoming, true));
  }

  async function toggleRestore(on: boolean) {
    if (!pending) return;
    restoreDeleted = on;
    pending = { ...pending, plan: await data.planImport(pending.incoming, on) };
  }
</script>

<section class="group">
  <button type="button" class="item" onclick={exportJson}>
    <Icon icon={IDown} size={20} /><span class="txt">
      {t('data.export')}<small>{t('data.exportHint')}</small>
    </span>
  </button>
  <button type="button" class="item" onclick={exportCsv}>
    <Icon icon={ITable} size={20} /><span class="txt">{t('data.exportCsv')}</span>
  </button>
</section>

<section class="group">
  <button type="button" class="item" disabled={busy} onclick={() => fileInput?.click()}>
    <Icon icon={IUp} size={20} /><span class="txt">
      {t('data.import')}<small>{t('data.importHint')}</small>
    </span>
  </button>
  <input
    bind:this={fileInput}
    class="file"
    type="file"
    accept=".json,application/json"
    data-testid="import-file"
    aria-label={t('data.import')}
    tabindex="-1"
    onchange={onFile}
  />

  {#if pending && sum}
    <div class="preview" role="group" aria-label={t('data.import.title')} data-testid="import-preview">
      <p class="kind">
        {pending.kind === 'cachua' ? t('data.import.kindCachua') : t('data.import.kindLofi')}
      </p>
      <p class="title">{t('data.import.title')}</p>
      <ul>
        <li>{t('data.sum.tasks', { added: sum.added, updated: sum.updated, deleted: sum.deleted })}</li>
        <li>
          {t('data.sum.tags', { added: sum.tagsAdded, updated: sum.tagsUpdated, merged: sum.tagsMerged })}
        </li>
        <li>{t('data.sum.items', { added: sum.itemsAdded, updated: sum.itemsUpdated })}</li>
        {#if pending.kind === 'lofi'}
          <li>{t('data.sum.sessions', { added: sum.sessionsAdded, updated: sum.sessionsUpdated })}</li>
          <li>{t('data.sum.checks', { added: sum.checksAdded, updated: sum.checksUpdated })}</li>
          <li>{t('data.sum.presets', { added: sum.presetsAdded, updated: sum.presetsUpdated })}</li>
        {/if}
      </ul>
      <label class="check">
        <input
          type="checkbox"
          checked={restoreDeleted}
          onchange={(e) => toggleRestore(e.currentTarget.checked)}
        />
        <span>{t('data.import.restoreDeleted')}</span>
      </label>
      {#if pending.dropped > 0}<p class="warn">{t('data.import.dropped', { n: pending.dropped })}</p>{/if}
      <div class="btns">
        <button type="button" class="go" onclick={apply}>{t('data.import.apply')}</button>
        <button type="button" class="ghost" onclick={() => (pending = null)}>
          {t('data.import.cancel')}
        </button>
      </div>
    </div>
  {/if}
</section>

<section class="group">
  {#if !confirmClear}
    <button type="button" class="item danger" onclick={() => (confirmClear = true)}>
      <Icon icon={ITrash} size={20} /><span class="txt">{t('data.clear')}</span>
    </button>
  {:else}
    <div class="preview" role="alertdialog" aria-label={t('data.clear')}>
      <p>{t('data.clear.confirm', { n: data.liveSessionList.length })}</p>
      <div class="btns">
        <button type="button" class="go danger-fill" onclick={clearAll}>{t('data.clear.yes')}</button>
        <button type="button" class="ghost" onclick={() => (confirmClear = false)}>
          {t('data.clear.no')}
        </button>
      </div>
    </div>
  {/if}
</section>

{#if message}
  <p class="msg" class:err={!message.ok} role={message.ok ? 'status' : 'alert'} data-testid="data-message">
    {message.text}
  </p>
{/if}

<p class="fmt">{BACKUP_FORMAT} v1</p>

<style>
  .group {
    display: grid;
    gap: var(--s-2);
    padding: var(--s-3) 0;
    border-bottom: 1px solid var(--c-border);
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    text-align: left;
    font-size: var(--fs-md);
  }
  .txt {
    display: grid;
    gap: 2px;
  }
  small {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .item.danger {
    color: var(--c-danger);
  }
  .file {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .preview {
    display: grid;
    gap: var(--s-2);
    padding: var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
  }
  .kind {
    color: var(--c-text-dim);
  }
  .title {
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding-left: var(--s-4);
    display: grid;
    gap: 2px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
  }
  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--c-accent);
  }
  .warn {
    color: var(--c-danger);
  }
  .btns {
    display: flex;
    gap: var(--s-2);
    flex-wrap: wrap;
  }
  .go,
  .ghost {
    min-height: var(--tap);
    padding: 0 var(--s-5);
    border-radius: var(--r-pill);
    font-size: var(--fs-sm);
  }
  .go {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .go.danger-fill {
    background: var(--c-danger);
  }
  .ghost {
    border: 1px solid var(--c-border);
  }
  .msg {
    margin-top: var(--s-3);
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
  }
  .msg.err {
    color: var(--c-danger);
  }
  .fmt {
    margin-top: var(--s-4);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
</style>
