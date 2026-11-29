<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IPlay from '~icons/lucide/timer';
  import IMore from '~icons/lucide/ellipsis';
  import { checklistProgress } from '$core/checklistLogic';
  import { describeWeekdays, formatMinutes } from '$core/dates';
  import { dueState, formatDue } from '$core/dueLogic';
  import { canArchive } from '$core/archiveLogic';
  import { isDoneToday } from '$core/taskLogic';
  import { tagsOf } from '$core/tagLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { todoUi } from './todo.svelte';

  let { task, archived = false }: { task: TaskRec; archived?: boolean } = $props();

  let menu = $state(false);
  const done = $derived(isDoneToday(task, data.todayChecks));
  const tags = $derived(tagsOf(task.id, { [task.id]: task.tagIds }, data.tagById));
  const items = $derived(data.itemsOf(task.id));
  const progress = $derived(checklistProgress(items, task.kind, today.key));
  const totals = $derived(data.totals[task.id]);
  const due = $derived(task.dueDate && task.kind === 'seasonal' ? task.dueDate : null);
  const fmt = (sec: number) => formatMinutes(Math.max(1, Math.round(sec / 60)), t);

  function remove() {
    const undo = data.deleteTask(task.id);
    todoUi.notify(t('todo.deleted', { title: task.title }), undo);
    menu = false;
  }
  function archive() {
    data.archive(task.id);
    todoUi.notify(t('todo.archived', { title: task.title }), () => data.unarchive(task.id));
    menu = false;
  }
  function reuse() {
    data.reuse(task.id);
    todoUi.notify(t('todo.reused', { title: task.title }));
    menu = false;
  }
</script>

<li class="row" class:done data-task={task.id}>
  <div class="main">
    {#if !archived}
      <button
        type="button"
        class="check"
        class:on={done}
        aria-pressed={done}
        aria-label={done
          ? t('todo.markOpen', { title: task.title })
          : t('todo.markDone', { title: task.title })}
        onclick={() => data.toggleDone(task.id)}
      >
        <span class="box" class:on={done}>
          {#if done}<Icon icon={ICheck} size={16} />{/if}
        </span>
      </button>
    {/if}

    <button
      type="button"
      class="body"
      onclick={() => (todoUi.editing = task.id)}
      aria-label="{t('todo.edit')}: {task.title}"
    >
      <span class="title">{task.title}</span>
      <span class="meta">
        {#if task.priority === 2}<span class="prio" title={t('todo.priority.2')}>!</span>{/if}
        {#if task.kind === 'daily'}<span>{describeWeekdays(task.weekdays, t)}</span>{/if}
        {#if due}<span class="due {dueState(due, today.key)}">{formatDue(due, today.key, t)}</span>{/if}
        {#if progress[1] > 0}<span>
            {t('todo.checklist', { done: progress[0], total: progress[1] })}
          </span>{/if}
        {#each tags as tg (tg.id)}
          <span class="tag"><span class="dot" style:background={tg.color}></span>{tg.name}</span>
        {/each}
      </span>
      {#if totals && totals.totalCount > 0}
        <span class="meta sess">
          {#if totals.todayCount > 0}
            <span>
              {t('todo.sessionsToday')}: {t('todo.sessions', {
                count: totals.todayCount,
                time: fmt(totals.todaySec),
              })}
            </span>
          {/if}
          <span>
            {t('todo.sessionsTotal')}: {t('todo.sessions', {
              count: totals.totalCount,
              time: fmt(totals.totalSec),
            })}
          </span>
        </span>
      {/if}
    </button>

    {#if !archived && !done}
      <button
        type="button"
        class="act"
        aria-label="{t('todo.startFocus')}: {task.title}"
        title={t('todo.startFocus')}
        onclick={() => todoUi.startFocus(task.id)}
      >
        <Icon icon={IPlay} size={20} />
      </button>
    {/if}
    <button
      type="button"
      class="act"
      aria-expanded={menu}
      aria-label="{t('todo.more')}: {task.title}"
      onclick={() => (menu = !menu)}
    >
      <Icon icon={IMore} size={20} />
    </button>
  </div>

  {#if menu}
    <div class="menu">
      {#if archived}
        <button type="button" onclick={reuse}>{t('todo.reuse')}</button>
        <button type="button" onclick={() => data.unarchive(task.id)}>{t('todo.unarchive')}</button>
      {:else}
        <button type="button" onclick={() => (todoUi.editing = task.id)}>{t('todo.edit')}</button>
        {#if canArchive(task)}
          <button type="button" onclick={archive}>{t('todo.archive')}</button>
        {/if}
      {/if}
      <button type="button" class="danger" onclick={remove}>{t('todo.delete')}</button>
    </div>
  {/if}
</li>

<style>
  .row {
    list-style: none;
    border-bottom: 1px solid var(--c-border);
  }
  .main {
    display: flex;
    align-items: center;
    gap: var(--s-1);
    min-height: calc(var(--tap) + var(--s-3));
  }
  .check {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
  }
  .box {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 7px;
    border: 2px solid var(--c-text-dim);
    color: var(--c-accent-ink);
  }
  .box.on {
    background: var(--c-accent);
    border-color: var(--c-accent);
  }
  .body {
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    display: grid;
    gap: 2px;
    padding: var(--s-2) 0;
    text-align: left;
  }
  .title {
    font-size: var(--fs-md);
    overflow-wrap: anywhere;
  }
  .row.done .title {
    color: var(--c-text-dim);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-1) var(--s-3);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .sess {
    font-variant-numeric: tabular-nums;
  }
  .prio {
    color: var(--c-accent);
    font-weight: 700;
  }
  .due.overdue {
    color: var(--c-danger);
  }
  .due.today {
    color: var(--c-accent);
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .act {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .menu {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding: 0 0 var(--s-3) var(--tap);
  }
  .menu button {
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .menu .danger {
    color: var(--c-danger);
  }
</style>
