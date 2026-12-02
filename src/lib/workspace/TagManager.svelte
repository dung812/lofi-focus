<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IPencil from '~icons/lucide/pencil';
  import ITrash from '~icons/lucide/trash-2';
  import ICheck from '~icons/lucide/check';
  import IFilter from '~icons/lucide/list-filter';
  import { TAG_COLORS, sortTags, tagUsage, validateTagName } from '$core/tagLogic';
  import { activeTasks, taskTagMap } from '$core/todoView';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import { workspace } from './state.svelte';

  /** Tags: create, rename, recolour, delete (with undo), and jump to the tasks of a tag. */
  const tags = $derived(sortTags(data.liveTags));
  const usage = $derived(tagUsage(taskTagMap(activeTasks(data.tasks))));

  let editing = $state<string | null>(null);
  let name = $state('');
  let error = $state<string | null>(null);
  let newName = $state('');
  let newError = $state<string | null>(null);

  function edit(id: string, current: string) {
    editing = editing === id ? null : id;
    name = current;
    error = null;
  }

  function rename(id: string) {
    const err = validateTagName(name, data.liveTags, id);
    if (err) {
      error = err;
      return;
    }
    data.updateTag(id, { name });
    editing = null;
  }

  function create() {
    const err = validateTagName(newName, data.liveTags);
    if (err) {
      newError = err;
      return;
    }
    data.addTag(newName);
    newName = '';
    newError = null;
  }

  function remove(id: string, tagName: string) {
    const undo = data.removeTag(id);
    if (workspace.tagId === id) workspace.tagId = null;
    editing = null;
    todoUi.notify(t('ws.tags.deleted', { name: tagName }), undo);
  }

  function showTasks(id: string) {
    workspace.go(workspace.lastView);
    workspace.tagId = id;
  }
</script>

<div class="tags">
  <p class="intro">{t('ws.tags.intro')}</p>

  <form
    class="adder"
    onsubmit={(e) => {
      e.preventDefault();
      create();
    }}
  >
    <input
      class="input"
      type="text"
      maxlength="24"
      placeholder={t('todo.tag.new')}
      aria-label={t('todo.tag.new')}
      aria-invalid={newError !== null}
      bind:value={newName}
      oninput={() => (newError = null)}
    />
    <button type="submit" class="small" disabled={!newName.trim()}>{t('todo.tag.add')}</button>
  </form>
  {#if newError}<p class="err" role="alert">{t(newError)}</p>{/if}

  {#if tags.length === 0}
    <p class="empty">{t('ws.tags.empty')}</p>
  {:else}
    <ul class="list">
      {#each tags as tag (tag.id)}
        <li class="tag" class:open={editing === tag.id}>
          <div class="row">
            <span class="dot" style:background={tag.color} aria-hidden="true"></span>
            <span class="name">{tag.name}</span>
            <span class="count">{t('ws.tags.count', { n: usage[tag.id] ?? 0 })}</span>
            <button
              type="button"
              class="icon"
              title={t('ws.tags.show')}
              aria-label={t('ws.tags.showOf', { name: tag.name })}
              onclick={() => showTasks(tag.id)}
            >
              <Icon icon={IFilter} size={18} />
            </button>
            <button
              type="button"
              class="icon"
              aria-expanded={editing === tag.id}
              aria-label={t('ws.tags.edit', { name: tag.name })}
              onclick={() => edit(tag.id, tag.name)}
            >
              <Icon icon={IPencil} size={18} />
            </button>
          </div>
          {#if editing === tag.id}
            <div class="editor">
              <form
                class="adder"
                onsubmit={(e) => {
                  e.preventDefault();
                  rename(tag.id);
                }}
              >
                <input
                  class="input"
                  type="text"
                  maxlength="24"
                  aria-label={t('ws.tags.name')}
                  aria-invalid={error !== null}
                  bind:value={name}
                  oninput={() => (error = null)}
                />
                <button type="submit" class="small">{t('ws.tags.rename')}</button>
              </form>
              {#if error}<p class="err" role="alert">{t(error)}</p>{/if}
              <div class="swatches" role="radiogroup" aria-label={t('ws.tags.color')}>
                {#each TAG_COLORS as c (c)}
                  <button
                    type="button"
                    role="radio"
                    class="swatch"
                    aria-checked={tag.color === c}
                    aria-label={c}
                    style:--sw={c}
                    onclick={() => data.updateTag(tag.id, { color: c })}
                  >
                    {#if tag.color === c}<Icon icon={ICheck} size={16} />{/if}
                  </button>
                {/each}
              </div>
              <button type="button" class="delete" onclick={() => remove(tag.id, tag.name)}>
                <Icon icon={ITrash} size={18} />{t('ws.tags.delete')}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .tags {
    display: grid;
    gap: var(--s-3);
    align-content: start;
    max-width: 640px;
  }
  .intro,
  .empty {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .adder {
    display: flex;
    gap: var(--s-2);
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
  }
  .input[aria-invalid='true'] {
    border-color: var(--c-danger);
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
  .err {
    color: var(--c-danger);
    font-size: var(--fs-sm);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--s-2);
  }
  .tag {
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    border: 1px solid transparent;
  }
  .tag.open {
    border-color: var(--c-border);
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    padding-left: var(--s-3);
  }
  .dot {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 50%;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .count {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
    white-space: nowrap;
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
  .editor {
    display: grid;
    gap: var(--s-3);
    padding: 0 var(--s-3) var(--s-3);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-1);
  }
  .swatch {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-accent-ink);
    background: radial-gradient(circle, var(--sw) 0 15px, transparent 16px);
  }
  .delete {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    color: var(--c-danger);
  }
</style>
