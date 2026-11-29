<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import IClose from '~icons/lucide/x';
  import { t } from '../i18n/index.svelte';

  /** Panel nổi bên phải cho màn ngang (tablet ngang, desktop, điện thoại xoay ngang). */
  let {
    title,
    open,
    onclose,
    children,
  }: { title: string; open: boolean; onclose: () => void; children: Snippet } = $props();
  let mounted = $state(false);
  $effect(() => {
    const id = requestAnimationFrame(() => (mounted = true));
    return () => cancelAnimationFrame(id);
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="panel" class:in={mounted && open} role="dialog" aria-modal="false" aria-label={title}>
  <header>
    <h2>{title}</h2>
    <button type="button" class="close" aria-label={t('panel.close')} onclick={onclose}>
      <Icon icon={IClose} size={22} />
    </button>
  </header>
  <div class="body">{@render children()}</div>
</div>

<style>
  .panel {
    position: absolute;
    z-index: var(--z-panel);
    top: calc(var(--s-4) + var(--safe-top));
    right: calc(var(--s-4) + var(--safe-right));
    bottom: calc(var(--s-4) + var(--safe-bottom));
    width: min(var(--panel-w), calc(100% - var(--dock-size) - var(--s-6) * 2));
    display: flex;
    flex-direction: column;
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
    opacity: 0;
    transform: translate3d(24px, 0, 0);
    transition:
      transform var(--dur-slow) var(--ease-out),
      opacity var(--dur-base) var(--ease-out);
  }
  .panel.in {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--s-3) var(--s-3) var(--s-2) var(--s-5);
  }
  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
  }
  .close {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--s-2) var(--s-5) var(--s-5);
  }
</style>
