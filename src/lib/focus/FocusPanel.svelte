<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import IExpand from '~icons/lucide/maximize-2';
  import { wt as t } from '../workspace/wt.svelte';
  import TodoPanel from '../todo/TodoPanel.svelte';
  import { workspace } from '../workspace/state.svelte';
  import TimerView from './TimerView.svelte';
  import { focusUi } from './ui.svelte';
</script>

<div class="tabs">
  <span class="side" aria-hidden="true"></span>
  <Segmented
    label={t('panel.focus.title')}
    value={focusUi.tab}
    options={[
      { value: 'timer', label: t('focus.tab.timer') },
      { value: 'todo', label: t('focus.tab.todo') },
    ]}
    onchange={(v) => (focusUi.tab = v)}
  />
  <!-- the task board: the full task manager, in a large window -->
  <button
    type="button"
    class="side expand"
    title={t('panel.todo.openBoard')}
    aria-label={t('panel.todo.openBoard')}
    onclick={() => workspace.show(null, workspace.lastView)}
  >
    <Icon icon={IExpand} size={20} />
  </button>
</div>

{#if focusUi.tab === 'timer'}
  <TimerView />
{:else}
  <TodoPanel />
{/if}

<style>
  .tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-2);
    padding-bottom: var(--s-4);
  }
  .side {
    flex: none;
    width: var(--tap);
    height: var(--tap);
  }
  .expand {
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--c-text-dim);
  }
</style>
