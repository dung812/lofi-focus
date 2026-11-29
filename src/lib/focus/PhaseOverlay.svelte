<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { focus } from './focus.svelte';

  const o = $derived(focus.overlay);
  let startBtn: HTMLButtonElement | undefined = $state();
  $effect(() => {
    if (o) startBtn?.focus();
  });

  function startNext() {
    focus.dismissOverlay();
    if (!focus.running) focus.start();
  }
</script>

<svelte:window onkeydown={(e) => o && e.key === 'Escape' && focus.dismissOverlay()} />

{#if o}
  <div class="scrim" role="presentation" onclick={() => focus.dismissOverlay()}></div>
  <div class="card" role="alertdialog" aria-modal="true" aria-labelledby="phase-overlay-title">
    <h2 id="phase-overlay-title">
      {o.completed === 'focus' ? t('focus.overlay.focusDone') : t('focus.overlay.breakDone')}
    </h2>
    <div class="actions">
      {#if !focus.running}
        <button type="button" class="go" bind:this={startBtn} onclick={startNext}>
          {t('focus.overlay.startNext', { phase: t(`focus.phase.${o.next}`) })}
        </button>
      {/if}
      <button type="button" class="close" onclick={() => focus.dismissOverlay()}>
        {t('focus.overlay.close')}
      </button>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: calc(var(--z-toast) - 1);
    background: var(--c-scrim);
  }
  .card {
    position: absolute;
    z-index: var(--z-toast);
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(92%, 380px);
    display: grid;
    gap: var(--s-4);
    padding: var(--s-5);
    border-radius: var(--r-lg);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    text-align: center;
  }
  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
  }
  .actions {
    display: grid;
    gap: var(--s-2);
  }
  .go,
  .close {
    min-height: var(--tap);
    border-radius: var(--r-pill);
    font-size: var(--fs-md);
  }
  .go {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .close {
    color: var(--c-text-dim);
  }
</style>
