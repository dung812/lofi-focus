<script lang="ts">
  import Chip from '../ui/Chip.svelte';
  import { archiveList, todoSections } from '$core/todoView';
  import { todayProgress, type ListView, type SortMode } from '$core/taskLogic';
  import { sortTags } from '$core/tagLogic';
  import type { Task } from '$core/taskLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import TaskForm from './TaskForm.svelte';
  import TaskRow from './TaskRow.svelte';
  import { todoUi } from './todo.svelte';

  const views: (ListView | 'archive')[] = ['today', 'daily', 'seasonal', 'backlog', 'archive'];
  const sorts: SortMode[] = ['priority', 'due', 'newest', 'title'];

  let draft = $state('');
  // list sections carry the stored records; the type just says so
  const asRec = (t: Task) => t as TaskRec;

  const sections = $derived(
    todoUi.view === 'archive'
      ? []
      : todoSections(data.tasks, data.todayChecks, today.key, {
          view: todoUi.view,
          query: todoUi.query,
          tagId: todoUi.tagId,
          sort: todoUi.sort,
        }),
  );
  const archived = $derived(todoUi.view === 'archive' ? archiveList(data.tasks, todoUi.query) : []);
  const progress = $derived(todayProgress(todoUi.view === 'today' ? sections : [], data.todayChecks));
  const tags = $derived(sortTags(data.liveTags));
  const empty = $derived(
    todoUi.view === 'archive' ? archived.length === 0 : sections.every((s) => s.data.length === 0),
  );

  function add() {
    const text = draft.trim();
    if (!text) return;
    // quick add: the open view decides the kind (daily view → a daily task for every day)
    const created = data.addTask({
      title: text,
      kind: todoUi.view === 'daily' ? 'daily' : 'seasonal',
      status: todoUi.view === 'backlog' ? 'backlog' : todoUi.view === 'seasonal' ? 'todo' : 'doing',
      dueDate: null,
    });
    if (created) draft = '';
  }
</script>

{#if todoUi.editing !== null}
  <TaskForm />
{:else}
  {#if !data.persistent}<p class="warn" role="status">{t('todo.storage.memory')}</p>{/if}

  <form
    class="quick"
    onsubmit={(e) => {
      e.preventDefault();
      add();
    }}
  >
    <input
      class="input"
      type="text"
      maxlength="200"
      placeholder={t('todo.add.placeholder')}
      aria-label={t('todo.add.label')}
      bind:value={draft}
    />
    <button type="submit" class="add" disabled={!draft.trim()}>{t('todo.add.button')}</button>
  </form>

  <div class="views" role="group" aria-label={t('todo.views')}>
    {#each views as v (v)}
      <Chip on={todoUi.view === v} onclick={() => (todoUi.view = v)}>{t(`todo.view.${v}`)}</Chip>
    {/each}
  </div>

  <div class="tools">
    <input
      class="input"
      type="search"
      placeholder={t('todo.search')}
      aria-label={t('todo.search')}
      bind:value={todoUi.query}
    />
    {#if todoUi.view !== 'archive'}
      <select class="input sel" aria-label={t('todo.sort')} bind:value={todoUi.sort}>
        {#each sorts as s (s)}<option value={s}>{t('todo.sort.' + s)}</option>{/each}
      </select>
    {/if}
  </div>

  {#if tags.length > 0 && todoUi.view !== 'archive'}
    <div class="tagbar" role="group" aria-label={t('todo.filter.tag')}>
      <Chip on={todoUi.tagId === null} onclick={() => (todoUi.tagId = null)}>{t('todo.filter.allTags')}</Chip>
      {#each tags as tag (tag.id)}
        <Chip
          on={todoUi.tagId === tag.id}
          color={tag.color}
          onclick={() => (todoUi.tagId = todoUi.tagId === tag.id ? null : tag.id)}
        >
          {tag.name}
        </Chip>
      {/each}
    </div>
  {/if}

  {#if todoUi.view === 'today' && progress[1] > 0}
    <div class="prog" data-testid="today-progress">
      <span>{t('todo.progress', { done: progress[0], total: progress[1] })}</span>
      <span class="track" aria-hidden="true">
        <span style:transform="scaleX({progress[0] / progress[1]})"></span>
      </span>
    </div>
  {/if}

  {#if empty}
    <p class="empty">
      {todoUi.view === 'archive'
        ? t('todo.empty.archive')
        : todoUi.view === 'today'
          ? t('todo.empty.today')
          : t('todo.empty')}
    </p>
  {:else if todoUi.view === 'archive'}
    <ul class="list">
      {#each archived as task (task.id)}<TaskRow {task} archived />{/each}
    </ul>
  {:else}
    {#each sections as sec (sec.key)}
      {#if sec.titleKey}<h3 class="sec">{t(sec.titleKey)}</h3>{/if}
      <ul class="list">
        {#each sec.data as task (task.id)}<TaskRow task={asRec(task)} />{/each}
      </ul>
    {/each}
  {/if}
{/if}

<style>
  .warn {
    padding: var(--s-2) var(--s-3);
    margin-bottom: var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .quick {
    display: flex;
    gap: var(--s-2);
    margin-bottom: var(--s-3);
  }
  .input {
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
    color-scheme: dark;
  }
  .sel {
    flex: none;
    width: auto;
  }
  .add {
    flex: none;
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  /* Chips wrap onto a second row instead of scrolling sideways (a clipped row hides the last views). */
  .views,
  .tagbar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-bottom: var(--s-2);
  }
  .tools {
    display: flex;
    gap: var(--s-2);
    margin-bottom: var(--s-2);
  }
  .prog {
    display: grid;
    gap: var(--s-1);
    margin: var(--s-2) 0;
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
    margin-top: var(--s-4);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .empty {
    padding: var(--s-5) 0;
    color: var(--c-text-dim);
    text-align: center;
  }
</style>
