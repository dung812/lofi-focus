<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IClose from '~icons/lucide/x';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import { t } from '../i18n/index.svelte';
  import { focus } from './focus.svelte';

  /** Big flip-style clock over the scene. Digit changes use transform + opacity only (and nothing with motion off). */
  const digits = $derived(focus.display.replace(':', '').split(''));
  const label = $derived(
    focus.running ? t('focus.pause') : focus.timer.status === 'paused' ? t('focus.resume') : t('focus.start'),
  );
  let closeBtn: HTMLButtonElement | undefined = $state();
  $effect(() => closeBtn?.focus());
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && focus.closeFlip()} />

<div
  class="flip"
  role="dialog"
  aria-modal="true"
  aria-label={t('focus.flip.open')}
  data-phase={focus.timer.phase}
>
  <button
    type="button"
    class="close"
    bind:this={closeBtn}
    aria-label={t('focus.flip.close')}
    onclick={() => focus.closeFlip()}
  >
    <Icon icon={IClose} size={26} />
  </button>

  <p class="phase">{t(`focus.phase.${focus.timer.phase}`)}</p>

  <p class="clock" data-testid="flip-display" aria-label={focus.display}>
    {#each digits as d, i (i)}
      {#if i === 2}<span class="colon" aria-hidden="true">:</span>{/if}
      <span class="card" aria-hidden="true">
        {#key d}<span class="digit">{d}</span>{/key}
      </span>
    {/each}
  </p>

  {#if focus.task}<p class="task">{focus.task.title}</p>{/if}

  <button type="button" class="main" onclick={() => focus.toggle()}>
    <Icon icon={focus.running ? IPause : IPlay} size={26} />{label}
  </button>
</div>

<style>
  .flip {
    position: absolute;
    inset: 0;
    z-index: calc(var(--z-overlay) + 1);
    display: grid;
    align-content: center;
    justify-items: center;
    gap: var(--s-5);
    padding: var(--s-5);
    background: rgb(10 8 16 / 0.78);
  }
  .close {
    position: absolute;
    top: calc(var(--s-4) + var(--safe-top));
    right: calc(var(--s-4) + var(--safe-right));
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .phase {
    font-size: var(--fs-lg);
    color: var(--c-text-dim);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .flip[data-phase='short'] .phase {
    color: var(--c-break-short);
  }
  .flip[data-phase='long'] .phase {
    color: var(--c-break-long);
  }
  .clock {
    display: flex;
    align-items: center;
    gap: clamp(0.3rem, 1.5vw, 0.9rem);
    font-family: var(--font-display);
    font-weight: 600;
    /* four cards + colon must fit the narrowest side of any screen (phone portrait 412 px) */
    font-size: min(24vw, 34vh, 12rem);
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .card {
    display: grid;
    place-items: center;
    width: 0.78em;
    padding: 0.14em 0;
    overflow: hidden;
    border-radius: 0.12em;
    background: #1c1928;
    border: 1px solid var(--c-border);
    box-shadow: inset 0 -0.04em 0 rgb(0 0 0 / 0.45);
  }
  .digit {
    display: block;
    animation: flip-in calc(320ms * var(--motion)) var(--ease-out) both;
  }
  .colon {
    padding-bottom: 0.08em;
    color: var(--c-text-dim);
  }
  @keyframes flip-in {
    from {
      opacity: 0;
      transform: translateY(-35%) rotateX(70deg);
    }
    to {
      opacity: 1;
      transform: translateY(0) rotateX(0);
    }
  }
  .task {
    max-width: 90%;
    font-size: var(--fs-lg);
    color: var(--c-text-dim);
    text-align: center;
  }
  .main {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: 56px;
    padding: 0 var(--s-6);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    font-size: var(--fs-md);
  }
</style>
