<script lang="ts">
  import { untrack } from 'svelte';
  import { ambiences } from '$content';
  import { t } from '../i18n/index.svelte';
  import { panels } from '../layout/panels.svelte';
  import { viewport } from '../layout/viewport.svelte';
  import { COACH_STEPS, coach } from './coach.svelte';

  let shown = $state(false);
  let anchor = $state<DOMRect | null>(null);

  const step = $derived(COACH_STEPS[coach.step]!);
  const last = $derived(coach.step === COACH_STEPS.length - 1);
  const side = $derived(viewport.orientation !== 'portrait');

  // appear a moment after the start tap, so the scene is seen first
  $effect(() => {
    const id = setTimeout(() => (shown = true), 900);
    return () => clearTimeout(id);
  });

  // point at the dock button of the current step (and follow it when the window changes)
  $effect(() => {
    if (!shown) return;
    void viewport.orientation;
    const el = document.querySelector<HTMLElement>(`[data-coach="${step}"]`);
    if (!el) return;
    el.classList.add('coach-target');
    const measure = () => (anchor = el.getBoundingClientRect());
    measure();
    addEventListener('resize', measure);
    return () => {
      el.classList.remove('coach-target');
      removeEventListener('resize', measure);
    };
  });

  // opening any panel means the person found their way: stop the hints for good
  $effect(() => {
    if (panels.open !== null) untrack(() => coach.dismiss());
  });

  const style = $derived(
    anchor
      ? side
        ? `left:${anchor.right + 12}px;top:clamp(90px, ${anchor.top + anchor.height / 2}px, calc(100% - 90px));`
        : `bottom:${innerHeight - anchor.top + 12}px;left:clamp(8px, ${anchor.left + anchor.width / 2}px - var(--coach-w) / 2, 100% - var(--coach-w) - 8px);`
      : '',
  );
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && coach.dismiss()} />

{#if shown && anchor}
  <div class="coach" class:side role="region" aria-label={t('coach.region')} {style}>
    <p class="step">{t('coach.step', { n: coach.step + 1, total: COACH_STEPS.length })}</p>
    <p class="text" data-testid="coach-text">
      {step === 'mixer' && ambiences().length === 0 ? t('coach.mixerMusic') : t(`coach.${step}`)}
    </p>
    <div class="btns">
      <button type="button" class="skip" onclick={() => coach.dismiss()}>{t('coach.skip')}</button>
      <button type="button" class="next" onclick={() => coach.next()}>
        {last ? t('coach.done') : t('coach.next')}
      </button>
    </div>
  </div>
{/if}

<style>
  :global(.coach-target) {
    outline: 2px solid var(--c-accent);
    outline-offset: 2px;
  }
  .coach {
    --coach-w: min(280px, calc(100vw - 16px));
    position: absolute;
    z-index: var(--z-ui);
    width: var(--coach-w);
    display: grid;
    gap: var(--s-2);
    padding: var(--s-3) var(--s-4);
    border-radius: var(--r-lg);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
    animation: coach-in var(--dur-base) var(--ease-out);
  }
  .coach.side {
    transform: translateY(-50%);
  }
  @keyframes coach-in {
    from {
      opacity: 0;
    }
  }
  .step {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .text {
    font-size: var(--fs-sm);
  }
  .btns {
    display: flex;
    justify-content: flex-end;
    gap: var(--s-2);
  }
  .skip,
  .next {
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    font-size: var(--fs-sm);
  }
  .skip {
    color: var(--c-text-dim);
  }
  .next {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
</style>
