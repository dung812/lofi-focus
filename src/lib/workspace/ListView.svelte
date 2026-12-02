<script lang="ts">
  import { tick } from 'svelte';
  import { BOARD_STATUSES } from '$core/boardLogic';
  import type { TaskGroup } from '$core/taskGroups';
  import { todayProgress, type ListView as ListViewId, type TaskStatus } from '$core/taskLogic';
  import { todoSections } from '$core/todoView';
  import type { TaskRec } from '$core/transferLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import WsRow from './WsRow.svelte';
  import { Dnd } from './dnd.svelte';
  import { applyDrop, nudge } from './ordering';
  import { workspace } from './state.svelte';

  /** A task view as a list: its sections (or the chosen grouping), drag to reorder when not grouped. */
  let { view, groups }: { view: ListViewId; groups: TaskGroup<TaskRec>[] } = $props();

  let root: HTMLElement | undefined = $state();
  const isStatus = (k: string): k is TaskStatus => (BOARD_STATUSES as string[]).includes(k);
  const draggable = $derived(workspace.group === 'none' && !workspace.selectMode);
  const showStatus = $derived(view === 'today' || workspace.group !== 'none');
  const progress = $derived(
    view === 'today'
      ? todayProgress(
          groups.map((g) => ({ key: g.key, data: g.tasks })),
          data.todayChecks,
        )
      : ([0, 0] as [number, number]),
  );

  /** the sections of this view without search / tag filter, in display order: what a drop reorders */
  function fullSections() {
    return todoSections(data.tasks, data.todayChecks, today.key, {
      view,
      query: '',
      tagId: null,
      sort: workspace.sort,
    });
  }

  const dnd = new Dnd({
    // between the status sections of "Thời vụ" a drop also changes the column; other sections only reorder
    accepts: (from, to) => from === to || (isStatus(from) && isStatus(to)),
    onDrop(id, zone, beforeId, from) {
      const secs = fullSections();
      const lists = secs.map((s) => s.data);
      const i = secs.findIndex((s) => s.key === zone);
      if (i < 0) return;
      applyDrop(
        id,
        beforeId,
        { status: isStatus(zone) ? zone : null, list: lists[i]! },
        zone === from,
        lists,
      );
    },
  });

  $effect(() => {
    if (!root) return;
    return dnd.attach(root);
  });

  async function keyMove(id: string, delta: 1 | -1, group: TaskGroup<TaskRec>) {
    const secs = fullSections();
    const full = secs.find((s) => s.key === group.key)?.data ?? [];
    nudge(
      id,
      delta,
      group.tasks,
      full,
      secs.map((s) => s.data),
    );
    await tick();
    root?.querySelector<HTMLElement>(`[data-task="${CSS.escape(id)}"] [data-drag-handle]`)?.focus();
  }
</script>

<div class="list" bind:this={root}>
  {#if view === 'today' && progress[1] > 0}
    <div class="prog" data-testid="today-progress">
      <span>{t('todo.progress', { done: progress[0], total: progress[1] })}</span>
      <span class="track" aria-hidden="true">
        <span style:transform="scaleX({progress[0] / progress[1]})"></span>
      </span>
    </div>
  {/if}

  {#each groups as g (g.key)}
    {#if g.title || g.titleKey}
      <h3 class="sec">
        {#if g.color}<span class="dot" style:background={g.color}></span>{/if}
        {g.title ?? t(g.titleKey!)}
        <span class="n">{g.tasks.length}</span>
      </h3>
    {/if}
    <ul class="rows" data-drop-zone={g.key} class:target={dnd.dragId !== null && dnd.zone === g.key}>
      {#each g.tasks as task (task.id)}
        <WsRow {task} {dnd} {draggable} {showStatus} onkeymove={(id, d) => keyMove(id, d, g)} />
      {/each}
    </ul>
  {:else}
    <p class="empty">{t(`ws.empty.${view}`)}</p>
  {/each}
</div>

<style>
  .list {
    display: grid;
    align-content: start;
  }
  .prog {
    display: grid;
    gap: var(--s-1);
    margin-bottom: var(--s-3);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .track {
    display: block;
    height: 6px;
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    overflow: hidden;
  }
  .track span {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--c-accent);
    transform-origin: left center;
  }
  .sec {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    margin: var(--s-3) 0 var(--s-2);
    font-size: var(--fs-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--c-text-dim);
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .n {
    font-weight: 400;
  }
  .rows {
    margin: 0;
    padding: var(--s-1);
    border-radius: var(--r-md);
    border: 1px dashed transparent;
    min-height: var(--s-6);
  }
  .rows.target {
    border-color: var(--c-accent);
  }
  .empty {
    padding: var(--s-6) var(--s-4);
    color: var(--c-text-dim);
    text-align: center;
    max-width: 46ch;
    margin: 0 auto;
  }
</style>
