<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IPlay from '~icons/lucide/play';
  import IGrip from '~icons/lucide/grip-vertical';
  import IReuse from '~icons/lucide/copy-plus';
  import IRestore from '~icons/lucide/archive-restore';
  import ITrash from '~icons/lucide/trash-2';
  import { checklistProgress } from '$core/checklistLogic';
  import { describeWeekdays } from '$core/dates';
  import { dueState, formatDue } from '$core/dueLogic';
  import { isDoneToday } from '$core/taskLogic';
  import { tagsOf } from '$core/tagLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import { focusOn } from './actions';
  import type { Dnd } from './dnd.svelte';
  import { workspace } from './state.svelte';

  let {
    task,
    dnd = null,
    draggable = false,
    showStatus = false,
    archived = false,
    onkeymove,
  }: {
    task: TaskRec;
    dnd?: Dnd | null;
    draggable?: boolean;
    /** show the column of a seasonal task (views that mix columns) */
    showStatus?: boolean;
    archived?: boolean;
    /** keyboard reorder from the drag handle (Arrow up / down) */
    onkeymove?: (id: string, delta: 1 | -1) => void;
  } = $props();

  const done = $derived(isDoneToday(task, data.todayChecks));
  const tags = $derived(tagsOf(task.id, { [task.id]: task.tagIds }, data.tagById));
  const progress = $derived(checklistProgress(data.itemsOf(task.id), task.kind, today.key));
  const totals = $derived(data.totals[task.id]);
  const due = $derived(task.dueDate && task.kind === 'seasonal' ? task.dueDate : null);
  const picked = $derived(workspace.selected.includes(task.id));
  const current = $derived(workspace.selectedId === task.id);

  function open() {
    if (workspace.selectMode) workspace.toggleSelected(task.id);
    else workspace.openDetail(task.id);
  }
  function reuse() {
    data.reuse(task.id);
    todoUi.notify(t('todo.reused', { title: task.title }));
  }
  function remove() {
    const undo = data.deleteTask(task.id);
    todoUi.notify(t('todo.deleted', { title: task.title }), undo);
  }
</script>

<li
  class="row"
  class:done
  class:current
  class:picked
  class:lifted={dnd?.dragId === task.id}
  class:landed={dnd?.dropped === task.id}
  data-task={task.id}
  data-drag-id={archived ? undefined : task.id}
  data-handle-only
>
  <span class="bar p{task.priority}" aria-hidden="true"></span>
  {#if workspace.selectMode && !archived}
    <button
      type="button"
      class="tick"
      data-nodrag
      aria-pressed={picked}
      aria-label={t('ws.select.one', { title: task.title })}
      onclick={() => workspace.toggleSelected(task.id)}
    >
      <span class="box sq" class:on={picked}>
        {#if picked}<Icon icon={ICheck} size={16} />{/if}
      </span>
    </button>
  {:else if !archived}
    <button
      type="button"
      class="tick"
      data-nodrag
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
    aria-current={current ? 'true' : undefined}
    aria-label="{t('ws.open')}: {task.title}"
    onclick={archived ? undefined : open}
    disabled={archived}
  >
    <span class="title">{task.title}</span>
    <span class="meta">
      {#if showStatus && task.kind === 'seasonal'}
        <span class="status s-{task.status}">{t(`status.${task.status}`)}</span>
      {/if}
      {#if task.priority === 2}<span class="prio">{t('todo.priority.2')}</span>{/if}
      {#if task.kind === 'daily'}<span>{describeWeekdays(task.weekdays, t)}</span>{/if}
      {#if due}<span class="due {dueState(due, today.key)}">{formatDue(due, today.key, t)}</span>{/if}
      {#if progress[1] > 0}
        <span class:full={progress[0] === progress[1]}>
          {t('todo.checklist', { done: progress[0], total: progress[1] })}
        </span>
      {/if}
      {#if totals && totals.totalCount > 0}<span>{t('ws.sessions', { n: totals.totalCount })}</span>{/if}
      {#each tags.slice(0, 3) as tg (tg.id)}
        <span class="tag"><span class="dot" style:background={tg.color}></span>{tg.name}</span>
      {/each}
      {#if tags.length > 3}<span>+{tags.length - 3}</span>{/if}
    </span>
  </button>

  {#if archived}
    <button
      type="button"
      class="act"
      title={t('todo.reuse')}
      aria-label="{t('todo.reuse')}: {task.title}"
      onclick={reuse}
    >
      <Icon icon={IReuse} size={20} />
    </button>
    <button
      type="button"
      class="act"
      title={t('todo.unarchive')}
      aria-label="{t('todo.unarchive')}: {task.title}"
      onclick={() => data.unarchive(task.id)}
    >
      <Icon icon={IRestore} size={20} />
    </button>
    <button
      type="button"
      class="act danger"
      title={t('todo.delete')}
      aria-label="{t('todo.delete')}: {task.title}"
      onclick={remove}
    >
      <Icon icon={ITrash} size={20} />
    </button>
  {:else}
    {#if !done}
      <button
        type="button"
        class="act"
        data-nodrag
        title={t('todo.startFocus')}
        aria-label="{t('todo.startFocus')}: {task.title}"
        onclick={() => focusOn(task.id)}
      >
        <Icon icon={IPlay} size={18} />
      </button>
    {/if}
    {#if draggable}
      <button
        type="button"
        class="act grip"
        data-drag-handle
        title={t('ws.drag.hint')}
        aria-label={t('ws.drag.handle', { title: task.title })}
        onkeydown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            onkeymove?.(task.id, e.key === 'ArrowUp' ? -1 : 1);
          }
        }}
      >
        <Icon icon={IGrip} size={18} />
      </button>
    {/if}
  {/if}
</li>

<style>
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s-1);
    min-height: calc(var(--tap) + var(--s-3));
    padding: 0 var(--s-1) 0 calc(var(--prio-bar) + var(--s-1));
    margin-bottom: var(--s-2);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    border: 1px solid transparent;
    list-style: none;
    transition: opacity var(--dur-fast) var(--ease-out);
    -webkit-touch-callout: none;
  }
  .row.current {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .row.picked {
    border-color: var(--c-accent);
  }
  .row.lifted {
    opacity: 0.3;
  }
  .row.landed {
    animation: land var(--dur-slow) var(--ease-out);
  }
  @keyframes land {
    from {
      transform: scale(0.96);
    }
    to {
      transform: scale(1);
    }
  }
  .bar {
    position: absolute;
    left: 0;
    top: var(--s-2);
    bottom: var(--s-2);
    width: var(--prio-bar);
    border-radius: var(--r-pill);
  }
  .bar.p2 {
    background: var(--c-prio-2);
  }
  .bar.p1 {
    background: var(--c-prio-1);
  }
  .bar.p0 {
    background: var(--c-prio-0);
  }
  .tick,
  .act {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .act.danger {
    color: var(--c-danger);
  }
  .grip {
    cursor: grab;
    touch-action: none;
  }
  .box {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid var(--c-text-dim);
    color: var(--c-accent-ink);
  }
  .box.sq {
    border-radius: 7px;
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
    padding: var(--s-2) var(--s-1);
    text-align: left;
    user-select: none;
  }
  .body:disabled {
    opacity: 1;
    cursor: default;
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
  .prio {
    color: var(--c-prio-2);
    font-weight: 600;
  }
  .status::before {
    content: '';
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  .s-backlog {
    color: var(--c-status-backlog);
  }
  .s-todo {
    color: var(--c-status-todo);
  }
  .s-doing {
    color: var(--c-status-doing);
  }
  .s-done {
    color: var(--c-status-done);
  }
  .full {
    color: var(--c-ok);
  }
  .due.overdue {
    color: var(--c-danger);
  }
  .due.today {
    color: var(--c-prio-1);
  }
  .due.soon {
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
</style>
