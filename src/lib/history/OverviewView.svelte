<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import IPrev from '~icons/lucide/chevron-left';
  import INext from '~icons/lucide/chevron-right';
  import { weekdayShortKey } from '$core/dates';
  import { formatDuration, type PeriodKind } from '$core/stats';
  import { overview } from '$core/statsExtra';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import BarChart, { type BarItem } from './BarChart.svelte';

  let kind = $state<PeriodKind>('week');
  let offset = $state(0);

  // `today.key` makes this re-run after midnight
  const now = $derived.by(() => {
    void today.key;
    return new Date();
  });
  const o = $derived(overview(data.sessionRows, data.taskTags, kind, offset, now));
  const fmt = (min: number) => formatDuration(min, t);

  const items = $derived<BarItem[]>(
    o.bars.map((b) => ({
      key: b.key,
      label: kind === 'week' ? t(weekdayShortKey(b.weekday)) : b.label,
      value: b.minutes,
      title: `${b.key}: ${fmt(b.minutes)}`,
      highlight: b.isToday,
    })),
  );
  const tagMax = $derived(Math.max(1, ...o.tags.map((s) => s.minutes)));
  const topMax = $derived(Math.max(1, ...o.tops.map((s) => s.minutes)));

  const deltaText = $derived(
    o.delta === null ? t('stats.noPrev') : t('stats.vsPrev', { sign: o.delta > 0 ? '+' : '', pct: o.delta }),
  );

  function tagName(id: string | null, kindOf: 'tag' | 'untagged' | 'none'): string {
    if (kindOf === 'untagged') return t('stats.untagged');
    if (kindOf === 'none') return t('stats.noTask');
    return (id && data.tagById[id]?.name) || '—';
  }
</script>

<div class="tiles">
  <div class="tile" data-testid="tile-today">
    <span class="cap">{t('stats.today')}</span>
    <span class="big">{fmt(o.today.minutes)}</span>
    <span class="sub">{t('stats.sessionsCount', { n: o.today.count })}</span>
  </div>
  <div class="tile" data-testid="tile-streak">
    <span class="cap">{t('stats.streak')}</span>
    <span class="big">{t('stats.streakDays', { n: o.streak })}</span>
  </div>
  <div class="tile" data-testid="tile-total">
    <span class="cap">{t('stats.total')}</span>
    <span class="big">{fmt(o.total.minutes)}</span>
    <span class="sub">{t('stats.sessionsCount', { n: o.total.count })}</span>
  </div>
</div>

<section class="card">
  <div class="head">
    <Segmented
      label={t('stats.periodKind')}
      value={kind}
      options={[
        { value: 'week', label: t('stats.period.week') },
        { value: 'month', label: t('stats.period.month') },
      ]}
      onchange={(k) => {
        kind = k;
        offset = 0;
      }}
    />
    <div class="nav">
      <button type="button" class="arrow" aria-label={t('stats.prev')} onclick={() => offset--}>
        <Icon icon={IPrev} size={20} />
      </button>
      <button
        type="button"
        class="arrow"
        aria-label={t('stats.next')}
        disabled={offset >= 0}
        onclick={() => offset++}
      >
        <Icon icon={INext} size={20} />
      </button>
    </div>
  </div>

  <p class="period" data-testid="period-label">
    {t(o.period.labelKey, o.period.labelParams)} <span class="range">· {o.period.range}</span>
  </p>
  <p class="total" data-testid="period-total">{fmt(o.cur.minutes)}</p>
  <p class="meta">
    <span>{t('stats.sessionsCount', { n: o.cur.count })}</span>
    <span
      class="delta"
      class:up={(o.delta ?? 0) > 0}
      class:down={(o.delta ?? 0) < 0}
      data-testid="period-delta"
    >
      {deltaText}
    </span>
  </p>

  <BarChart {items} label={t('stats.chart')} labelEvery={kind === 'week' ? 1 : 5} />
  {#if o.cur.count === 0}<p class="empty">{t('stats.empty')}</p>{/if}
</section>

{#if o.tags.length > 0}
  <section class="block">
    <h3>{t('stats.byTag')}</h3>
    <ul class="rows" data-testid="by-tag">
      {#each o.tags as s (s.kind + (s.id ?? ''))}
        <li>
          <span class="name">
            {#if s.kind === 'tag' && s.id && data.tagById[s.id]}
              <span class="dot" style:background={data.tagById[s.id]!.color}></span>
            {/if}
            {tagName(s.id, s.kind)}
          </span>
          <span class="val">{fmt(s.minutes)}</span>
          <span class="share" aria-hidden="true">
            <span style:transform="scaleX({s.minutes / tagMax})"></span>
          </span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if o.tops.length > 0}
  <section class="block">
    <h3>{t('stats.topTasks')}</h3>
    <ul class="rows" data-testid="top-tasks">
      {#each o.tops as s (s.taskId)}
        <li>
          <span class="name">{data.taskTitle(s.taskId) ?? '—'}</span>
          <span class="val">{fmt(s.minutes)} · {t('stats.sessionsCount', { n: s.count })}</span>
          <span class="share" aria-hidden="true">
            <span style:transform="scaleX({s.minutes / topMax})"></span>
          </span>
        </li>
      {/each}
    </ul>
  </section>
{/if}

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
  .sub {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .card {
    display: grid;
    gap: var(--s-2);
    margin-top: var(--s-4);
    padding: var(--s-4);
    border-radius: var(--r-lg);
    border: 1px solid var(--c-border);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-2);
    flex-wrap: wrap;
  }
  .nav {
    display: flex;
    gap: var(--s-1);
  }
  .arrow {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    background: var(--c-surface-raised);
  }
  .period {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .range {
    font-variant-numeric: tabular-nums;
  }
  .total {
    font-family: var(--font-display);
    font-size: var(--fs-xl);
    font-weight: 600;
    line-height: 1.1;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-1) var(--s-4);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    margin-bottom: var(--s-2);
  }
  .delta.up {
    color: var(--c-break-short);
  }
  .delta.down {
    color: var(--c-danger);
  }
  .empty {
    text-align: center;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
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
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--s-3);
  }
  .rows li {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px var(--s-3);
    align-items: baseline;
  }
  .name {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .val {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-variant-numeric: tabular-nums;
  }
  .share {
    grid-column: 1 / -1;
    height: 4px;
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    overflow: hidden;
  }
  .share span {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left center;
    transition: transform var(--dur-slow) var(--ease-out);
  }
</style>
