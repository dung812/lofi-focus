<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n/index.svelte';
  import TodoPanel from '../todo/TodoPanel.svelte';
  import TimerView from './TimerView.svelte';
  import { focusUi } from './ui.svelte';
</script>

<div class="tabs">
  <Segmented
    label={t('panel.focus.title')}
    value={focusUi.tab}
    options={[
      { value: 'timer', label: t('focus.tab.timer') },
      { value: 'todo', label: t('focus.tab.todo') },
    ]}
    onchange={(v) => (focusUi.tab = v)}
  />
</div>

{#if focusUi.tab === 'timer'}
  <TimerView />
{:else}
  <TodoPanel />
{/if}

<style>
  .tabs {
    display: grid;
    justify-items: center;
    padding-bottom: var(--s-4);
  }
</style>
