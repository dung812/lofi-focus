<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { todoUi } from './todo.svelte';
</script>

{#if todoUi.toast}
  {#key todoUi.toast.id}
    <div class="toast" role="status">
      <span>{todoUi.toast.text}</span>
      {#if todoUi.toast.undo}
        <button type="button" onclick={() => todoUi.runUndo()}>{t('todo.undo')}</button>
      {/if}
    </div>
  {/key}
{/if}

<style>
  .toast {
    position: absolute;
    z-index: var(--z-toast);
    left: 50%;
    bottom: calc(var(--s-6) + var(--dock-size) + var(--safe-bottom) + var(--s-3));
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: var(--s-4);
    max-width: min(92%, 440px);
    padding: var(--s-2) var(--s-2) var(--s-2) var(--s-5);
    border-radius: var(--r-pill);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  :global(:root[data-layout='tablet'][data-orient='landscape']) .toast,
  :global(:root[data-layout='desktop']) .toast {
    bottom: var(--s-5);
  }
  button {
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
</style>
