<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IArchive from '~icons/lucide/archive';
  import ITrash from '~icons/lucide/trash-2';
  import IX from '~icons/lucide/x';
  import { BOARD_STATUSES } from '$core/boardLogic';
  import { sortTags } from '$core/tagLogic';
  import type { BulkAction } from '$core/taskOps';
  import type { TaskStatus } from '$core/taskLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import { workspace } from './state.svelte';

  /** Actions on the selected tasks. Each one says how many tasks changed and offers Undo. */
  let { visibleIds }: { visibleIds: string[] } = $props();

  const n = $derived(workspace.selected.length);
  const tags = $derived(sortTags(data.liveTags));

  function run(action: BulkAction, key: string) {
    const { count, undo } = data.bulk(workspace.selected, action);
    report(count, key, undo);
  }
  function report(count: number, key: string, undo: () => void) {
    if (count === 0) todoUi.notify(t('ws.bulk.none'));
    else todoUi.notify(t(key, { n: count }), undo);
  }
  function done() {
    const { count, undo } = data.markDoneMany(workspace.selected);
    report(count, 'ws.bulk.done', undo);
  }
  function remove() {
    const { count, undo } = data.bulk(workspace.selected, { type: 'delete' });
    report(count, 'ws.bulk.deleted', undo);
    workspace.clearSelection();
  }
  function onSelect(e: Event & { currentTarget: HTMLSelectElement }, apply: (v: string) => void) {
    const v = e.currentTarget.value;
    e.currentTarget.value = '';
    if (v) apply(v);
  }
</script>

<div class="bulk" role="toolbar" aria-label={t('ws.bulk.label')}>
  <span class="count" aria-live="polite">{t('ws.bulk.count', { n })}</span>
  <button
    type="button"
    class="btn"
    disabled={visibleIds.length === 0}
    onclick={() => (workspace.selected = [...visibleIds])}
  >
    {t('ws.bulk.all')}
  </button>
  <button type="button" class="btn" disabled={n === 0} onclick={done}>
    <Icon icon={ICheck} size={18} />{t('ws.bulk.markDone')}
  </button>
  <select
    class="btn sel"
    aria-label={t('ws.bulk.moveTo')}
    disabled={n === 0}
    onchange={(e) => onSelect(e, (v) => run({ type: 'status', status: v as TaskStatus }, 'ws.bulk.moved'))}
  >
    <option value="">{t('ws.bulk.moveTo')}</option>
    {#each BOARD_STATUSES as s (s)}<option value={s}>{t(`status.${s}`)}</option>{/each}
  </select>
  <select
    class="btn sel"
    aria-label={t('ws.bulk.priority')}
    disabled={n === 0}
    onchange={(e) => onSelect(e, (v) => run({ type: 'priority', priority: Number(v) }, 'ws.bulk.changed'))}
  >
    <option value="">{t('ws.bulk.priority')}</option>
    {#each [2, 1, 0] as p (p)}<option value={String(p)}>{t(`todo.priority.${p}`)}</option>{/each}
  </select>
  {#if tags.length}
    <select
      class="btn sel"
      aria-label={t('ws.bulk.tag')}
      disabled={n === 0}
      onchange={(e) => onSelect(e, (v) => run({ type: 'addTag', tagId: v }, 'ws.bulk.changed'))}
    >
      <option value="">{t('ws.bulk.tag')}</option>
      {#each tags as tg (tg.id)}<option value={tg.id}>{tg.name}</option>{/each}
    </select>
  {/if}
  <button
    type="button"
    class="btn"
    disabled={n === 0}
    onclick={() => run({ type: 'archive' }, 'ws.bulk.archived')}
  >
    <Icon icon={IArchive} size={18} />{t('todo.archive')}
  </button>
  <button type="button" class="btn danger" disabled={n === 0} onclick={remove}>
    <Icon icon={ITrash} size={18} />{t('todo.delete')}
  </button>
  <button
    type="button"
    class="btn icon"
    aria-label={t('ws.bulk.exit')}
    title={t('ws.bulk.exit')}
    onclick={() => workspace.clearSelection()}
  >
    <Icon icon={IX} size={18} />
  </button>
</div>

<style>
  .bulk {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-2);
    padding: var(--s-2);
    border-radius: var(--r-md);
    background: var(--c-accent-soft);
    border: 1px solid var(--c-accent);
  }
  .count {
    padding: 0 var(--s-2);
    font-weight: 600;
    font-size: var(--fs-sm);
  }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    background: var(--c-surface-solid);
    color: var(--c-text);
    font: inherit;
    font-size: var(--fs-sm);
    color-scheme: dark;
  }
  .btn.icon {
    width: var(--tap);
    justify-content: center;
    padding: 0;
    margin-left: auto;
  }
  .btn.danger {
    color: var(--c-danger);
  }
</style>
