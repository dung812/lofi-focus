<script lang="ts">
  import { formatDuration } from '$core/stats';
  import {
    activeDays,
    avgMinutesPerActiveDay,
    heatmap,
    hourDistribution,
    longestStreak,
  } from '$core/statsExtra';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import BarChart, { type BarItem } from './BarChart.svelte';

  const now = $derived.by(() => {
    void today.key;
    return new Date();
  });
  const rows = $derived(data.sessionRows);
  const fmt = (min: number) => formatDuration(min, t);

  const map = $derived(heatmap(rows, now));
  const hours = $derived<BarItem[]>(
    hourDistribution(rows).map((m, h) => ({
      key: String(h),
      label: String(h),
      value: m,
      title: `${h}:00 — ${fmt(m)}`,
    })),
  );
</script>

<div class="tiles">
  <div class="tile" data-testid="tile-longest">
    <span class="cap">{t('stats.longestStreak')}</span>
    <span class="big">{t('stats.streakDays', { n: longestStreak(rows) })}</span>
  </div>
  <div class="tile" data-testid="tile-avg">
    <span class="cap">{t('stats.avgDay')}</span>
    <span class="big">{fmt(avgMinutesPerActiveDay(rows))}</span>
  </div>
  <div class="tile" data-testid="tile-active">
    <span class="cap">{t('stats.activeDays')}</span>
    <span class="big">{activeDays(rows)}</span>
  </div>
</div>

<section class="block">
  <h3>{t('stats.heatmap')}</h3>
  <div class="heat" role="img" aria-label={t('stats.heatmap')} data-testid="heatmap">
    {#each map as col, w (w)}
      <div class="col">
        {#each col as c (c.key)}
          <span
            class="cell lv{c.level}"
            class:future={c.future}
            data-date={c.key}
            data-minutes={c.minutes}
            title={t('stats.cell', { date: c.key, time: fmt(c.minutes) })}
          ></span>
        {/each}
      </div>
    {/each}
  </div>
</section>

<section class="block">
  <h3>{t('stats.hours')}</h3>
  <BarChart items={hours} label={t('stats.hours')} labelEvery={3} />
</section>

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--s-2);
  }
  .tile {
    display: grid;
    gap: 2px;
    align-content: start;
    padding: var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    min-width: 0;
  }
  .cap {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .big {
    font-family: var(--font-display);
    font-size: var(--fs-md);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .block {
    margin-top: var(--s-5);
  }
  h3 {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
    margin-bottom: var(--s-2);
  }
  .heat {
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    gap: 3px;
  }
  .col {
    display: grid;
    gap: 3px;
  }
  .cell {
    display: block;
    aspect-ratio: 1;
    border-radius: 3px;
    background: var(--c-surface-raised);
  }
  .cell.lv1 {
    background: color-mix(in srgb, var(--c-accent) 28%, transparent);
  }
  .cell.lv2 {
    background: color-mix(in srgb, var(--c-accent) 50%, transparent);
  }
  .cell.lv3 {
    background: color-mix(in srgb, var(--c-accent) 75%, transparent);
  }
  .cell.lv4 {
    background: var(--c-accent);
  }
  .cell.future {
    opacity: 0.25;
  }
</style>
