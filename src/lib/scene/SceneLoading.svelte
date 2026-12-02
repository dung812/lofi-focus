<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ILoader from '~icons/lucide/loader-circle';
  import { t } from '../i18n/index.svelte';
  import { pwa } from '../pwa/pwa.svelte';
  import { sceneState } from './scene.svelte';
</script>

<!--
  Shown while a scene change is still loading (sceneState.loading): the first visit on a slow connection can take seconds, and
  without it the tap looks ignored. Below the update prompt when both are there.
-->
{#if sceneState.loading}
  <div class="pill" class:below={pwa.updateReady} role="status" data-testid="scene-loading">
    <span class="spin"><Icon icon={ILoader} size={18} /></span>
    <span>{t('scenes.loading')}</span>
  </div>
{/if}

<style>
  .pill {
    position: absolute;
    z-index: var(--z-toast);
    top: calc(var(--s-4) + var(--safe-top));
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: var(--s-2);
    padding: var(--s-2) var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
    pointer-events: none;
  }
  .pill.below {
    top: calc(var(--s-4) + var(--safe-top) + var(--tap) + var(--s-3));
  }
  .spin {
    display: grid;
    place-items: center;
    color: var(--c-accent);
  }
  .spin :global(svg) {
    animation: scene-loading-spin var(--dur-spin) linear infinite;
  }
  @keyframes scene-loading-spin {
    to {
      transform: rotate(1turn);
    }
  }
</style>
