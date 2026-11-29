<script lang="ts">
  import { focus } from './focus.svelte';

  /**
   * The "a phase just ended" cue that needs no sound and no vibration: the screen edges glow three times. It only uses
   * opacity (so it is cheap) and has no duration at all with reduced motion / Battery saver (the end-of-phase message
   * is shown instead, see core/endCues).
   */
</script>

{#if focus.pulse > 0}
  {#key focus.pulse}
    <div class="flash" data-testid="end-flash" aria-hidden="true"></div>
  {/key}
{/if}

<style>
  .flash {
    position: absolute;
    inset: 0;
    z-index: var(--z-toast);
    pointer-events: none;
    opacity: 0;
    background: radial-gradient(
      ellipse at center,
      transparent 50%,
      color-mix(in srgb, var(--c-accent) 55%, transparent) 100%
    );
    animation: end-flash calc(1800ms * var(--motion)) ease-in-out;
  }
  @keyframes end-flash {
    0%,
    100% {
      opacity: 0;
    }
    17%,
    50%,
    83% {
      opacity: 1;
    }
    33%,
    67% {
      opacity: 0.1;
    }
  }
</style>
