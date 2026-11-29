<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ILink from '~icons/lucide/link';
  import IMore from '~icons/lucide/ellipsis';
  import { t } from '../i18n/index.svelte';
  import { data } from '../data/data.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import { presets } from './presets.svelte';

  let name = $state('');
  let menu = $state<string | null>(null);
  let renaming = $state<string | null>(null);
  let renameValue = $state('');
  /** shown when the clipboard is not available: the link to copy by hand */
  let manualLink = $state<string | null>(null);

  function save() {
    if (presets.save(name)) name = '';
  }

  function apply(id: string) {
    const p = data.livePresets.find((x) => x.id === id);
    if (!p) return;
    presets.apply(p.mix);
    todoUi.notify(t('presets.applied', { name: p.name }));
  }

  function startRename(id: string, current: string) {
    renaming = id;
    renameValue = current;
    menu = null;
  }

  function commitRename() {
    if (renaming) data.renamePreset(renaming, renameValue);
    renaming = null;
  }

  function remove(id: string, label: string) {
    const undo = data.deletePreset(id);
    menu = null;
    todoUi.notify(t('presets.deleted', { name: label }), undo);
  }

  async function copyLink(mix?: Parameters<typeof presets.link>[0]) {
    const url = presets.link(mix);
    menu = null;
    if (await presets.copy(url)) {
      manualLink = null;
      todoUi.notify(t('presets.copied'));
    } else manualLink = url;
  }
</script>

<section class="block" aria-labelledby="mx-presets" data-testid="presets">
  <h3 id="mx-presets">{t('presets.title')}</h3>

  <form
    class="saver"
    onsubmit={(e) => {
      e.preventDefault();
      save();
    }}
  >
    <input
      class="input"
      type="text"
      maxlength="40"
      placeholder={t('presets.name')}
      aria-label={t('presets.name')}
      bind:value={name}
    />
    <button type="submit" class="small primary" disabled={!name.trim()}>{t('presets.save')}</button>
  </form>

  {#if data.livePresets.length === 0}
    <p class="hint">{t('presets.empty')}</p>
  {:else}
    <ul class="list">
      {#each data.livePresets as p (p.id)}
        <li data-preset={p.id} class:active={presets.activeId === p.id}>
          {#if renaming === p.id}
            <form
              class="rename"
              onsubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
            >
              <input
                class="input"
                type="text"
                maxlength="40"
                aria-label={t('presets.rename')}
                bind:value={renameValue}
              />
              <button type="submit" class="small primary">{t('presets.renameSave')}</button>
            </form>
          {:else}
            <button
              type="button"
              class="apply"
              aria-pressed={presets.activeId === p.id}
              aria-label={t('presets.apply', { name: p.name })}
              onclick={() => apply(p.id)}
            >
              {p.name}
            </button>
            <button
              type="button"
              class="more"
              aria-expanded={menu === p.id}
              aria-label={t('presets.more', { name: p.name })}
              onclick={() => (menu = menu === p.id ? null : p.id)}
            >
              <Icon icon={IMore} size={20} />
            </button>
          {/if}
          {#if menu === p.id}
            <div class="menu">
              <button type="button" onclick={() => startRename(p.id, p.name)}>{t('presets.rename')}</button>
              <button type="button" onclick={() => copyLink(p.mix)}>{t('presets.copyLink')}</button>
              <button type="button" class="danger" onclick={() => remove(p.id, p.name)}>
                {t('presets.delete')}
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <button type="button" class="share" onclick={() => copyLink()}>
    <Icon icon={ILink} size={18} />{t('presets.copyLinkCurrent')}
  </button>
  {#if manualLink}
    <label class="manual">
      <span>{t('presets.manualCopy')}</span>
      <input
        class="input"
        type="text"
        readonly
        value={manualLink}
        onfocus={(e) => e.currentTarget.select()}
      />
    </label>
  {/if}
</section>

<style>
  .block {
    display: grid;
    gap: var(--s-2);
    padding-top: var(--s-3);
  }
  h3 {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
  }
  .saver,
  .rename {
    display: flex;
    gap: var(--s-2);
    width: 100%;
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
  .small {
    flex: none;
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .small.primary {
    background: var(--c-accent);
    border-color: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--s-1);
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-1);
  }
  .apply {
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 var(--s-4);
    text-align: left;
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li.active .apply {
    background: color-mix(in srgb, var(--c-accent) 22%, transparent);
    color: var(--c-accent);
    font-weight: 600;
  }
  .more {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .menu {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-bottom: var(--s-2);
  }
  .menu button {
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .menu .danger {
    color: var(--c-danger);
  }
  .share {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    justify-self: start;
  }
  .manual {
    display: grid;
    gap: var(--s-1);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
</style>
