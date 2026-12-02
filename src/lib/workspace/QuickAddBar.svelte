<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IPlus from '~icons/lucide/plus';
  import IHelp from '~icons/lucide/circle-help';
  import { formatMinutes } from '$core/dates';
  import { formatDue } from '$core/dueLogic';
  import { parseQuickAdd, type QuickToken } from '$core/quickAdd';
  import type { TaskKind, TaskStatus } from '$core/taskLogic';
  import { wt as t } from './wt.svelte';
  import { data } from '../data/data.svelte';
  import { today } from '../data/today.svelte';
  import { createFromText } from '../todo/quickCreate';
  import { todoUi } from '../todo/todo.svelte';
  import { workspace } from './state.svelte';

  /** One line → one task, with the quick-add syntax (#tag !cao @mai ~30 *backlog) previewed as chips. */
  let {
    defaults,
    compact = false,
    showHelp = true,
  }: { defaults: { kind: TaskKind; status: TaskStatus }; compact?: boolean; showHelp?: boolean } = $props();

  let draft = $state('');
  let input: HTMLInputElement | undefined = $state();
  const parsed = $derived(
    draft.includes('#') || /[!@*~]/.test(draft) ? parseQuickAdd(draft, today.key) : null,
  );

  // "N" on the board asks for the field (only a new request, not one made before this bar was shown)
  let seen = workspace.addRequest;
  $effect(() => {
    if (workspace.addRequest !== seen) {
      seen = workspace.addRequest;
      input?.focus();
    }
  });

  function label(tok: QuickToken): string {
    switch (tok.type) {
      case 'tag':
        return `#${tok.value}`;
      case 'priority':
        return t(`todo.priority.${tok.value}`);
      case 'due':
        return formatDue(tok.value, today.key, t);
      case 'kind':
        return t('todo.kind.daily');
      case 'status':
        return t(`status.${tok.value}`);
      case 'estimate':
        return formatMinutes(tok.value, t);
    }
  }

  function add() {
    const created = createFromText(draft, defaults);
    if (!created) return;
    draft = '';
    // the syntax sent it somewhere else than the open view: say where
    if (
      created.kind !== defaults.kind ||
      (created.kind === 'seasonal' && created.status !== defaults.status)
    ) {
      const where = created.kind === 'daily' ? t('todo.kind.daily') : t(`status.${created.status}`);
      todoUi.notify(t('ws.addedTo', { title: created.title, where }));
    }
  }
</script>

<form
  class="quick"
  class:compact
  onsubmit={(e) => {
    e.preventDefault();
    add();
  }}
>
  <div class="row">
    <input
      bind:this={input}
      class="input"
      type="text"
      maxlength="260"
      enterkeyhint="done"
      placeholder={t('ws.add.placeholder')}
      aria-label={t('todo.add.label')}
      aria-describedby="ws-add-hint"
      bind:value={draft}
      onkeydown={(e) => {
        if (e.key === 'Escape' && draft) {
          e.stopPropagation();
          draft = '';
        }
      }}
    />
    <button type="submit" class="add" disabled={!draft.trim()} aria-label={t('todo.add.button')}>
      <Icon icon={IPlus} size={20} /><span class="lbl">{t('todo.add.button')}</span>
    </button>
    {#if showHelp}
      <button
        type="button"
        class="help"
        title={t('ws.add.syntax')}
        aria-label={t('ws.add.syntax')}
        onclick={() => workspace.show(null, 'guide')}
      >
        <Icon icon={IHelp} size={20} />
      </button>
    {/if}
  </div>
  <p id="ws-add-hint" class="hint" aria-live="polite">
    {#if parsed && parsed.tokens.length}
      {#each parsed.tokens as tok, i (i)}
        <span
          class="tok {tok.type}"
          style:--tag={tok.type === 'tag' ? data.tagByName(tok.value)?.color : undefined}
        >
          {label(tok)}
        </span>
      {/each}
    {:else if !compact}
      {t('ws.add.hint')}
    {/if}
  </p>
</form>

<style>
  .quick {
    display: grid;
    gap: var(--s-1);
  }
  .row {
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
  .add {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: var(--s-1);
    min-height: var(--tap);
    min-width: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    justify-content: center;
  }
  .compact .lbl {
    display: none;
  }
  .help {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .hint {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-1);
    min-height: 1.4em;
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  /* Small screens: no reserved empty line under the input; the chips line appears while typing a token. */
  .compact .hint:empty {
    display: none;
  }
  .tok {
    padding: 0 var(--s-2);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    color: var(--c-text);
  }
  .tok.tag {
    color: var(--tag, var(--c-text));
  }
  .tok.priority {
    color: var(--c-prio-2);
  }
  .tok.due {
    color: var(--c-prio-1);
  }
</style>
