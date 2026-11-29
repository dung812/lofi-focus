<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import ISkip from '~icons/lucide/skip-forward';
  import IReset from '~icons/lucide/rotate-ccw';
  import IMax from '~icons/lucide/maximize';
  import { t } from '../i18n/index.svelte';
  import { settings } from '../data/settings.svelte';
  import type { Phase } from '$core/timerLogic';
  import { focus } from './focus.svelte';
  import TaskPicker from './TaskPicker.svelte';

  const phases: Phase[] = ['focus', 'short', 'long'];
  const total = $derived(settings.pomodoro.longEvery);
  const sessionNo = $derived(
    Math.min(total, Math.max(1, focus.timer.phase === 'focus' ? focus.timer.cycle + 1 : focus.timer.cycle)),
  );
  const mainLabel = $derived(
    focus.running ? t('focus.pause') : focus.timer.status === 'paused' ? t('focus.resume') : t('focus.start'),
  );
</script>

<div class="timer">
  <div class="phases">
    <Segmented
      label={t('focus.phases')}
      value={focus.timer.phase}
      disabled={focus.engaged}
      options={phases.map((p) => ({ value: p, label: t(`focus.phase.${p}`) }))}
      onchange={(p) => focus.setPhase(p)}
    />
  </div>

  {#if focus.notice}
    <p class="notice" role="status">
      {t('focus.endedAgo', { m: focus.notice.minutes })}
      <button type="button" class="x" onclick={() => focus.dismissNotice()}>
        {t('focus.overlay.close')}
      </button>
    </p>
  {/if}

  <div class="dial" data-phase={focus.timer.phase}>
    <p class="time" role="timer" aria-live="off" data-testid="timer-display">{focus.display}</p>
    <div class="bar" aria-hidden="true"><span style:transform="scaleX({focus.progress})"></span></div>
    <div class="cycle" aria-label={t('focus.cycle', { n: sessionNo, total })}>
      {#each Array.from({ length: total }, (_, i) => i) as i (i)}
        <span class="pip" class:done={i < focus.timer.cycle}></span>
      {/each}
      <span class="cyc-text">{t('focus.cycle', { n: sessionNo, total })}</span>
    </div>
  </div>

  <div class="controls">
    <button
      type="button"
      class="ctl"
      aria-label={t('focus.reset')}
      title={t('focus.reset')}
      onclick={() => focus.reset()}
    >
      <Icon icon={IReset} size={22} />
    </button>
    <button type="button" class="ctl main" aria-label={mainLabel} onclick={() => focus.toggle()}>
      <Icon icon={focus.running ? IPause : IPlay} size={30} />
      <span class="lbl">{mainLabel}</span>
    </button>
    <button
      type="button"
      class="ctl"
      aria-label={t('focus.skip')}
      title={t('focus.skip')}
      onclick={() => focus.skip()}
    >
      <Icon icon={ISkip} size={22} />
    </button>
  </div>

  <TaskPicker />

  <button type="button" class="flip" onclick={() => focus.openFlip()}>
    <Icon icon={IMax} size={18} />{t('focus.flip.open')}
  </button>
</div>

<style>
  .timer {
    display: grid;
    gap: var(--s-4);
    justify-items: stretch;
  }
  .phases {
    display: grid;
    justify-items: center;
  }
  .notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
  }
  .x {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    color: var(--c-text-dim);
  }
  .dial {
    display: grid;
    gap: var(--s-3);
    justify-items: center;
    padding: var(--s-4) 0 var(--s-2);
  }
  .time {
    font-family: var(--font-display);
    font-size: clamp(3.5rem, 18vw, 5.5rem);
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }
  .dial[data-phase='short'] .time {
    color: var(--c-break-short);
  }
  .dial[data-phase='long'] .time {
    color: var(--c-break-long);
  }
  .bar {
    width: 100%;
    height: 6px;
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
  .dial[data-phase='short'] .bar span {
    background: var(--c-break-short);
  }
  .dial[data-phase='long'] .bar span {
    background: var(--c-break-long);
  }
  .cycle {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .pip {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid var(--c-text-dim);
  }
  .pip.done {
    background: var(--c-accent);
    border-color: var(--c-accent);
  }
  .cyc-text {
    margin-left: var(--s-2);
  }
  .controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s-4);
  }
  .ctl {
    display: grid;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    border-radius: 50%;
    background: var(--c-surface-raised);
    color: var(--c-text);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .ctl:active {
    transform: scale(0.94);
  }
  .ctl.main {
    display: inline-flex;
    gap: var(--s-2);
    padding: 0 var(--s-5);
    min-height: 56px;
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .flip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s-2);
    min-height: var(--tap);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
