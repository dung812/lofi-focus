<script lang="ts">
  /**
   * Native `<input type="range">` (keyboard, screen readers and touch for free) with a custom track.
   * The element is ≥ var(--tap) tall so the whole row is a comfortable hit area; vertical swipes still scroll the
   * list (`touch-action: pan-y`), horizontal drags move the thumb.
   */
  let {
    value,
    label,
    valueText,
    onchange,
    active = false,
  }: {
    value: number;
    label: string;
    /** Spoken / displayed value, e.g. "40%". */
    valueText: string;
    onchange: (v: number) => void;
    active?: boolean;
  } = $props();
</script>

<input
  class="range"
  class:active
  type="range"
  min="0"
  max="100"
  step="1"
  {value}
  aria-label={label}
  aria-valuetext={valueText}
  style:--p="{value}%"
  oninput={(e) => onchange(e.currentTarget.valueAsNumber)}
/>

<style>
  .range {
    --track-h: 6px;
    --thumb: 22px;
    appearance: none;
    -webkit-appearance: none;
    display: block;
    width: 100%;
    height: var(--tap);
    margin: 0;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: pan-y;
    -webkit-tap-highlight-color: transparent;
  }
  @media (pointer: coarse) {
    .range {
      --thumb: 26px;
    }
  }
  .range::-webkit-slider-runnable-track {
    height: var(--track-h);
    border-radius: var(--r-pill);
    background: linear-gradient(
      to right,
      var(--fill, var(--c-text-dim)) var(--p),
      var(--c-surface-raised) var(--p)
    );
  }
  .range::-moz-range-track {
    height: var(--track-h);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
  }
  .range::-moz-range-progress {
    height: var(--track-h);
    border-radius: var(--r-pill);
    background: var(--fill, var(--c-text-dim));
  }
  .range.active {
    --fill: var(--c-accent);
  }
  .range::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: var(--thumb);
    height: var(--thumb);
    margin-top: calc((var(--track-h) - var(--thumb)) / 2);
    border-radius: 50%;
    border: 0;
    background: var(--c-text);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.5);
  }
  .range::-moz-range-thumb {
    width: var(--thumb);
    height: var(--thumb);
    border-radius: 50%;
    border: 0;
    background: var(--c-text);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.5);
  }
  .range.active::-webkit-slider-thumb {
    background: var(--c-accent);
  }
  .range.active::-moz-range-thumb {
    background: var(--c-accent);
  }
  .range:focus-visible {
    outline: none;
  }
  .range:focus-visible::-webkit-slider-thumb {
    outline: 2px solid var(--c-focus);
    outline-offset: 3px;
  }
  .range:focus-visible::-moz-range-thumb {
    outline: 2px solid var(--c-focus);
    outline-offset: 3px;
  }
</style>
