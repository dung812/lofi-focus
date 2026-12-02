<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IPlus from '~icons/lucide/plus';
  import IArchive from '~icons/lucide/archive';
  import {
    boardColumns,
    boardGeometry,
    nextStatus,
    offsetForColumn,
    type BoardColumn,
  } from '$core/boardLogic';
  import { activeTasks } from '$core/todoView';
  import type { TaskStatus } from '$core/taskLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { createFromText } from '../todo/quickCreate';
  import BoardCard from './BoardCard.svelte';
  import MoveMenu from './MoveMenu.svelte';
  import { archiveAllDone, focusOn, moveTo } from './actions';
  import { Dnd } from './dnd.svelte';
  import { applyDrop } from './ordering';
  import { workspace } from './state.svelte';

  /** Kanban of the seasonal tasks: Backlog | Cần làm | Đang làm | Đã xong. `columns` are filtered (search, tag). */
  let { columns }: { columns: BoardColumn[] } = $props();

  let width = $state(0);
  let scroller: HTMLElement | undefined = $state();
  let root: HTMLElement | undefined = $state();
  let menuFor = $state<string | null>(null);
  let addingTo = $state<TaskStatus | null>(null);
  let draft = $state('');

  // boardGeometry assumes 20 px of padding on each side, which the board window already has
  const geo = $derived(boardGeometry((width || 1) + 40));
  const menuTask = $derived(data.task(menuFor));

  /** the same columns without the search / tag filter, in display order: what a drop reorders */
  function fullColumns(): TaskRec[][] {
    return boardColumns(activeTasks(data.tasks), workspace.sort).map((c) => c.tasks as TaskRec[]);
  }

  const dnd = new Dnd({
    onDrop(id, zone, beforeId, from) {
      const lists = fullColumns();
      const i = columns.findIndex((c) => c.status === zone);
      if (i < 0) return;
      applyDrop(id, beforeId, { status: zone as TaskStatus, list: lists[i]! }, zone === from, lists);
    },
    onHold: (id) => (menuFor = id),
  });

  $effect(() => {
    if (!root) return;
    return dnd.attach(root);
  });

  // phone: one column per page; keep the page in view after a resize / when coming back to the board
  $effect(() => {
    if (!scroller || !geo.paged) return;
    const target = offsetForColumn(workspace.boardColumn, geo, scroller.clientWidth);
    if (Math.abs(scroller.scrollLeft - target) > 2) scroller.scrollLeft = target;
  });

  function onScroll() {
    if (!scroller || !geo.paged) return;
    workspace.boardColumn = Math.min(geo.count - 1, Math.max(0, Math.round(scroller.scrollLeft / geo.step)));
  }

  function showColumn(i: number) {
    workspace.boardColumn = i;
    scroller?.scrollTo({ left: offsetForColumn(i, geo, scroller.clientWidth), behavior: 'smooth' });
  }

  function add(status: TaskStatus) {
    const created = createFromText(draft, { kind: 'seasonal', status });
    if (created) draft = '';
  }
</script>

<div class="board" bind:this={root} bind:clientWidth={width} style:--col-w="{geo.colW}px">
  {#if geo.paged}
    <div class="pages" role="tablist" aria-label={t('ws.board.columns')}>
      {#each columns as col, i (col.status)}
        <button
          type="button"
          role="tab"
          class="page s-{col.status}"
          aria-selected={workspace.boardColumn === i}
          onclick={() => showColumn(i)}
        >
          <span class="dot"></span>{t(col.titleKey)}<span class="n">{col.tasks.length}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="cols" class:paged={geo.paged} data-scroll-x bind:this={scroller} onscroll={onScroll}>
    {#each columns as col (col.status)}
      <section
        class="col s-{col.status}"
        class:target={dnd.dragId !== null && dnd.zone === col.status}
        aria-label={t(col.titleKey)}
      >
        <header class="head">
          <span class="dot" aria-hidden="true"></span>
          <h3>{t(col.titleKey)}</h3>
          <span class="n">{col.tasks.length}</span>
          {#if col.status === 'done' && col.tasks.length > 0}
            <button
              type="button"
              class="icon"
              title={t('ws.board.archiveDone')}
              aria-label={t('ws.board.archiveDone')}
              onclick={() => archiveAllDone(col.tasks.map((x) => x.id))}
            >
              <Icon icon={IArchive} size={18} />
            </button>
          {/if}
          <button
            type="button"
            class="icon"
            aria-expanded={addingTo === col.status}
            title={t('ws.board.addTo', { column: t(col.titleKey) })}
            aria-label={t('ws.board.addTo', { column: t(col.titleKey) })}
            onclick={() => {
              addingTo = addingTo === col.status ? null : col.status;
              draft = '';
            }}
          >
            <Icon icon={IPlus} size={18} />
          </button>
        </header>
        {#if addingTo === col.status}
          <form
            class="adder"
            onsubmit={(e) => {
              e.preventDefault();
              add(col.status);
            }}
          >
            <!-- svelte-ignore a11y_autofocus -->
            <input
              class="input"
              type="text"
              maxlength="200"
              autofocus
              placeholder={t('ws.board.addPlaceholder')}
              aria-label={t('ws.board.addTo', { column: t(col.titleKey) })}
              bind:value={draft}
              onkeydown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  addingTo = null;
                }
              }}
            />
          </form>
        {/if}
        <ul class="cards" data-drop-zone={col.status} data-scroll-y>
          {#each col.tasks as task (task.id)}
            <BoardCard task={task as TaskRec} {dnd} onmenu={(id) => (menuFor = id)} />
          {:else}
            <li class="empty">{t('ws.board.empty')}</li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</div>

{#if menuTask}
  <MoveMenu
    title={menuTask.title}
    current={menuTask.status}
    next={nextStatus(menuTask.status)}
    canFocus={menuTask.status !== 'done'}
    onclose={() => (menuFor = null)}
    onfocus={() => {
      const id = menuTask.id;
      menuFor = null;
      focusOn(id);
    }}
    onpick={(s) => {
      const id = menuTask.id;
      menuFor = null;
      moveTo(id, s);
    }}
  />
{/if}

<style>
  .board {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .pages {
    flex: none;
    display: flex;
    gap: var(--s-1);
    overflow-x: auto;
    padding-bottom: var(--s-2);
    scrollbar-width: none;
  }
  .page {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    white-space: nowrap;
  }
  .page[aria-selected='true'] {
    color: var(--c-text);
    background: var(--c-surface-raised);
    border-color: currentColor;
  }
  .n {
    font-variant-numeric: tabular-nums;
    color: var(--c-text-dim);
    font-size: var(--fs-xs);
  }
  .cols {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: var(--s-3);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    padding-bottom: var(--s-2);
  }
  .cols.paged {
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    /* the next column peeks in at the right edge */
    padding-right: var(--board-peek);
  }
  /* while a card is dragged the board scrolls by itself: snapping would fight it */
  :global([data-dragging='true']) .cols {
    scroll-snap-type: none;
  }
  .col {
    flex: 0 0 var(--col-w);
    min-width: 0;
    display: flex;
    flex-direction: column;
    border-radius: var(--r-lg);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    scroll-snap-align: start;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .col.target {
    border-color: var(--col);
    background: color-mix(in srgb, var(--col) 10%, transparent);
  }
  .s-backlog {
    --col: var(--c-status-backlog);
  }
  .s-todo {
    --col: var(--c-status-todo);
  }
  .s-doing {
    --col: var(--c-status-doing);
  }
  .s-done {
    --col: var(--c-status-done);
  }
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--col);
  }
  .head {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s-1);
    padding: var(--s-1) var(--s-1) var(--s-1) var(--s-3);
  }
  h3 {
    margin-left: var(--s-1);
    flex: 1;
    min-width: 0;
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .adder {
    padding: 0 var(--s-2) var(--s-2);
  }
  .input {
    width: 100%;
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-solid);
    color: var(--c-text);
    font: inherit;
  }
  .cards {
    flex: 1;
    min-height: calc(var(--tap) * 2);
    margin: 0;
    padding: 0 var(--s-2) var(--s-2);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .empty {
    list-style: none;
    display: grid;
    place-items: center;
    min-height: calc(var(--tap) * 2);
    border: 1px dashed var(--c-border);
    border-radius: var(--r-md);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
