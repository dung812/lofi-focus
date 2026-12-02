<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IPlay from '~icons/lucide/play';
  import INext from '~icons/lucide/arrow-right';
  import IMore from '~icons/lucide/ellipsis';
  import { checklistProgress } from '$core/checklistLogic';
  import { dueState, formatDue } from '$core/dueLogic';
  import { nextStatus } from '$core/boardLogic';
  import { tagsOf } from '$core/tagLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { focusOn, moveTo } from './actions';
  import type { Dnd } from './dnd.svelte';
  import { workspace } from './state.svelte';

  let { task, dnd, onmenu }: { task: TaskRec; dnd: Dnd; onmenu: (id: string) => void } = $props();

  const tags = $derived(tagsOf(task.id, { [task.id]: task.tagIds }, data.tagById));
  const progress = $derived(checklistProgress(data.itemsOf(task.id), task.kind, today.key));
  const totals = $derived(data.totals[task.id]);
  const next = $derived(nextStatus(task.status));
  const picked = $derived(workspace.selected.includes(task.id));
  const current = $derived(workspace.selectedId === task.id);

  function open() {
    if (workspace.selectMode) workspace.toggleSelected(task.id);
    else workspace.openDetail(task.id);
  }
</script>

<li
  class="card"
  class:current
  class:picked
  class:selmode={workspace.selectMode}
  class:lifted={dnd.dragId === task.id}
  class:landed={dnd.dropped === task.id}
  data-task={task.id}
  data-drag-id={task.id}
>
  <span class="bar p{task.priority}" aria-hidden="true"></span>
  {#if workspace.selectMode}
    <button
      type="button"
      class="sel"
      data-nodrag
      aria-pressed={picked}
      aria-label={t('ws.select.one', { title: task.title })}
      onclick={() => workspace.toggleSelected(task.id)}
    >
      <span class="box" class:on={picked}>
        {#if picked}<Icon icon={ICheck} size={14} />{/if}
      </span>
    </button>
  {/if}
  <button
    type="button"
    class="open"
    aria-current={current ? 'true' : undefined}
    aria-label="{t('ws.open')}: {task.title}"
    onclick={open}
  >
    <span class="title" class:done={task.status === 'done'}>{task.title}</span>
    {#if task.dueDate || progress[1] > 0 || (totals && totals.totalCount > 0) || tags.length}
      <span class="meta">
        {#if task.dueDate}
          <span class="due {task.status === 'done' ? '' : dueState(task.dueDate, today.key)}">
            {formatDue(task.dueDate, today.key, t)}
          </span>
        {/if}
        {#if progress[1] > 0}<span class:full={progress[0] === progress[1]}>
            {progress[0]}/{progress[1]}
          </span>{/if}
        {#if totals && totals.totalCount > 0}<span>{t('ws.sessions', { n: totals.totalCount })}</span>{/if}
        {#each tags.slice(0, 2) as tg (tg.id)}
          <span class="tag" style:--tag={tg.color}>{tg.name}</span>
        {/each}
        {#if tags.length > 2}<span>+{tags.length - 2}</span>{/if}
      </span>
    {/if}
  </button>
  <div class="acts">
    {#if task.status !== 'done'}
      <button
        type="button"
        class="act quick"
        data-nodrag
        title={t('todo.startFocus')}
        aria-label="{t('todo.startFocus')}: {task.title}"
        onclick={() => focusOn(task.id)}
      >
        <Icon icon={IPlay} size={16} />
      </button>
    {/if}
    {#if next}
      <button
        type="button"
        class="act quick"
        class:finish={next === 'done'}
        data-nodrag
        title={t('ws.board.next', { column: t(`status.${next}`) })}
        aria-label="{t('ws.board.next', { column: t(`status.${next}`) })}: {task.title}"
        onclick={() => moveTo(task.id, next)}
      >
        <Icon icon={next === 'done' ? ICheck : INext} size={16} />
      </button>
    {/if}
    <button
      type="button"
      class="act"
      data-nodrag
      title={t('ws.board.menu')}
      aria-label="{t('ws.board.menu')}: {task.title}"
      onclick={() => onmenu(task.id)}
    >
      <Icon icon={IMore} size={16} />
    </button>
  </div>
</li>

<style>
  .card {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr;
    list-style: none;
    margin-bottom: var(--s-2);
    padding-left: var(--prio-bar);
    border-radius: var(--r-md);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    user-select: none;
    -webkit-touch-callout: none;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .card.current {
    border-color: var(--c-accent);
  }
  .card.picked {
    border-color: var(--c-accent);
    background: var(--c-accent-soft);
  }
  .card.lifted {
    opacity: 0.28;
  }
  .card.landed {
    animation: land var(--dur-slow) var(--ease-out);
  }
  @keyframes land {
    0% {
      transform: scale(0.94);
    }
    60% {
      transform: scale(1.02);
    }
    100% {
      transform: scale(1);
    }
  }
  .bar {
    position: absolute;
    left: 0;
    top: var(--s-3);
    width: var(--prio-bar);
    height: var(--s-5);
    border-radius: 0 var(--r-pill) var(--r-pill) 0;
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
  .sel {
    display: grid;
    place-items: center;
    width: var(--tap);
    min-height: var(--tap);
  }
  .box {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px solid var(--c-text-dim);
    color: var(--c-accent-ink);
  }
  .box.on {
    background: var(--c-accent);
    border-color: var(--c-accent);
  }
  .open {
    grid-column: 1 / -1;
    display: grid;
    gap: var(--s-1);
    min-height: var(--tap);
    padding: var(--s-3) var(--s-3) var(--s-1);
    text-align: left;
    cursor: grab;
  }
  .card.selmode .open {
    grid-column: 2;
  }
  .title {
    font-size: var(--fs-md);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .title.done {
    color: var(--c-text-dim);
    text-decoration: line-through;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-1) var(--s-2);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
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
    padding: 0 var(--s-2);
    border-radius: var(--r-pill);
    color: var(--tag);
    border: 1px solid color-mix(in srgb, var(--tag) 40%, transparent);
    background: color-mix(in srgb, var(--tag) 13%, transparent);
  }
  .acts {
    grid-column: 1 / -1;
    display: flex;
    justify-content: flex-end;
  }
  .act {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .act.finish {
    color: var(--c-ok);
  }
  /* Phone: only ⋯ (its menu has focus, next column and every column), in the top corner, so a card is one block of text */
  :global(html[data-layout='phone']) .card {
    grid-template-columns: auto 1fr auto;
  }
  :global(html[data-layout='phone']) .open {
    grid-column: 1 / 3;
    padding-bottom: var(--s-3);
  }
  :global(html[data-layout='phone']) .card.selmode .open {
    grid-column: 2;
  }
  :global(html[data-layout='phone']) .acts {
    grid-column: 3;
    grid-row: 1;
    align-self: start;
  }
  :global(html[data-layout='phone']) .act.quick {
    display: none;
  }
</style>
