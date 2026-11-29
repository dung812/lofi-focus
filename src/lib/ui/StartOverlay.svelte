<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { audio } from '../audio/audio.svelte';
  import { cssMs } from './css';
  let { onstart }: { onstart: () => void } = $props();
  let leaving = $state(false);
  let btn: HTMLButtonElement | undefined = $state();
  $effect(() => btn?.focus());

  function start() {
    if (leaving) return;
    leaving = true;
    // Browsers only allow sound after a gesture: create + resume the AudioContext and start the music right here.
    audio.start();
    setTimeout(onstart, cssMs('--dur-slow'));
  }
</script>

<button type="button" class="overlay" class:leaving onclick={start} bind:this={btn}>
  <span class="title">{t('app.name')}</span>
  <span class="cta">{t('app.tapToStart')}</span>
  <span class="hint">{t('app.tapToStartHint')}</span>
</button>

<style>
  .overlay {
    position: absolute;
    inset: 0;
    z-index: var(--z-overlay);
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--s-3);
    background: radial-gradient(80% 80% at 50% 50%, rgb(20 18 28 / 0.35), rgb(20 18 28 / 0.8));
    transition: opacity var(--dur-slow) var(--ease-out);
    text-align: center;
    padding: var(--s-5);
  }
  .overlay.leaving {
    opacity: 0;
    pointer-events: none;
  }
  .title {
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .cta {
    margin-top: var(--s-3);
    min-height: var(--tap);
    display: grid;
    place-items: center;
    padding: 0 var(--s-6);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
