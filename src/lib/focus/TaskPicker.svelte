<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IChevron from '~icons/lucide/chevron-down';
  import IClose from '~icons/lucide/x';
  import { focusCandidates } from '$core/focusLogic';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { focus } from './focus.svelte';

  /** Choose which task the next completed focus phase is recorded against (open tasks only, "today" first). */
  let open = $state(false);
  let query = $state('');
  const sections = $derived(focusCandidates(data.active, data.todayChecks, today.key, query));

  function pick(id: string | null) {
    focus.setTask(id);
    open = false;
    query = '';
  }
</script>

<div class="picker">
  <div class="row">
    <button
      type="button"
      class="trigger"
      aria-expanded={open}
      aria-controls="task-picker-list"
      onclick={() => (open = !open)}
    >
      <span class="cap">{t('focus.task.label')}</span>
      <span class="val" data-testid="focus-task">{focus.task ? focus.task.title : t('focus.task.none')}</span>
      <span class="chev" class:open><Icon icon={IChevron} size={18} /></span>
    </button>
    {#if focus.task}
      <button type="button" class="clear" aria-label={t('focus.task.clear')} onclick={() => pick(null)}>
        <Icon icon={IClose} size={18} />
      </button>
    {/if}
  </div>

  {#if open}
    <div class="list" id="task-picker-list">
      <input
        type="search"
        class="search"
        placeholder={t('focus.task.search')}
        aria-label={t('focus.task.search')}
        bind:value={query}
      />
      <ul>
        <li>
          <button type="button" class="item" class:current={!focus.task} onclick={() => pick(null)}>
            {t('focus.task.none')}
          </button>
        </li>
        {#each sections as sec (sec.key)}
          <li class="head">{t(sec.titleKey ?? '')}</li>
          {#each sec.data as task (task.id)}
            <li>
              <button
                type="button"
                class="item"
                class:current={focus.task?.id === task.id}
                onclick={() => pick(task.id)}
              >
                {task.title}
              </button>
            </li>
          {/each}
        {/each}
        {#if sections.length === 0}
          <li class="empty">{t('focus.task.empty')}</li>
        {/if}
      </ul>
    </div>
  {/if}
</div>

<style>
  .picker {
    display: grid;
    gap: var(--s-2);
  }
  .row {
    display: flex;
    align-items: stretch;
    gap: var(--s-1);
  }
  .trigger {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--s-2);
    align-items: center;
    min-height: var(--tap);
    padding: var(--s-2) var(--s-4);
    text-align: left;
    border-radius: var(--r-md);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
  }
  .cap {
    grid-column: 1;
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .val {
    grid-column: 1;
    font-size: var(--fs-md);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chev {
    grid-column: 2;
    grid-row: 1 / span 2;
    display: grid;
    color: var(--c-text-dim);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .clear {
    display: grid;
    place-items: center;
    min-width: var(--tap);
    border-radius: var(--r-md);
    color: var(--c-text-dim);
  }
  .list {
    display: grid;
    gap: var(--s-2);
    padding: var(--s-2);
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    background: var(--c-surface-solid);
  }
  .search {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: min(16rem, 40dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .head {
    padding: var(--s-2) var(--s-2) 0;
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .empty {
    padding: var(--s-3);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .item {
    width: 100%;
    min-height: var(--tap);
    padding: var(--s-1) var(--s-3);
    border-radius: var(--r-sm);
    text-align: left;
    font-size: var(--fs-md);
  }
  .item.current {
    color: var(--c-accent);
    background: var(--c-surface-raised);
  }
</style>
