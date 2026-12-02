<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IExpand from '~icons/lucide/maximize-2';
  import IHelp from '~icons/lucide/circle-help';
  import { todoSections } from '$core/todoView';
  import { todayProgress, type Task } from '$core/taskLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { wt as t } from '../workspace/wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import QuickAddBar from '../workspace/QuickAddBar.svelte';
  import { workspace } from '../workspace/state.svelte';
  import TaskRow from './TaskRow.svelte';

  /**
   * The quick side of the tasks, in the Focus panel: today's list, quick add, tick, focus. Everything else (all lists,
   * Kanban, details, tags, several at once) is in the task board, opened from here.
   */
  const asRec = (x: Task) => x as TaskRec;
  const sections = $derived(
    todoSections(data.tasks, data.todayChecks, today.key, {
      view: 'today',
      query: '',
      tagId: null,
      sort: workspace.sort,
    }),
  );
  const progress = $derived(todayProgress(sections, data.todayChecks));
  const empty = $derived(sections.every((s) => s.data.length === 0));
</script>

{#if !data.persistent}<p class="warn" role="status">{t('todo.storage.memory')}</p>{/if}

<button type="button" class="open" onclick={() => workspace.show(null, workspace.lastView)}>
  <Icon icon={IExpand} size={20} />
  <span class="txt">
    <span class="name">{t('panel.todo.openBoard')}</span>
    <span class="sub">{t('panel.todo.openBoardHint', { n: data.active.length })}</span>
  </span>
</button>

<QuickAddBar defaults={{ kind: 'seasonal', status: 'doing' }} showHelp={false} />

{#if progress[1] > 0}
  <div class="prog" data-testid="today-progress">
    <span>{t('todo.progress', { done: progress[0], total: progress[1] })}</span>
    <span class="track" aria-hidden="true">
      <span style:transform="scaleX({progress[0] / progress[1]})"></span>
    </span>
  </div>
{/if}

{#if empty}
  <p class="empty">{t('todo.empty.today')}</p>
{:else}
  {#each sections as sec (sec.key)}
    {#if sec.titleKey}<h3 class="sec">{t(sec.titleKey)}</h3>{/if}
    <ul class="list">
      {#each sec.data as task (task.id)}<TaskRow task={asRec(task)} />{/each}
    </ul>
  {/each}
{/if}

<button type="button" class="guide" onclick={() => workspace.show(null, 'guide')}>
  <Icon icon={IHelp} size={18} />{t('panel.todo.guide')}
</button>

<style>
  .warn {
    padding: var(--s-2) var(--s-3);
    margin-bottom: var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .open {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    width: 100%;
    min-height: calc(var(--tap) + var(--s-2));
    margin-bottom: var(--s-3);
    padding: var(--s-2) var(--s-4);
    border-radius: var(--r-md);
    border: 1px solid var(--c-accent);
    background: var(--c-accent-soft);
    text-align: left;
  }
  .open :global(svg) {
    color: var(--c-accent);
  }
  .txt {
    display: grid;
  }
  .name {
    font-weight: 600;
  }
  .sub {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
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
  .guide {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    margin-top: var(--s-4);
    padding: 0 var(--s-2);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
