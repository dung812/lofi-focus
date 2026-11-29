<script lang="ts">
  import { untrack } from 'svelte';
  import { failureKey } from '$core/sync';
  import { t, i18n } from '../i18n/index.svelte';
  import { sync } from './sync.svelte';

  let codeInput = $state(untrack(() => sync.pendingCode ?? ''));
  let busy = $state(false);
  let revealed = $state(false);
  let confirm = $state<'disable' | 'erase' | null>(null);
  let copied = $state(false);
  let manual = $state<string | null>(null);

  const cfg = $derived(sync.config);
  const shown = $derived(cfg ? (revealed ? cfg.code : cfg.code.replace(/[0-9A-Z]/g, '•')) : '');
  const when = $derived(
    sync.lastSyncAt > 0
      ? new Date(sync.lastSyncAt).toLocaleString(i18n.lang === 'vi' ? 'vi-VN' : 'en-GB', {
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : '',
  );
  const reason = $derived(sync.failure ? t(failureKey(sync.failure)) : '');

  async function run(fn: () => Promise<unknown>) {
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
  }

  async function copy(text: string) {
    manual = null;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      manual = text;
    }
  }
</script>

<p class="intro">{t('sync.intro')}</p>

{#if !cfg}
  {#if sync.pendingCode}
    <p class="note" role="status" data-testid="sync-link-pending">{t('sync.linkPending')}</p>
  {/if}

  <section class="card">
    <h3>{t('sync.create.title')}</h3>
    <p class="hint">{t('sync.create.hint')}</p>
    <div class="btns">
      <button type="button" class="go" disabled={busy} onclick={() => run(() => sync.create())}>
        {t('sync.create')}
      </button>
    </div>
  </section>

  <section class="card">
    <h3>{t('sync.join.title')}</h3>
    <p class="hint">{t('sync.join.hint')}</p>
    <label class="field">
      <span>{t('sync.code')}</span>
      <input
        type="text"
        bind:value={codeInput}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
      />
    </label>
    <div class="btns">
      <button
        type="button"
        class="go"
        disabled={busy || codeInput.trim() === ''}
        onclick={() => run(() => sync.join(codeInput))}
      >
        {t('sync.join')}
      </button>
    </div>
  </section>
{:else}
  <section class="card">
    <h3>{t('sync.yourCode')}</h3>
    <output class="code" data-testid="sync-code" aria-label={t('sync.yourCode')}>{shown}</output>
    <p class="hint">{t('sync.secret')}</p>
    <div class="btns">
      <button type="button" class="ghost" aria-pressed={revealed} onclick={() => (revealed = !revealed)}>
        {revealed ? t('sync.hide') : t('sync.show')}
      </button>
      <button type="button" class="ghost" onclick={() => copy(cfg.code)}>{t('sync.copyCode')}</button>
      <button type="button" class="ghost" onclick={() => copy(sync.link())}>{t('sync.copyLink')}</button>
    </div>
    {#if copied}<p class="hint" role="status">{t('sync.copied')}</p>{/if}
    {#if manual}
      <label class="field">
        <span>{t('sync.manualCopy')}</span>
        <input type="text" readonly value={manual} onfocus={(e) => e.currentTarget.select()} />
      </label>
    {/if}
  </section>

  <section class="card">
    <p class="state" role="status" data-testid="sync-status" data-status={sync.status}>
      {#if sync.status === 'syncing'}
        {t('sync.state.syncing')}
      {:else if sync.status === 'offline'}
        {t('sync.state.offline')}
      {:else if sync.status === 'error'}
        {t('sync.state.error', { reason })}
      {:else if sync.lastSyncAt > 0}
        {t('sync.state.last', { time: when })}
      {:else}
        {t('sync.state.never')}
      {/if}
    </p>
    {#if sync.dropped > 0}
      <p class="hint" data-testid="sync-dropped">{t('sync.dropped', { n: sync.dropped })}</p>
    {/if}
    <div class="btns">
      <button
        type="button"
        class="go"
        disabled={busy || sync.status === 'syncing'}
        onclick={() => run(() => sync.syncNow())}
      >
        {t('sync.now')}
      </button>
    </div>
  </section>

  <section class="card">
    {#if confirm}
      <p class="warn" role="alert">
        {confirm === 'erase' ? t('sync.eraseConfirm') : t('sync.disableConfirm')}
      </p>
      <div class="btns">
        <button
          type="button"
          class="ghost danger"
          disabled={busy}
          onclick={() =>
            run(async () => {
              if (confirm === 'erase') await sync.erase();
              else sync.disable();
              confirm = null;
            })}
        >
          {t('sync.confirm')}
        </button>
        <button type="button" class="ghost" onclick={() => (confirm = null)}>{t('sync.cancel')}</button>
      </div>
    {:else}
      <div class="btns">
        <button type="button" class="ghost" onclick={() => (confirm = 'disable')}>{t('sync.disable')}</button>
        <button type="button" class="ghost danger" onclick={() => (confirm = 'erase')}>
          {t('sync.erase')}
        </button>
      </div>
    {/if}
  </section>
{/if}

{#if !cfg && sync.status === 'error' && sync.failure}
  <p class="warn" role="alert" data-testid="sync-error">{t('sync.state.error', { reason })}</p>
{/if}

<style>
  .intro,
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    margin: var(--s-2) 0;
  }
  .note,
  .warn {
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
    overflow-wrap: anywhere;
  }
  .warn {
    color: var(--c-danger);
  }
  .card {
    display: grid;
    gap: var(--s-2);
    padding: var(--s-4);
    margin-top: var(--s-3);
    border-radius: var(--r-lg);
    border: 1px solid var(--c-border);
  }
  h3 {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .state {
    font-size: var(--fs-sm);
    overflow-wrap: anywhere;
  }
  .code {
    display: block;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: var(--fs-md);
    letter-spacing: 0.04em;
    padding: var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .field {
    display: grid;
    gap: var(--s-1);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .field input {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-md);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  }
  .btns {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-top: var(--s-1);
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
  .go:disabled {
    opacity: 0.5;
  }
  .ghost {
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
  }
  .ghost[aria-pressed='true'] {
    border-color: var(--c-accent);
  }
  .ghost.danger {
    color: var(--c-danger);
  }
</style>
