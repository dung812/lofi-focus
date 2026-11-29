<script lang="ts">
  let {
    checked,
    label,
    hint,
    disabled = false,
    onchange,
  }: {
    checked: boolean;
    label: string;
    hint?: string;
    disabled?: boolean;
    onchange: (v: boolean) => void;
  } = $props();
</script>

<label class="row" class:disabled>
  <span class="text">
    <span class="label">{label}</span>
    {#if hint}<span class="hint">{hint}</span>{/if}
  </span>
  <input
    type="checkbox"
    role="switch"
    {checked}
    {disabled}
    onchange={(e) => onchange(e.currentTarget.checked)}
  />
  <span class="track" aria-hidden="true"><span class="thumb"></span></span>
</label>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    cursor: pointer;
  }
  .row.disabled {
    cursor: default;
    opacity: 0.55;
  }
  .text {
    flex: 1;
    display: grid;
    gap: 2px;
  }
  .label {
    font-size: var(--fs-md);
  }
  .hint {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  .track {
    flex: none;
    width: 46px;
    height: 28px;
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    padding: 2px;
    transition: background var(--dur-base) var(--ease-out);
  }
  .thumb {
    display: block;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--c-text);
    transition: transform var(--dur-base) var(--ease-out);
  }
  input:checked + .track {
    background: var(--c-accent);
  }
  input:checked + .track .thumb {
    transform: translateX(18px);
    background: var(--c-accent-ink);
  }
  input:focus-visible + .track {
    outline: 2px solid var(--c-focus);
    outline-offset: 2px;
  }
</style>
