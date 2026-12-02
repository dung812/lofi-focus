<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import IClose from '~icons/lucide/x';
  import IHelp from '~icons/lucide/circle-help';
  import ISun from '~icons/lucide/sun';
  import IRepeat from '~icons/lucide/repeat';
  import IFlag from '~icons/lucide/flag';
  import IInbox from '~icons/lucide/inbox';
  import IBoard from '~icons/lucide/square-kanban';
  import IArchive from '~icons/lucide/archive';
  import ITags from '~icons/lucide/tags';
  import ISelect from '~icons/lucide/square-check-big';
  import IFilter from '~icons/lucide/sliders-horizontal';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import IX from '~icons/lucide/x';
  import { boardColumns } from '$core/boardLogic';
  import { GROUP_MODES, groupTasks, uniqueTasks, type TaskGroup } from '$core/taskGroups';
  import type { SortMode, TaskKind, TaskStatus } from '$core/taskLogic';
  import { sortTags } from '$core/tagLogic';
  import { archiveList, filterActive, todoSections, viewCounts } from '$core/todoView';
  import type { TaskRec } from '$core/transferLogic';
  import { shortcutAction, stepSelection, WS_VIEWS, type WsPage, type WsView } from '$core/workspace';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { viewport } from '../layout/viewport.svelte';
  import { today } from '../data/today.svelte';
  import { focus } from '../focus/focus.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import BoardView from './BoardView.svelte';
  import BulkBar from './BulkBar.svelte';
  import GuideView from './GuideView.svelte';
  import ListView from './ListView.svelte';
  import QuickAddBar from './QuickAddBar.svelte';
  import TagManager from './TagManager.svelte';
  import TaskDetail from './TaskDetail.svelte';
  import WsRow from './WsRow.svelte';
  import { focusOn, removeTask } from './actions';
  import { workspace as ws } from './state.svelte';

  /**
   * The task board (Bảng việc): a large window over the scene for managing tasks.
   *  - wide (desktop): views + tags | list or Kanban | details, side by side;
   *  - medium (tablet / phone sideways): icon rail | list or Kanban, details slide over from the right;
   *  - narrow (phone / tablet upright): full screen, views as tabs, details as a page of their own.
   * Only `transform` / `opacity` animate; the scrim is a plain dark layer (no blur over the video).
   */
  void data.load();

  const ICONS: Record<WsView, typeof ISun> = {
    today: ISun,
    daily: IRepeat,
    seasonal: IFlag,
    backlog: IInbox,
    board: IBoard,
    archive: IArchive,
  };
  const SORTS: SortMode[] = ['manual', 'priority', 'due', 'newest', 'title'];
  const DEFAULTS: Record<WsView, { kind: TaskKind; status: TaskStatus }> = {
    today: { kind: 'seasonal', status: 'doing' },
    daily: { kind: 'daily', status: 'todo' },
    seasonal: { kind: 'seasonal', status: 'todo' },
    backlog: { kind: 'seasonal', status: 'backlog' },
    board: { kind: 'seasonal', status: 'todo' },
    archive: { kind: 'seasonal', status: 'todo' },
  };

  let rootEl: HTMLElement | undefined = $state();
  let searchEl: HTMLInputElement | undefined = $state();
  let mounted = $state(false);
  const returnFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

  const counts = $derived(viewCounts(data.tasks, data.todayChecks, today.key));
  const tags = $derived(sortTags(data.liveTags));
  const filterTag = $derived(ws.tagId ? (data.tagById[ws.tagId] ?? null) : null);
  const listView = $derived(ws.view && ws.view !== 'board' && ws.view !== 'archive' ? ws.view : null);
  /** Phone: tag / group / sort fold into one "Lọc" button so the list starts higher on the screen. */
  const foldTools = $derived(viewport.layout === 'phone');
  let toolsOpen = $state(false);
  const activeFilters = $derived((ws.tagId ? 1 : 0) + (listView && ws.group !== 'none' ? 1 : 0));

  const groups: TaskGroup<TaskRec>[] = $derived.by(() => {
    if (!listView) return [];
    const secs = todoSections(data.tasks, data.todayChecks, today.key, {
      view: listView,
      query: ws.query,
      tagId: ws.tagId,
      sort: ws.sort,
    });
    if (ws.group === 'none')
      return secs.map((s) => ({ key: s.key, titleKey: s.titleKey, tasks: s.data as TaskRec[] }));
    return groupTasks(uniqueTasks(secs.flatMap((s) => s.data as TaskRec[])), ws.group, {
      tagById: data.tagById,
      today: today.key,
    });
  });
  const columns = $derived(
    ws.view === 'board' ? boardColumns(filterActive(data.tasks, ws.query, ws.tagId), ws.sort) : [],
  );
  const archived = $derived(ws.view === 'archive' ? archiveList(data.tasks, ws.query) : []);
  const visibleIds = $derived(
    ws.view === 'board'
      ? columns.flatMap((c) => c.tasks.map((x) => x.id))
      : ws.view === 'archive'
        ? archived.map((x) => x.id)
        : uniqueTasks(groups.flatMap((g) => g.tasks)).map((x) => x.id),
  );
  const detailTask = $derived(data.task(ws.selectedId));
  const showDetail = $derived(
    detailTask !== null && ws.detailVisible && ws.page !== 'guide' && ws.page !== 'tags',
  );

  $effect(() => {
    const id = requestAnimationFrame(() => (mounted = true));
    rootEl?.focus();
    return () => cancelAnimationFrame(id);
  });
  onDestroy(() => {
    if (returnFocus?.isConnected) returnFocus.focus();
  });

  // a pick in the tag filter leaves the tag manager / guide for the last task view
  function pickTag(id: string | null) {
    if (!ws.view) ws.go(ws.lastView);
    ws.tagId = ws.tagId === id ? null : id;
  }

  async function pointAt(id: string | null) {
    ws.point(id);
    await tick();
    if (id) rootEl?.querySelector(`[data-task="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function escape(): void {
    if (ws.mode !== 'wide' && ws.detailOpen) ws.closeDetail();
    else if (ws.selectMode) ws.clearSelection();
    else if (ws.mode === 'wide' && ws.selectedId) ws.point(null);
    else ws.close();
  }

  function onKey(e: KeyboardEvent) {
    if (!ws.open || focus.overlay || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    if (target.closest?.('[data-ws-sub]')) return;
    if (rootEl && !rootEl.contains(target) && target !== document.body) return;
    // controls that use the arrow keys themselves (drag grip = keyboard reorder, segmented radios, tabs) keep them
    if (
      e.key.startsWith('Arrow') &&
      target.closest?.('[data-drag-handle], [role="radio"], [role="tab"], [role="slider"]')
    )
      return;
    const typing = !!target.matches?.('input, textarea, select, [contenteditable="true"]');
    const onControl = !!target.matches?.('button, a, summary, [role="radio"], [role="tab"]');
    const a = shortcutAction({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      typing,
      onControl,
    });
    if (!a) return;
    const cur = ws.selectedId && data.task(ws.selectedId) ? ws.selectedId : null;
    switch (a.type) {
      case 'escape':
        if (typing) target.blur();
        else escape();
        break;
      case 'view':
        ws.go(a.view);
        break;
      case 'new':
        if (!ws.view || ws.view === 'archive') ws.go(ws.lastView === 'archive' ? 'today' : ws.lastView);
        ws.addRequest++;
        break;
      case 'search':
        searchEl?.focus();
        break;
      case 'help':
        ws.go('guide');
        break;
      case 'move':
        void pointAt(stepSelection(visibleIds, cur, a.delta));
        break;
      case 'toggleDone':
        if (cur && ws.view !== 'archive') data.toggleDone(cur);
        else return;
        break;
      case 'open':
        if (cur && ws.view !== 'archive') ws.openDetail(cur);
        else return;
        break;
      case 'focus':
        if (cur) focusOn(cur);
        else return;
        break;
      case 'select':
        if (cur && ws.view !== 'archive') ws.toggleSelected(cur);
        else return;
        break;
      case 'delete':
        if (ws.selected.length) {
          const { count, undo } = data.bulk(ws.selected, { type: 'delete' });
          ws.clearSelection();
          if (count) todoUi.notify(t('ws.bulk.deleted', { n: count }), undo);
        } else if (cur) removeTask(cur);
        else return;
        break;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  $effect(() => {
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const pageTitle = (p: WsPage) =>
    p === 'tags' ? t('ws.tags.title') : p === 'guide' ? t('ws.guide') : t(`ws.view.${p}`);
</script>

{#snippet filterSelects()}
  {#if ws.mode !== 'wide' && tags.length && ws.view !== 'archive'}
    <select
      class="input sel"
      aria-label={t('todo.filter.tag')}
      value={ws.tagId ?? ''}
      onchange={(e) => (ws.tagId = e.currentTarget.value || null)}
    >
      <option value="">{t('todo.filter.allTags')}</option>
      {#each tags as tg (tg.id)}<option value={tg.id}>{tg.name}</option>{/each}
    </select>
  {/if}
  {#if listView}
    <select
      class="input sel"
      aria-label={t('ws.group.label')}
      value={ws.group}
      onchange={(e) => ws.setGroup(e.currentTarget.value as typeof ws.group)}
    >
      {#each GROUP_MODES as g (g)}<option value={g}>{t(`ws.group.${g}`)}</option>{/each}
    </select>
  {/if}
  {#if ws.view !== 'archive'}
    <select
      class="input sel"
      aria-label={t('todo.sort')}
      value={ws.sort}
      onchange={(e) => ws.setSort(e.currentTarget.value as SortMode)}
    >
      {#each SORTS as s (s)}<option value={s}>{t(`todo.sort.${s}`)}</option>{/each}
    </select>
  {/if}
{/snippet}

{#snippet viewButton(v: WsView, compact: boolean)}
  <button
    type="button"
    class="nav"
    class:compact
    aria-current={ws.page === v ? 'page' : undefined}
    title={compact ? t(`ws.view.${v}`) : undefined}
    onclick={() => ws.go(v)}
  >
    <Icon icon={ICONS[v]} size={compact ? 22 : 20} />
    <span class="lbl">{t(`ws.view.${v}`)}</span>
    {#if counts[v] > 0 && v !== 'board'}<span class="badge">{counts[v]}</span>{/if}
  </button>
{/snippet}

<div
  class="ws"
  class:in={mounted}
  data-mode={ws.mode}
  role="dialog"
  aria-modal="true"
  aria-labelledby="ws-title"
  tabindex="-1"
  bind:this={rootEl}
>
  {#if ws.mode !== 'narrow'}
    <button type="button" class="scrim" tabindex="-1" aria-label={t('panel.close')} onclick={() => ws.close()}
    ></button>
  {/if}
  <section class="win">
    <header class="top">
      <h2 id="ws-title">{t('ws.title')}</h2>
      <button
        type="button"
        class="timer"
        class:run={focus.running}
        data-phase={focus.timer.phase}
        aria-label="{focus.running
          ? t('focus.pause')
          : focus.engaged
            ? t('focus.resume')
            : t('focus.start')} · {focus.display}"
        title={focus.task?.title ?? t(`focus.phase.${focus.timer.phase}`)}
        onclick={() => focus.toggle()}
      >
        <span class="pdot" aria-hidden="true"></span>
        <span class="time">{focus.display}</span>
        {#if ws.mode === 'wide' && focus.task}<span class="ttl">{focus.task.title}</span>{/if}
        <Icon icon={focus.running ? IPause : IPlay} size={16} />
      </button>
      <button
        type="button"
        class="icon"
        aria-label={t('ws.guide')}
        title={t('ws.guide')}
        aria-pressed={ws.page === 'guide'}
        onclick={() => ws.go(ws.page === 'guide' ? ws.lastView : 'guide')}
      >
        <Icon icon={IHelp} size={22} />
      </button>
      <button
        type="button"
        class="icon"
        aria-label={t('ws.close')}
        title={t('ws.close')}
        onclick={() => ws.close()}
      >
        <Icon icon={IClose} size={22} />
      </button>
    </header>

    <div class="body">
      {#if ws.mode !== 'narrow'}
        <nav class="rail" class:compact={ws.mode === 'medium'} aria-label={t('ws.views')}>
          {#each WS_VIEWS as v (v)}{@render viewButton(v, ws.mode === 'medium')}{/each}
          {#if ws.mode === 'wide' && tags.length}
            <p class="railhead">{t('todo.form.tags')}</p>
            {#each tags as tg (tg.id)}
              <button
                type="button"
                class="nav tagnav"
                aria-pressed={ws.tagId === tg.id}
                onclick={() => pickTag(tg.id)}
              >
                <span class="tdot" style:background={tg.color}></span>
                <span class="lbl">{tg.name}</span>
              </button>
            {/each}
          {/if}
          <span class="grow"></span>
          <button
            type="button"
            class="nav"
            class:compact={ws.mode === 'medium'}
            aria-current={ws.page === 'tags' ? 'page' : undefined}
            title={ws.mode === 'medium' ? t('ws.tags.title') : undefined}
            onclick={() => ws.go('tags')}
          >
            <Icon icon={ITags} size={20} /><span class="lbl">{t('ws.tags.title')}</span>
          </button>
        </nav>
      {/if}

      <main class="main">
        {#if ws.mode === 'narrow'}
          <nav class="tabs" aria-label={t('ws.views')}>
            {#each WS_VIEWS as v (v)}{@render viewButton(v, false)}{/each}
            <button
              type="button"
              class="nav"
              aria-current={ws.page === 'tags' ? 'page' : undefined}
              onclick={() => ws.go('tags')}
            >
              <Icon icon={ITags} size={20} /><span class="lbl">{t('ws.tags.title')}</span>
            </button>
          </nav>
        {/if}

        {#if ws.view}
          <div class="tools">
            {#if ws.view !== 'archive'}
              <QuickAddBar defaults={DEFAULTS[ws.view]} compact={ws.mode === 'narrow'} />
            {/if}
            <div class="bar">
              <input
                bind:this={searchEl}
                class="input search"
                type="search"
                placeholder={t('todo.search')}
                aria-label={t('todo.search')}
                bind:value={ws.query}
              />
              {#if foldTools}
                {#if ws.view !== 'archive'}
                  <button
                    type="button"
                    class="tool filt"
                    aria-expanded={toolsOpen}
                    aria-controls="ws-filters"
                    aria-label={activeFilters
                      ? `${t('ws.filters.label')} (${activeFilters})`
                      : t('ws.filters.label')}
                    title={t('ws.filters.label')}
                    onclick={() => (toolsOpen = !toolsOpen)}
                  >
                    <Icon icon={IFilter} size={18} /><span class="lbl">{t('ws.filters')}</span>
                    {#if activeFilters}<span class="fbadge">{activeFilters}</span>{/if}
                  </button>
                {/if}
              {:else}
                {@render filterSelects()}
              {/if}
              {#if ws.view !== 'archive'}
                <button
                  type="button"
                  class="tool"
                  aria-pressed={ws.selectMode}
                  title={t('ws.select')}
                  onclick={() => (ws.selectMode ? ws.clearSelection() : (ws.selectMode = true))}
                >
                  <Icon icon={ISelect} size={18} /><span class="lbl">{t('ws.select')}</span>
                </button>
              {/if}
            </div>
            {#if foldTools && toolsOpen && ws.view !== 'archive'}
              <div class="bar more" id="ws-filters">{@render filterSelects()}</div>
            {/if}
            {#if filterTag && ws.view !== 'archive'}
              <div class="filter">
                <span class="tdot" style:background={filterTag.color}></span>
                {t('ws.filteredBy', { name: filterTag.name })}
                <button
                  type="button"
                  class="clear"
                  aria-label={t('ws.clearFilter')}
                  title={t('ws.clearFilter')}
                  onclick={() => (ws.tagId = null)}
                >
                  <Icon icon={IX} size={16} />
                </button>
              </div>
            {/if}
            {#if ws.selectMode}<BulkBar {visibleIds} />{/if}
          </div>
        {:else}
          <h3 class="pagetitle">{pageTitle(ws.page)}</h3>
        {/if}

        <div class="content" class:board={ws.view === 'board'} data-scroll-y>
          {#if ws.page === 'guide'}
            <GuideView />
          {:else if ws.page === 'tags'}
            <TagManager />
          {:else if ws.view === 'board'}
            <BoardView {columns} />
          {:else if ws.view === 'archive'}
            {#if archived.length === 0}
              <p class="empty">{t('ws.empty.archive')}</p>
            {:else}
              <p class="hint">{t('ws.archive.hint')}</p>
              <ul class="rows">
                {#each archived as task (task.id)}<WsRow {task} archived />{/each}
              </ul>
            {/if}
          {:else if listView}
            <ListView view={listView} {groups} />
          {/if}
        </div>
      </main>

      {#if showDetail && detailTask}
        {#if ws.mode === 'medium'}
          <button
            type="button"
            class="dscrim"
            tabindex="-1"
            aria-label={t('ws.detail.close')}
            onclick={() => ws.closeDetail()}
          ></button>
        {/if}
        <aside class="detail">
          {#key detailTask.id}
            <TaskDetail
              id={detailTask.id}
              wide={ws.mode === 'wide'}
              onback={() => (ws.mode === 'wide' ? ws.point(null) : ws.closeDetail())}
            />
          {/key}
        </aside>
      {/if}
    </div>
  </section>
</div>

<style>
  .ws {
    position: fixed;
    inset: 0;
    z-index: var(--z-workspace);
    display: grid;
    place-items: center;
    outline: none;
  }
  .scrim {
    position: absolute;
    inset: 0;
    background: var(--c-scrim-strong);
    cursor: default;
    opacity: 0;
    transition: opacity var(--dur-base) var(--ease-out);
  }
  .ws.in .scrim {
    opacity: 1;
  }
  .win {
    position: relative;
    width: min(var(--ws-max-w), calc(100% - var(--s-5) * 2 - var(--safe-left) - var(--safe-right)));
    height: calc(100% - var(--s-5) * 2 - var(--safe-top) - var(--safe-bottom));
    display: flex;
    flex-direction: column;
    background: var(--c-surface-ws);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
    overflow: hidden;
    opacity: 0;
    transform: translate3d(0, 16px, 0) scale(0.985);
    transition:
      opacity var(--dur-base) var(--ease-out),
      transform var(--dur-slow) var(--ease-out);
  }
  .ws.in .win {
    opacity: 1;
    transform: none;
  }
  [data-mode='medium'] .win {
    width: calc(100% - var(--s-4) * 2 - var(--safe-left) - var(--safe-right));
    height: calc(100% - var(--s-4) * 2 - var(--safe-top) - var(--safe-bottom));
  }
  [data-mode='narrow'] .win {
    width: 100%;
    height: 100%;
    border: 0;
    border-radius: 0;
    padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
    background: var(--c-surface-solid);
  }
  .top {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s-2);
    padding: var(--s-2) var(--s-2) var(--s-2) var(--s-5);
    border-bottom: 1px solid var(--c-border);
  }
  [data-mode='narrow'] .top {
    padding-left: var(--s-4);
  }
  h2 {
    flex: 1;
    min-width: 0;
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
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
  .icon[aria-pressed='true'] {
    color: var(--c-accent);
  }
  .timer {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    max-width: 22rem;
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    font-variant-numeric: tabular-nums;
  }
  .pdot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-focus);
    opacity: 0.5;
  }
  .timer.run .pdot {
    opacity: 1;
  }
  .timer[data-phase='short'] .pdot {
    background: var(--c-break-short);
  }
  .timer[data-phase='long'] .pdot {
    background: var(--c-break-long);
  }
  .time {
    font-family: var(--font-display);
  }
  .ttl {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .rail {
    flex: none;
    width: var(--ws-rail-w);
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--s-3) var(--s-2);
    overflow-y: auto;
    border-right: 1px solid var(--c-border);
  }
  .rail.compact {
    width: var(--ws-rail-compact);
    align-items: stretch;
  }
  .railhead {
    margin: var(--s-4) var(--s-3) var(--s-1);
    font-size: var(--fs-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--c-text-dim);
  }
  .grow {
    flex: 1;
  }
  .nav {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-md);
    color: var(--c-text-dim);
    text-align: left;
    white-space: nowrap;
  }
  .nav .lbl {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .nav:hover {
    background: var(--c-surface-raised);
  }
  .nav[aria-current='page'],
  .nav[aria-pressed='true'] {
    background: var(--c-accent-soft);
    color: var(--c-text);
  }
  .nav[aria-current='page'] :global(svg) {
    color: var(--c-accent);
  }
  .nav.compact {
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-height: calc(var(--tap) + var(--s-3));
    padding: var(--s-1);
    font-size: 0.68rem;
    text-align: center;
  }
  .nav.compact .lbl {
    flex: none;
    width: 100%;
  }
  .badge {
    min-width: 1.5em;
    padding: 0 var(--s-1);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    font-size: var(--fs-xs);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .nav.compact .badge {
    position: absolute;
    top: 2px;
    right: 4px;
  }
  .tdot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .tagnav {
    padding-left: var(--s-4);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s-3);
    padding: var(--s-4) var(--s-5) 0;
  }
  [data-mode='narrow'] .main {
    padding: var(--s-2) var(--s-3) 0;
    gap: var(--s-2);
  }
  .tabs {
    flex: none;
    display: flex;
    gap: var(--s-1);
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 calc(var(--s-3) * -1);
    padding: 0 var(--s-3);
  }
  .tabs .nav {
    flex: none;
    gap: var(--s-2);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
  }
  .tabs .nav .lbl {
    flex: none;
  }
  .tools {
    flex: none;
    display: grid;
    gap: var(--s-2);
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
  }
  .input {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-sm);
    color-scheme: dark;
  }
  .search {
    flex: 1 1 12rem;
    min-width: 0;
  }
  .sel {
    flex: 0 1 auto;
    max-width: 12rem;
  }
  .tool {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    justify-content: center;
    min-height: var(--tap);
    min-width: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .tool[aria-pressed='true'] {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    border-color: var(--c-accent);
  }
  [data-mode='narrow'] .tool .lbl {
    display: none;
  }
  [data-mode='narrow'] .tool.filt .lbl {
    display: inline;
  }
  .tool[aria-expanded='true'] {
    border-color: var(--c-accent);
    color: var(--c-accent);
  }
  .fbadge {
    display: grid;
    place-items: center;
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 var(--s-1);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-size: var(--fs-xs);
    font-weight: 600;
  }
  .more .sel {
    flex: 1 1 8rem;
    max-width: none;
  }
  .filter {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    justify-self: start;
    padding-left: var(--s-3);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
  }
  .clear {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .pagetitle {
    flex: none;
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 500;
  }
  .content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-bottom: var(--s-6);
  }
  .content.board {
    overflow: hidden;
    padding-bottom: var(--s-3);
  }
  .rows {
    margin: 0;
    padding: 0;
  }
  .empty,
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .empty {
    padding: var(--s-6) 0;
    text-align: center;
  }
  .hint {
    margin-bottom: var(--s-3);
  }
  .detail {
    flex: none;
    width: var(--ws-detail-w);
    min-height: 0;
    border-left: 1px solid var(--c-border);
    background: var(--c-surface-ws);
  }
  .dscrim {
    position: absolute;
    inset: 0;
    background: var(--c-scrim);
    cursor: default;
  }
  [data-mode='medium'] .detail {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(440px, 72%);
    background: var(--c-surface-solid);
    box-shadow: -16px 0 40px rgb(0 0 0 / 0.4);
    animation: slide var(--dur-slow) var(--ease-out);
  }
  [data-mode='narrow'] .detail {
    position: absolute;
    inset: 0;
    width: auto;
    border: 0;
    background: var(--c-surface-solid);
    animation: slide var(--dur-slow) var(--ease-out);
  }
  @keyframes slide {
    from {
      transform: translate3d(24px, 0, 0);
      opacity: 0;
    }
    to {
      transform: none;
      opacity: 1;
    }
  }
</style>
