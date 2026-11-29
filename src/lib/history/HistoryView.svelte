<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ITrash from '~icons/lucide/trash-2';
  import { formatClock, formatMinutes } from '$core/dates';
  import { formatLongDate } from '$core/dueLogic';
  import { groupByDay } from '$core/sessionLogic';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { todoUi } from '../todo/todo.svelte';

  const DAYS_PER_PAGE = 14;
  let shown = $state(DAYS_PER_PAGE);

  const groups = $derived(groupByDay(data.sessions));
  const visible = $derived(groups.slice(0, shown));
  const mins = (sec: number) => formatMinutes(Math.max(1, Math.round(sec / 60)), t);

  function remove(id: string, startedAt: number) {
    const undo = data.deleteSession(id);
    todoUi.notify(t('history.deleted') + ` (${formatClock(startedAt)})`, undo);
  }
</script>

{#if groups.length === 0}
  <p class="empty">{t('history.empty')}</p>
{:else}
  {#each visible as g (g.day)}
    <section class="day" data-day={g.day}>
      <h3>
        <span>{formatLongDate(g.day, t)}</span>
        <span class="tot">
          {t('history.dayTotal', {
            count: g.sessions.length,
            time: mins(g.sessions.reduce((s, x) => s + x.durationSec, 0)),
          })}
        </span>
      </h3>
      <ul>
        {#each g.sessions as s (s.id)}
          <li data-session={s.id}>
            <span class="time">{formatClock(s.startedAt)} – {formatClock(s.endedAt)}</span>
            <span class="what">
              <span class="task">{data.taskTitle(s.taskId) ?? t('history.free')}</span>
              <span class="dur">{mins(s.durationSec)}</span>
            </span>
            <button
              type="button"
              class="del"
              aria-label={t('history.delete', { time: formatClock(s.startedAt) })}
              onclick={() => remove(s.id, s.startedAt)}
            >
              <Icon icon={ITrash} size={18} />
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  {#if groups.length > shown}
    <button type="button" class="more" onclick={() => (shown += DAYS_PER_PAGE)}>{t('history.more')}</button>
  {/if}
{/if}

<style>
  .empty {
    padding: var(--s-5) 0;
    text-align: center;
    color: var(--c-text-dim);
  }
  .day {
    margin-bottom: var(--s-4);
  }
  h3 {
    display: flex;
    justify-content: space-between;
    gap: var(--s-3);
    flex-wrap: wrap;
    font-size: var(--fs-sm);
    font-weight: 600;
    padding-bottom: var(--s-1);
    border-bottom: 1px solid var(--c-border);
  }
  .tot {
    font-weight: 400;
    color: var(--c-text-dim);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    border-bottom: 1px solid var(--c-border);
  }
  .time {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-variant-numeric: tabular-nums;
  }
  .what {
    display: grid;
    min-width: 0;
  }
  .task {
    overflow-wrap: anywhere;
  }
  .dur {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .del {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .more {
    width: 100%;
    min-height: var(--tap);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
</style>
