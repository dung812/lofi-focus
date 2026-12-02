<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { pwa } from '../pwa/pwa.svelte';
</script>

{#if pwa.updateReady}
  <div class="toast" role="status">
    <span>{t('pwa.updateReady')}</span>
    <button type="button" disabled={pwa.reloading} onclick={() => pwa.applyUpdate()}>
      {pwa.reloading ? t('pwa.reloading') : t('pwa.reload')}
    </button>
  </div>
{/if}

<style>
  .toast {
    position: absolute;
    z-index: var(--z-update);
    top: calc(var(--s-4) + var(--safe-top));
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: var(--s-4);
    padding: var(--s-2) var(--s-2) var(--s-2) var(--s-5);
    border-radius: var(--r-pill);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  button {
    min-height: calc(var(--tap) - 8px);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
</style>
