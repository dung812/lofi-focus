<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Chip from '../ui/Chip.svelte';
  import IBack from '~icons/lucide/chevron-left';
  import IUp from '~icons/lucide/arrow-up';
  import IDown from '~icons/lucide/arrow-down';
  import IX from '~icons/lucide/x';
  import { canArchive } from '$core/archiveLogic';
  import {
    isItemDone,
    moveItem,
    toDraft,
    toggledDoneOn,
    type ChecklistDraftItem,
  } from '$core/checklistLogic';
  import ICheck from '~icons/lucide/check';
  import { ALL_DAYS, toggleDay, weekdayShortKey } from '$core/dates';
  import { quickDueOptions } from '$core/dueLogic';
  import { newId } from '$core/ids';
  import { sortTags } from '$core/tagLogic';
  import type { TaskKind, TaskStatus } from '$core/taskLogic';
  import type { TaskRec } from '$core/transferLogic';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { todoUi } from './todo.svelte';

  /** Create ('new') or edit a task. Changes are written on Save; nothing is touched while typing. */
  const existing: TaskRec | null =
    todoUi.editing && todoUi.editing !== 'new' ? data.task(todoUi.editing) : null;

  let title = $state(existing?.title ?? '');
  let note = $state(existing?.note ?? '');
  let kind = $state<TaskKind>(existing?.kind ?? 'seasonal');
  let weekdays = $state(existing?.weekdays || ALL_DAYS);
  let status = $state<TaskStatus>(existing?.status ?? 'todo');
  let dueDate = $state(existing?.dueDate ?? '');
  let priority = $state(String(existing?.priority ?? 1));
  // a number input binds to a number (or null when empty), not to a string
  let estimate = $state<number | null>(existing?.estimateMin ?? null);
  let tagIds = $state<string[]>(existing ? [...existing.tagIds] : []);
  let items = $state<ChecklistDraftItem[]>(existing ? toDraft(data.itemsOf(existing.id)) : []);
  let newTagName = $state('');
  let newItem = $state('');
  let error = $state(false);

  const tags = $derived(sortTags(data.liveTags));
  const statuses: TaskStatus[] = ['backlog', 'todo', 'doing', 'done'];

  function back() {
    todoUi.editing = null;
  }

  function toggleTag(id: string) {
    tagIds = tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id];
  }

  function createTag() {
    const tag = data.addTag(newTagName);
    newTagName = '';
    if (tag && !tagIds.includes(tag.id)) tagIds = [...tagIds, tag.id];
  }

  function addItem() {
    const text = newItem.trim();
    if (!text) return;
    items = [...items, { id: newId(), title: text, doneOn: null }];
    newItem = '';
  }

  function save() {
    if (!title.trim()) {
      error = true;
      return;
    }
    const est = estimate === null || String(estimate).trim() === '' ? null : Number(estimate);
    const input = {
      title,
      note,
      kind,
      priority: Number(priority),
      weekdays,
      status,
      dueDate: kind === 'seasonal' && dueDate ? dueDate : null,
      estimateMin: est !== null && Number.isFinite(est) && est > 0 ? est : null,
      tagIds,
    };
    // a new item typed but not added yet still counts
    const pending = newItem.trim();
    const finalItems = pending ? [...items, { id: newId(), title: pending, doneOn: null }] : items;
    if (existing) {
      data.updateTask(existing.id, input);
      data.saveChecklist(existing.id, finalItems);
    } else {
      const created = data.addTask(input);
      if (created) data.saveChecklist(created.id, finalItems);
    }
    back();
  }

  function remove() {
    if (!existing) return;
    const undo = data.deleteTask(existing.id);
    todoUi.notify(t('todo.deleted', { title: existing.title }), undo);
    back();
  }

  function archive() {
    if (!existing) return;
    data.archive(existing.id);
    todoUi.notify(t('todo.archived', { title: existing.title }), () => data.unarchive(existing.id));
    back();
  }
</script>

<form
  class="form"
  onsubmit={(e) => {
    e.preventDefault();
    save();
  }}
>
  <button type="button" class="back" onclick={back}>
    <Icon icon={IBack} size={20} />{existing ? t('todo.form.edit') : t('todo.form.new')}
  </button>

  <label class="field">
    <span class="lab">{t('todo.form.title')}</span>
    <input
      class="input"
      type="text"
      maxlength="200"
      bind:value={title}
      aria-invalid={error && !title.trim()}
      oninput={() => (error = false)}
    />
    {#if error}<span class="err" role="alert">{t('todo.form.titleRequired')}</span>{/if}
  </label>

  <label class="field">
    <span class="lab">{t('todo.form.note')}</span>
    <textarea class="input" rows="2" bind:value={note}></textarea>
  </label>

  <div class="field">
    <span class="lab">{t('todo.form.kind')}</span>
    <Segmented
      label={t('todo.form.kind')}
      value={kind}
      options={[
        { value: 'seasonal', label: t('todo.kind.seasonal') },
        { value: 'daily', label: t('todo.kind.daily') },
      ]}
      onchange={(k) => (kind = k)}
    />
  </div>

  {#if kind === 'daily'}
    <div class="field">
      <span class="lab">{t('todo.form.weekdays')}</span>
      <div class="chips">
        {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}
          <Chip
            on={(weekdays & (1 << i)) !== 0}
            onclick={() => (weekdays = toggleDay(weekdays, i) || weekdays)}
          >
            {t(weekdayShortKey(i))}
          </Chip>
        {/each}
      </div>
    </div>
  {:else}
    <div class="field">
      <span class="lab">{t('todo.form.status')}</span>
      <div class="chips">
        {#each statuses as s (s)}
          <Chip on={status === s} onclick={() => (status = s)}>{t(`status.${s}`)}</Chip>
        {/each}
      </div>
    </div>
    <div class="field">
      <label class="lab" for="task-due">{t('todo.form.due')}</label>
      <input id="task-due" class="input" type="date" bind:value={dueDate} />
      <div class="chips">
        {#each quickDueOptions(today.key) as q (q.labelKey)}
          <Chip on={dueDate === q.key} onclick={() => (dueDate = q.key)}>{t(q.labelKey)}</Chip>
        {/each}
        {#if dueDate}<Chip onclick={() => (dueDate = '')}>{t('todo.form.noDue')}</Chip>{/if}
      </div>
    </div>
  {/if}

  <div class="field">
    <span class="lab">{t('todo.form.priority')}</span>
    <Segmented
      label={t('todo.form.priority')}
      value={priority}
      options={['0', '1', '2'].map((p) => ({ value: p, label: t(`todo.priority.${p}`) }))}
      onchange={(p) => (priority = p)}
    />
  </div>

  <label class="field">
    <span class="lab">{t('todo.form.estimate')}</span>
    <input class="input narrow" type="number" min="1" max="1440" inputmode="numeric" bind:value={estimate} />
  </label>

  <div class="field">
    <span class="lab">{t('todo.form.tags')}</span>
    <div class="chips">
      {#each tags as tag (tag.id)}
        <Chip on={tagIds.includes(tag.id)} color={tag.color} onclick={() => toggleTag(tag.id)}>
          {tag.name}
        </Chip>
      {/each}
    </div>
    <div class="adder">
      <input
        class="input"
        type="text"
        maxlength="24"
        placeholder={t('todo.tag.new')}
        aria-label={t('todo.tag.new')}
        bind:value={newTagName}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            createTag();
          }
        }}
      />
      <button type="button" class="small" disabled={!newTagName.trim()} onclick={createTag}>
        {t('todo.tag.add')}
      </button>
    </div>
  </div>

  <div class="field">
    <span class="lab">{t('todo.form.checklist')}</span>
    <ul class="items">
      {#each items as it, i (it.id)}
        <li>
          <button
            type="button"
            class="ck"
            aria-pressed={isItemDone(it, kind, today.key)}
            aria-label={t('todo.check.toggle')}
            onclick={() => (it.doneOn = toggledDoneOn(it, kind, today.key))}
          >
            <span class="box" class:on={isItemDone(it, kind, today.key)}>
              {#if isItemDone(it, kind, today.key)}<Icon icon={ICheck} size={16} />{/if}
            </span>
          </button>
          <input
            class="input"
            type="text"
            maxlength="200"
            aria-label={t('todo.form.checklist')}
            bind:value={it.title}
          />
          <button
            type="button"
            class="icon"
            aria-label={t('todo.check.up')}
            disabled={i === 0}
            onclick={() => (items = moveItem(items, i, -1))}
          >
            <Icon icon={IUp} size={18} />
          </button>
          <button
            type="button"
            class="icon"
            aria-label={t('todo.check.down')}
            disabled={i === items.length - 1}
            onclick={() => (items = moveItem(items, i, 1))}
          >
            <Icon icon={IDown} size={18} />
          </button>
          <button
            type="button"
            class="icon"
            aria-label={t('todo.check.remove')}
            onclick={() => (items = items.filter((x) => x.id !== it.id))}
          >
            <Icon icon={IX} size={18} />
          </button>
        </li>
      {/each}
    </ul>
    <div class="adder">
      <input
        class="input"
        type="text"
        maxlength="200"
        placeholder={t('todo.check.placeholder')}
        aria-label={t('todo.check.placeholder')}
        bind:value={newItem}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addItem();
          }
        }}
      />
      <button type="button" class="small" disabled={!newItem.trim()} onclick={addItem}>
        {t('todo.check.add')}
      </button>
    </div>
  </div>

  <div class="foot">
    <button type="submit" class="save">{t('todo.form.save')}</button>
    {#if existing}
      {#if canArchive(existing)}<button type="button" class="ghost" onclick={archive}>
          {t('todo.archive')}
        </button>{/if}
      <button type="button" class="ghost danger" onclick={remove}>{t('todo.delete')}</button>
    {/if}
  </div>
</form>

<style>
  .form {
    display: grid;
    gap: var(--s-4);
  }
  .back {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    color: var(--c-text-dim);
    font-size: var(--fs-md);
  }
  .field {
    display: grid;
    gap: var(--s-2);
    justify-items: start;
  }
  .lab {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .input {
    width: 100%;
    min-height: var(--tap);
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
    color-scheme: dark;
  }
  .input.narrow {
    width: 8rem;
  }
  textarea.input {
    resize: vertical;
  }
  .input[aria-invalid='true'] {
    border-color: var(--c-danger);
  }
  .err {
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
  }
  .adder {
    display: flex;
    gap: var(--s-2);
    width: 100%;
  }
  .small {
    flex: none;
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--s-2);
    width: 100%;
  }
  .items li {
    display: flex;
    align-items: center;
    gap: var(--s-1);
  }
  .ck {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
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
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-top: var(--s-2);
  }
  .save {
    min-height: var(--tap);
    padding: 0 var(--s-6);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .ghost {
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
  }
  .ghost.danger {
    color: var(--c-danger);
  }
</style>
