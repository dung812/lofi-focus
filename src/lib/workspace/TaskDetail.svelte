<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Chip from '../ui/Chip.svelte';
  import IBack from '~icons/lucide/chevron-left';
  import IClose from '~icons/lucide/x';
  import IUp from '~icons/lucide/arrow-up';
  import IDown from '~icons/lucide/arrow-down';
  import IX from '~icons/lucide/x';
  import ICheck from '~icons/lucide/check';
  import IPlay from '~icons/lucide/play';
  import IUndo from '~icons/lucide/undo-2';
  import { canArchive } from '$core/archiveLogic';
  import { isItemDone, moveItem, toDraft } from '$core/checklistLogic';
  import { ALL_DAYS, formatMinutes, toggleDay, weekdayShortKey } from '$core/dates';
  import { formatLongDate, quickDueOptions } from '$core/dueLogic';
  import { newId } from '$core/ids';
  import { sortTags } from '$core/tagLogic';
  import { isDoneToday, type TaskKind, type TaskStatus } from '$core/taskLogic';
  import type { TaskInput } from '$core/taskOps';
  import { dateKey } from '$core/dates';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { archiveOne, focusOn, removeTask } from './actions';

  /**
   * Details of one task, saved as you go (no Save button): choices are written at once, typed text after a short pause
   * and when the field loses focus. "Undo changes" puts back the task and its checklist as they were when the details
   * were opened.
   */
  let { id, wide, onback }: { id: string; wide: boolean; onback: () => void } = $props();

  const TYPE_DELAY = 500;
  const STATUSES: TaskStatus[] = ['backlog', 'todo', 'doing', 'done'];

  const task = $derived(data.task(id));
  // the version to go back to (taken once, when the details open for this task)
  // svelte-ignore state_referenced_locally
  let snap = data.snapshot(id);
  let dirty = $state(false);

  // svelte-ignore state_referenced_locally
  let title = $state(task?.title ?? '');
  // svelte-ignore state_referenced_locally
  let note = $state(task?.note ?? '');
  // svelte-ignore state_referenced_locally
  let estimate = $state<number | null>(task?.estimateMin ?? null);
  let newTag = $state('');
  let newItem = $state('');
  let titleError = $state(false);

  const items = $derived(data.itemsOf(id));
  const tags = $derived(sortTags(data.liveTags));
  const totals = $derived(data.totals[id]);
  const done = $derived(task ? isDoneToday(task, data.todayChecks) : false);
  const fmt = (sec: number) => formatMinutes(Math.max(1, Math.round(sec / 60)), t);

  // pending "save after typing" timers by field (not state: nothing on screen depends on them)
  const timers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};

  function set(patch: Partial<TaskInput>) {
    if (!task) return;
    data.updateTask(id, patch);
    dirty = true;
  }

  function later(key: string, fn: () => void) {
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      timers[key] = undefined;
      fn();
    }, TYPE_DELAY);
  }
  function flush(key: string, fn: () => void) {
    if (timers[key] === undefined) return;
    clearTimeout(timers[key]);
    timers[key] = undefined;
    fn();
  }

  const saveTitle = () => {
    if (title.trim() && task && title.trim() !== task.title) set({ title });
  };
  const saveNote = () => {
    if (task && note !== task.note) set({ note });
  };
  const saveEstimate = () => {
    const v = estimate === null || String(estimate).trim() === '' ? null : Number(estimate);
    const est = v !== null && Number.isFinite(v) && v > 0 ? v : null;
    if (task && est !== task.estimateMin) set({ estimateMin: est });
  };

  onDestroy(() => {
    flush('title', saveTitle);
    flush('note', saveNote);
    flush('estimate', saveEstimate);
  });

  function undo() {
    if (!snap) return;
    for (const k of Object.keys(timers)) {
      clearTimeout(timers[k]);
      timers[k] = undefined;
    }
    data.restoreSnapshot(snap);
    title = snap.task.title;
    note = snap.task.note;
    estimate = snap.task.estimateMin;
    titleError = false;
    snap = data.snapshot(id);
    dirty = false;
  }

  function toggleTag(tagId: string) {
    if (!task) return;
    set({
      tagIds: task.tagIds.includes(tagId) ? task.tagIds.filter((x) => x !== tagId) : [...task.tagIds, tagId],
    });
  }
  function createTag() {
    if (!task || !newTag.trim()) return;
    const [tagId] = data.ensureTags([newTag]);
    newTag = '';
    if (tagId && !task.tagIds.includes(tagId)) set({ tagIds: [...task.tagIds, tagId] });
  }

  /* checklist: every change goes through the same draft → diff → save path as the old form */
  function saveItems(draft: ReturnType<typeof toDraft>) {
    data.saveChecklist(id, draft);
    dirty = true;
  }
  function addItem() {
    const text = newItem.trim();
    if (!text) return;
    saveItems([...toDraft(items), { id: newId(), title: text, doneOn: null }]);
    newItem = '';
  }
  function renameItem(itemId: string, value: string) {
    saveItems(toDraft(items).map((d) => (d.id === itemId ? { ...d, title: value } : d)));
  }
</script>

{#if task}
  <article class="detail" aria-label={t('ws.detail.label', { title: task.title })}>
    <header class="bar">
      {#if !wide}
        <button type="button" class="icon" aria-label={t('ws.detail.back')} onclick={onback}>
          <Icon icon={IBack} size={22} />
        </button>
      {/if}
      <span class="saved">{dirty ? t('ws.detail.saved') : t('ws.detail.autosave')}</span>
      {#if dirty}
        <button type="button" class="undo" onclick={undo}>
          <Icon icon={IUndo} size={18} />{t('ws.detail.undo')}
        </button>
      {/if}
      {#if wide}
        <button type="button" class="icon" aria-label={t('ws.detail.close')} onclick={onback}>
          <Icon icon={IClose} size={20} />
        </button>
      {/if}
    </header>

    <div class="scroll">
      <label class="field">
        <span class="sr-only">{t('todo.form.title')}</span>
        <textarea
          class="title"
          rows="2"
          maxlength="200"
          aria-label={t('todo.form.title')}
          aria-invalid={titleError}
          bind:value={title}
          oninput={() => {
            titleError = !title.trim();
            later('title', saveTitle);
          }}
          onblur={() => {
            flush('title', saveTitle);
            if (!title.trim()) {
              title = task.title;
              titleError = false;
            }
          }}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.currentTarget as HTMLTextAreaElement).blur();
            }
          }}></textarea>
        {#if titleError}<span class="err" role="alert">{t('todo.form.titleRequired')}</span>{/if}
      </label>

      <div class="main-acts">
        {#if !done}
          <button type="button" class="primary" onclick={() => focusOn(id)}>
            <Icon icon={IPlay} size={18} />{t('ws.detail.focus')}
          </button>
        {/if}
        <button type="button" class="ghost" aria-pressed={done} onclick={() => data.toggleDone(id)}>
          <Icon icon={ICheck} size={18} />{done ? t('ws.detail.reopen') : t('ws.detail.markDone')}
        </button>
      </div>

      <div class="field">
        <span class="lab">{t('todo.form.kind')}</span>
        <Segmented
          label={t('todo.form.kind')}
          value={task.kind}
          options={[
            { value: 'seasonal', label: t('todo.kind.seasonal') },
            { value: 'daily', label: t('todo.kind.daily') },
          ]}
          onchange={(k: TaskKind) => set({ kind: k, weekdays: task.weekdays || ALL_DAYS })}
        />
        <span class="hint">{task.kind === 'daily' ? t('ws.hint.daily') : t('ws.hint.seasonal')}</span>
      </div>

      {#if task.kind === 'daily'}
        <div class="field">
          <span class="lab">{t('todo.form.weekdays')}</span>
          <div class="chips">
            {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}
              <Chip
                on={(task.weekdays & (1 << i)) !== 0}
                onclick={() => set({ weekdays: toggleDay(task.weekdays, i) || task.weekdays })}
              >
                {t(weekdayShortKey(i))}
              </Chip>
            {/each}
          </div>
        </div>
      {:else}
        <div class="field">
          <span class="lab">{t('todo.form.status')}</span>
          <div class="chips" role="group" aria-label={t('todo.form.status')}>
            {#each STATUSES as s (s)}
              <Chip on={task.status === s} onclick={() => set({ status: s })}>{t(`status.${s}`)}</Chip>
            {/each}
          </div>
        </div>
        <div class="field">
          <label class="lab" for="ws-due">{t('todo.form.due')}</label>
          <input
            id="ws-due"
            class="input narrow"
            type="date"
            value={task.dueDate ?? ''}
            onchange={(e) => set({ dueDate: e.currentTarget.value || null })}
          />
          <div class="chips">
            {#each quickDueOptions(today.key) as q (q.labelKey)}
              <Chip on={task.dueDate === q.key} onclick={() => set({ dueDate: q.key })}>{t(q.labelKey)}</Chip>
            {/each}
            {#if task.dueDate}<Chip onclick={() => set({ dueDate: null })}>{t('todo.form.noDue')}</Chip>{/if}
          </div>
        </div>
      {/if}

      <div class="field">
        <span class="lab">{t('todo.form.priority')}</span>
        <Segmented
          label={t('todo.form.priority')}
          value={String(task.priority)}
          options={['0', '1', '2'].map((p) => ({ value: p, label: t(`todo.priority.${p}`) }))}
          onchange={(p) => set({ priority: Number(p) })}
        />
      </div>

      <label class="field">
        <span class="lab">{t('todo.form.estimate')}</span>
        <input
          class="input narrow"
          type="number"
          min="1"
          max="1440"
          inputmode="numeric"
          bind:value={estimate}
          oninput={() => later('estimate', saveEstimate)}
          onblur={() => flush('estimate', saveEstimate)}
        />
      </label>

      <div class="field">
        <span class="lab">{t('todo.form.tags')}</span>
        {#if tags.length}
          <div class="chips">
            {#each tags as tag (tag.id)}
              <Chip on={task.tagIds.includes(tag.id)} color={tag.color} onclick={() => toggleTag(tag.id)}>
                {tag.name}
              </Chip>
            {/each}
          </div>
        {/if}
        <div class="adder">
          <input
            class="input"
            type="text"
            maxlength="24"
            placeholder={t('todo.tag.new')}
            aria-label={t('todo.tag.new')}
            bind:value={newTag}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                createTag();
              }
            }}
          />
          <button type="button" class="small" disabled={!newTag.trim()} onclick={createTag}>
            {t('todo.tag.add')}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="lab">{t('todo.form.checklist')}</span>
        {#if items.length}
          <ul class="items">
            {#each items as it, i (it.id)}
              {@const on = isItemDone(it, task.kind, today.key)}
              <li>
                <button
                  type="button"
                  class="ck"
                  aria-pressed={on}
                  aria-label={t('todo.check.toggle')}
                  onclick={() => {
                    data.toggleItem(id, it.id);
                    dirty = true;
                  }}
                >
                  <span class="box" class:on>
                    {#if on}<Icon icon={ICheck} size={16} />{/if}
                  </span>
                </button>
                <input
                  class="input"
                  class:struck={on}
                  type="text"
                  maxlength="200"
                  aria-label={t('todo.form.checklist')}
                  value={it.title}
                  onchange={(e) => renameItem(it.id, e.currentTarget.value)}
                  onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
                />
                <button
                  type="button"
                  class="icon"
                  aria-label={t('todo.check.up')}
                  disabled={i === 0}
                  onclick={() => saveItems(moveItem(toDraft(items), i, -1))}
                >
                  <Icon icon={IUp} size={18} />
                </button>
                <button
                  type="button"
                  class="icon"
                  aria-label={t('todo.check.down')}
                  disabled={i === items.length - 1}
                  onclick={() => saveItems(moveItem(toDraft(items), i, 1))}
                >
                  <Icon icon={IDown} size={18} />
                </button>
                <button
                  type="button"
                  class="icon"
                  aria-label={t('todo.check.remove')}
                  onclick={() => saveItems(toDraft(items).filter((d) => d.id !== it.id))}
                >
                  <Icon icon={IX} size={18} />
                </button>
              </li>
            {/each}
          </ul>
        {/if}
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

      <label class="field">
        <span class="lab">{t('todo.form.note')}</span>
        <textarea
          class="input"
          rows="3"
          maxlength="2000"
          bind:value={note}
          oninput={() => later('note', saveNote)}
          onblur={() => flush('note', saveNote)}></textarea>
      </label>

      <p class="info">
        {#if totals && totals.totalCount > 0}
          {t('todo.sessionsTotal')}: {t('todo.sessions', {
            count: totals.totalCount,
            time: fmt(totals.totalSec),
          })}
          {#if totals.todayCount > 0}
            · {t('todo.sessionsToday')}: {t('todo.sessions', {
              count: totals.todayCount,
              time: fmt(totals.todaySec),
            })}
          {/if}
          <br />
        {/if}
        {t('ws.detail.created', { date: formatLongDate(dateKey(new Date(task.createdAt)), t) })}
      </p>

      <div class="foot">
        {#if canArchive(task)}
          <button type="button" class="ghost" onclick={() => archiveOne(id)}>{t('todo.archive')}</button>
        {/if}
        <button type="button" class="ghost danger" onclick={() => removeTask(id)}>{t('todo.delete')}</button>
      </div>
    </div>
  </article>
{/if}

<style>
  .detail {
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s-2);
    min-height: calc(var(--tap) + var(--s-2));
    padding: 0 var(--s-2);
    border-bottom: 1px solid var(--c-border);
  }
  .saved {
    flex: 1;
    padding-left: var(--s-2);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .undo {
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: grid;
    align-content: start;
    gap: var(--s-4);
    padding: var(--s-4) var(--s-4) var(--s-6);
  }
  .title {
    width: 100%;
    min-height: var(--tap);
    padding: var(--s-2);
    border-radius: var(--r-sm);
    border: 1px solid transparent;
    background: transparent;
    color: var(--c-text);
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    line-height: 1.3;
    resize: none;
    field-sizing: content;
  }
  .title:hover,
  .title:focus {
    border-color: var(--c-border);
    background: var(--c-surface-raised);
  }
  .title[aria-invalid='true'] {
    border-color: var(--c-danger);
  }
  .err {
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .main-acts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
  }
  .primary,
  .ghost {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    font-weight: 600;
  }
  .primary {
    background: var(--c-accent);
    color: var(--c-accent-ink);
  }
  .ghost {
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    font-weight: 400;
  }
  .ghost[aria-pressed='true'] {
    color: var(--c-ok);
  }
  .ghost.danger {
    color: var(--c-danger);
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
  .hint {
    font-size: var(--fs-xs);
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
    width: auto;
    min-width: 9rem;
  }
  .input.struck {
    color: var(--c-text-dim);
    text-decoration: line-through;
  }
  textarea.input {
    resize: vertical;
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
    gap: var(--s-1);
    width: 100%;
  }
  .items li {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .ck,
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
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
  .info {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
  }
</style>
