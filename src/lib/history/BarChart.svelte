<script lang="ts" module>
  export interface BarItem {
    key: string;
    label: string;
    value: number;
    title: string;
    highlight?: boolean;
  }
</script>

<script lang="ts">
  /**
   * A light SVG bar chart (no chart library). Each bar is a full-height rect scaled with `transform` (so changes
   * animate with transform only); labels are thinned with `labelEvery`. Every bar carries a <title> for hover / touch.
   */

  let { items, label, labelEvery = 1 }: { items: BarItem[]; label: string; labelEvery?: number } = $props();

  const W = 300;
  const H = 100;
  const LABEL = 16;
  const max = $derived(Math.max(30, ...items.map((i) => i.value)));
  const step = $derived(W / Math.max(1, items.length));
  const barW = $derived(Math.max(2, step * 0.62));
</script>

<svg class="chart" viewBox="0 0 {W} {H + LABEL}" role="img" aria-label={label}>
  {#each items as it, i (it.key)}
    {@const x = i * step + (step - barW) / 2}
    <g data-key={it.key} data-value={it.value}>
      <title>{it.title}</title>
      <rect class="track" {x} y="0" width={barW} height={H} rx="3" />
      <rect
        class="bar"
        class:hl={it.highlight}
        {x}
        y="0"
        width={barW}
        height={H}
        rx="3"
        style:transform="scaleY({it.value > 0 ? Math.max(0.04, it.value / max) : 0})"
      />
      {#if i % labelEvery === 0}
        <text class="lab" x={x + barW / 2} y={H + 12} text-anchor="middle">{it.label}</text>
      {/if}
    </g>
  {/each}
</svg>

<style>
  .chart {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .track {
    fill: var(--c-surface-raised);
  }
  .bar {
    fill: var(--c-text-dim);
    transform-box: fill-box;
    transform-origin: bottom;
    transition: transform var(--dur-slow) var(--ease-out);
  }
  .bar.hl {
    fill: var(--c-accent);
  }
  .lab {
    font-size: 9px;
    fill: var(--c-text-dim);
  }
</style>
