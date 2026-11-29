<script lang="ts" generics="T extends string">
  let {
    value,
    options,
    label,
    disabled = false,
    onchange,
  }: {
    value: T;
    options: { value: T; label: string }[];
    label: string;
    disabled?: boolean;
    onchange: (v: T) => void;
  } = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o (o.value)}
    <button
      type="button"
      role="radio"
      aria-checked={value === o.value}
      {disabled}
      class:on={value === o.value}
      onclick={() => onchange(o.value)}
    >
      {o.label}
    </button>
  {/each}
</div>

<style>
  .seg {
    display: inline-flex;
    width: fit-content;
    padding: 3px;
    gap: 3px;
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
  }
  button {
    min-height: var(--tap); /* the whole pill is a touch target */
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  button.on {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
</style>
