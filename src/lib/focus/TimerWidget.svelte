<script lang="ts">
  import { fly } from 'svelte/transition';
  import Icon from '../ui/Icon.svelte';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import ISkip from '~icons/lucide/skip-forward';
  import IReset from '~icons/lucide/rotate-ccw';
  import { cssMs } from '../ui/css';
  import { settings } from '../data/settings.svelte';
  import { t } from '../i18n/index.svelte';
  import { panels } from '../layout/panels.svelte';
  import { viewport } from '../layout/viewport.svelte';
  import { focus } from './focus.svelte';
  import { focusUi } from './ui.svelte';

  /**
   * A compact timer card at the bottom of the scene. It shows while a phase is in progress (running or paused) and the
   * Focus panel is closed, so the clock stays in sight without the panel; it slides away when the phase is reset or the
   * panel is opened (the panel has the full timer). A bottom sheet of another panel would cover it, so it steps aside.
   */
  const visible = $derived(
    focus.engaged &&
      !focus.flipOpen &&
      panels.open !== 'focus' &&
      !(viewport.panelMode === 'sheet' && panels.open !== null),
  );
  const total = $derived(settings.pomodoro.longEvery);
  const sessionNo = $derived(
    Math.min(total, Math.max(1, focus.timer.phase === 'focus' ? focus.timer.cycle + 1 : focus.timer.cycle)),
  );

  function openPanel() {
    focusUi.tab = 'timer';
    panels.open = 'focus';
  }
</script>

{#if visible}
  <div
    class="widget"
    data-testid="timer-widget"
    data-phase={focus.timer.phase}
    class:paused={!focus.running}
    role="group"
    aria-label={t('focus.widget')}
    transition:fly={{ y: 28, duration: cssMs('--dur-slow') }}
  >
    <button
      type="button"
      class="time"
      aria-label="{t('focus.chip.open')}: {focus.display}"
      onclick={openPanel}
    >
      <span data-testid="widget-time">{focus.display}</span>
    </button>
    <div class="bar" aria-hidden="true"><span style:transform="scaleX({focus.progress})"></span></div>
    <div class="cycle" aria-label={t('focus.cycle', { n: sessionNo, total })}>
      {#each Array.from({ length: total }, (_, i) => i) as i (i)}
        <span class="pip" class:done={i < focus.timer.cycle}></span>
      {/each}
      <span class="txt">{t('focus.cycle', { n: sessionNo, total })}</span>
    </div>
    <div class="controls">
      <button
        type="button"
        class="ctl"
        aria-label={t('focus.reset')}
        title={t('focus.reset')}
        onclick={() => focus.reset()}
      >
        <Icon icon={IReset} size={20} />
      </button>
      <button
        type="button"
        class="ctl main"
        aria-label={focus.running ? t('focus.pause') : t('focus.resume')}
        onclick={() => focus.toggle()}
      >
        <Icon icon={focus.running ? IPause : IPlay} size={22} />
        <span class="lbl">{focus.running ? t('focus.pause') : t('focus.resume')}</span>
      </button>
      <button
        type="button"
        class="ctl"
        aria-label={t('focus.skip')}
        title={t('focus.skip')}
        onclick={() => focus.skip()}
      >
        <Icon icon={ISkip} size={20} />
      </button>
    </div>
  </div>
{/if}

<style>
  .widget {
    position: absolute;
    z-index: var(--z-ui);
    left: 50%;
    margin-left: -9.25rem; /* half of the width: centred without a transform, which the fly transition owns */
    bottom: calc(var(--s-5) + var(--safe-bottom));
    width: 18.5rem;
    display: grid;
    gap: var(--s-2);
    justify-items: center;
    padding: var(--s-3) var(--s-4) var(--s-3);
    border-radius: var(--r-lg);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
    transition: opacity var(--dur-slow) var(--ease-out);
  }
  /* Phone / tablet portrait: sit above the bottom dock */
  :global(:root[data-panel='sheet']) .widget {
    bottom: calc(var(--s-3) + var(--safe-bottom) + var(--dock-size) + var(--s-6));
  }
  /* Immersive mode: the dock is gone, the clock stays, dimmed */
  :global(:root[data-immersive='true']) .widget {
    opacity: 0.6;
  }
  .time {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-md);
    font-family: var(--font-display);
    font-size: 2.4rem;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }
  .widget.paused .time {
    opacity: 0.6;
  }
  .widget[data-phase='short'] .time {
    color: var(--c-break-short);
  }
  .widget[data-phase='long'] .time {
    color: var(--c-break-long);
  }
  .bar {
    width: 100%;
    height: 4px;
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
  }
  .widget[data-phase='short'] .bar span {
    background: var(--c-break-short);
  }
  .widget[data-phase='long'] .bar span {
    background: var(--c-break-long);
  }
  .cycle {
    display: flex;
    align-items: center;
    gap: var(--s-1);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .pip {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid var(--c-text-dim);
  }
  .pip.done {
    background: var(--c-accent);
    border-color: var(--c-accent);
  }
  .txt {
    margin-left: var(--s-2);
  }
  .controls {
    display: flex;
    align-items: center;
    gap: var(--s-3);
  }
  .ctl {
    display: grid;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    border-radius: 50%;
    background: var(--c-surface-raised);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .ctl:active {
    transform: scale(0.94);
  }
  .ctl.main {
    display: inline-flex;
    gap: var(--s-2);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    font-size: var(--fs-sm);
    white-space: nowrap;
  }
</style>
