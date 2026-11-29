<script lang="ts">
  import type { Snippet } from 'svelte';
  /** A pill-shaped toggle button (filters, weekdays, tags). Always ≥ var(--tap) tall. */
  let {
    on = false,
    onclick,
    children,
    color,
    label,
  }: {
    on?: boolean;
    onclick: () => void;
    children: Snippet;
    /** optional colour dot (tags) */
    color?: string;
    /** accessible name when the visible text is not enough */
    label?: string;
  } = $props();
</script>

<button type="button" class="chip" class:on aria-pressed={on} aria-label={label} {onclick}>
  {#if color}<span class="dot" style:background={color} aria-hidden="true"></span>{/if}
  {@render children()}
</button>

<style>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    white-space: nowrap;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .chip.on {
    background: var(--c-accent);
    border-color: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }
</style>
