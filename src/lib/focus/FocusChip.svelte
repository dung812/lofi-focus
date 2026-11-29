<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { panels } from '../layout/panels.svelte';
  import { focus } from './focus.svelte';
  import { focusUi } from './ui.svelte';

  function open() {
    focusUi.tab = 'timer';
    panels.open = 'focus';
  }
</script>

<!-- The clock chip: visible while a phase is running or paused, wherever the user is. -->
{#if focus.engaged && !focus.flipOpen}
  <button
    type="button"
    class="chip"
    class:paused={!focus.running}
    data-phase={focus.timer.phase}
    aria-label="{t('focus.chip.open')}: {focus.display}"
    onclick={open}
  >
    <span class="dot" aria-hidden="true"></span>
    <span class="ph">{t(`focus.phase.${focus.timer.phase}`)}</span>
    <span class="tm" data-testid="chip-time">{focus.display}</span>
  </button>
{/if}

<style>
  .chip {
    position: absolute;
    z-index: var(--z-ui);
    top: calc(var(--s-3) + var(--safe-top));
    left: 50%;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
    transition: opacity var(--dur-slow) var(--ease-out);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c-accent);
  }
  .chip[data-phase='short'] .dot {
    background: var(--c-break-short);
  }
  .chip[data-phase='long'] .dot {
    background: var(--c-break-long);
  }
  .chip.paused .dot {
    opacity: 0.45;
  }
  .ph {
    color: var(--c-text-dim);
  }
  .tm {
    font-family: var(--font-display);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    font-size: var(--fs-md);
  }
  /* Immersive: only the clock stays, dimmed. */
  :global(:root[data-immersive='true']) .chip {
    opacity: 0.55;
  }
</style>
