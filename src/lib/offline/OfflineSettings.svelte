<script lang="ts">
  import { untrack } from 'svelte';
  import { formatBytes, percent, type OfflineKind } from '$core/offlinePlan';
  import { t } from '../i18n/index.svelte';
  import { offline } from './offline.svelte';

  $effect(() => {
    untrack(() => void offline.refresh());
  });

  const kinds: OfflineKind[] = ['music', 'ambience', 'video'];
  const kindStats = $derived(
    kinds
      .map((k) => {
        const files = offline.plan.filter((f) => f.kind === k);
        return { k, total: files.length, cached: files.filter((f) => offline.cached.has(f.url)).length };
      })
      .filter((s) => s.total > 0),
  );
  const running = $derived(offline.state === 'downloading');
  const pct = $derived(
    running
      ? percent(offline.receivedBytes, offline.missingSize + offline.receivedBytes || 1)
      : percent(offline.status.cached, offline.status.total),
  );
  const anyCached = $derived(offline.status.cached > 0);
</script>

<p class="intro">{t('offline.intro')}</p>

{#if !offline.swReady}
  <p class="warn" role="status" data-testid="offline-nosw">{t('offline.noSw')}</p>
{/if}

<section class="card">
  <p class="state" data-testid="offline-state">
    {t('offline.state', { cached: offline.status.cached, total: offline.status.total })}
  </p>

  <div
    class="bar"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={pct}
    aria-label={t('settings.offline')}
  >
    <span style:transform="scaleX({pct / 100})"></span>
  </div>

  <p class="sizes" data-testid="offline-size">
    {#if offline.measuring && offline.totalSize === 0}
      {t('offline.measuring')}
    {:else if offline.status.complete}
      {t('offline.complete')} ({formatBytes(offline.totalSize)})
    {:else}
      {t('offline.size', { done: formatBytes(offline.cachedSize), total: formatBytes(offline.totalSize) })} ·
      {t('offline.toDownload', { size: formatBytes(offline.missingSize) })}
    {/if}
  </p>

  {#if running}
    <p class="now" role="status" data-testid="offline-now">
      {t('offline.progress', {
        n: offline.filesDone,
        m: offline.status.missing.length + offline.filesDone,
        name: offline.current,
      })}
    </p>
  {:else if offline.state === 'paused'}
    <p class="now" role="status">{t('offline.paused')}</p>
  {:else if offline.failed.length > 0}
    <p class="now err" role="alert" data-testid="offline-failed">
      {t('offline.failed', { n: offline.failed.length })}
    </p>
  {:else if offline.state === 'done' && offline.status.complete}
    <p class="now" role="status">{t('offline.finished')}</p>
  {/if}

  <div class="btns">
    {#if running}
      <button type="button" class="go" onclick={() => offline.pause()}>{t('offline.pause')}</button>
    {:else}
      <button
        type="button"
        class="go"
        disabled={!offline.swReady || offline.status.complete}
        onclick={() => offline.start()}
      >
        {anyCached || offline.state === 'paused' ? t('offline.resume') : t('offline.start')}
      </button>
    {/if}
    <button
      type="button"
      class="ghost danger"
      disabled={!anyCached && !running}
      onclick={() => offline.deleteAll()}
    >
      {t('offline.delete')}
    </button>
  </div>
</section>

<ul class="kinds">
  {#each kindStats as s (s.k)}
    <li data-kind={s.k}>
      <span>{t(`offline.kind.${s.k}`)}</span>
      <span class="n">{s.cached} / {s.total}</span>
    </li>
  {/each}
</ul>

{#if offline.storage}
  <p class="storage" data-testid="offline-storage">
    {t('offline.storage', {
      used: formatBytes(offline.storage.usage),
      quota: formatBytes(offline.storage.quota),
    })}
  </p>
{/if}

<style>
  .intro,
  .storage {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    margin: var(--s-3) 0;
  }
  .warn {
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .card {
    display: grid;
    gap: var(--s-2);
    padding: var(--s-4);
    border-radius: var(--r-lg);
    border: 1px solid var(--c-border);
  }
  .state {
    font-family: var(--font-display);
    font-weight: 600;
  }
  .bar {
    height: 8px;
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    overflow: hidden;
  }
  .bar span {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left center;
    transition: transform var(--dur-base) var(--ease-out);
  }
  .sizes,
  .now {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    overflow-wrap: anywhere;
  }
  .now.err {
    color: var(--c-danger);
  }
  .btns {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-top: var(--s-2);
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
  .ghost {
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
  }
  .ghost.danger {
    color: var(--c-danger);
  }
  .kinds {
    list-style: none;
    margin: var(--s-3) 0 0;
    padding: 0;
    display: grid;
    gap: var(--s-1);
    font-size: var(--fs-sm);
  }
  .kinds li {
    display: flex;
    justify-content: space-between;
    padding: var(--s-1) 0;
    border-bottom: 1px solid var(--c-border);
  }
  .n {
    color: var(--c-text-dim);
    font-variant-numeric: tabular-nums;
  }
</style>
