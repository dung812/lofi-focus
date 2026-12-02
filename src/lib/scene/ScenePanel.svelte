<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IUpload from '~icons/lucide/upload';
  import IHelp from '~icons/lucide/circle-help';
  import ITrash from '~icons/lucide/trash-2';
  import ILoader from '~icons/lucide/loader-circle';
  import { isLocalOnlyPack, type SceneDef } from '$content';
  import { planSceneImport, VARIANT_STEMS } from '$core/sceneImport';
  import { t } from '../i18n/index.svelte';
  import { todoUi } from '../todo/todo.svelte';
  import SceneImportHelp from './SceneImportHelp.svelte';
  import { importedScenes } from './imported.svelte';
  import { sceneState } from './scene.svelte';

  const nameOf = (s: SceneDef) => s.name ?? t(s.nameKey);

  let picker: HTMLInputElement | undefined = $state();
  /** the files the person chose, waiting for a name and a confirmation */
  let chosen = $state.raw<File[]>([]);
  let name = $state('');
  let confirmRemove = $state<string | null>(null);
  let helpOpen = $state(false);
  let helpLink: HTMLButtonElement | undefined = $state();
  function closeHelp() {
    helpOpen = false;
    helpLink?.focus();
  }

  const plan = $derived(
    chosen.length > 0
      ? planSceneImport(chosen.map((f) => ({ name: f.name, size: f.size, type: f.type })))
      : null,
  );
  const variantLabel = (key: keyof typeof VARIANT_STEMS) => t(`sceneImport.variant.${key}`);

  function picked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    chosen = [...(input.files ?? [])];
    importedScenes.error = null;
    if (!name) name = t('sceneImport.defaultName');
    input.value = ''; // the same files can be chosen again
  }

  async function doImport() {
    const id = await importedScenes.importFiles(chosen, name);
    if (!id) return;
    sceneState.select(id);
    chosen = [];
    name = '';
    todoUi.notify(t('sceneImport.done'));
  }

  function cancel() {
    chosen = [];
    importedScenes.error = null;
  }
</script>

<p class="hint">{t('scenes.hint')}</p>

<ul class="list" data-testid="scene-list">
  {#each sceneState.all as s (s.id)}
    {@const on = sceneState.sceneId === s.id}
    {@const busy = on && sceneState.loading}
    <li data-scene={s.id}>
      <button
        type="button"
        class="card"
        class:on
        aria-pressed={on}
        aria-busy={busy}
        aria-label={t('scenes.select', { name: nameOf(s) })}
        onclick={() => sceneState.select(s.id)}
      >
        <img src={s.thumb} alt="" width="395" height="222" loading="lazy" decoding="async" />
        <span class="meta">
          <span class="name">{nameOf(s)}</span>
          {#if s.imported}
            <span class="tag">{t('scenes.imported')}</span>
          {:else if isLocalOnlyPack(s.pack)}
            <span class="tag">{t('scenes.localOnly')}</span>
          {/if}
          {#if busy}
            <span class="check spin" data-testid="scene-card-loading"><Icon icon={ILoader} size={18} /></span>
          {:else if on}
            <span class="check"><Icon icon={ICheck} size={18} /></span>
          {/if}
        </span>
      </button>
      {#if s.imported}
        {#if confirmRemove === s.id}
          <div class="confirm" role="alert">
            <span>{t('scenes.removeConfirm', { name: nameOf(s) })}</span>
            <button
              type="button"
              class="ghost danger"
              onclick={() => {
                confirmRemove = null;
                void importedScenes.remove(s.id);
              }}
            >
              {t('scenes.remove')}
            </button>
            <button type="button" class="ghost" onclick={() => (confirmRemove = null)}>
              {t('sync.cancel')}
            </button>
          </div>
        {:else}
          <button
            type="button"
            class="trash"
            aria-label={t('scenes.removeAria', { name: nameOf(s) })}
            onclick={() => (confirmRemove = s.id)}
          >
            <Icon icon={ITrash} size={18} />
          </button>
        {/if}
      {/if}
    </li>
  {/each}
</ul>

<section class="import" data-testid="scene-import">
  <h3>{t('sceneImport.title')}</h3>
  <p class="hint">{t('sceneImport.hint')}</p>
  <button
    type="button"
    class="link"
    bind:this={helpLink}
    aria-haspopup="dialog"
    onclick={() => (helpOpen = true)}
  >
    <Icon icon={IHelp} size={18} />{t('sceneHelp.link')}
  </button>
  <input
    bind:this={picker}
    type="file"
    class="file"
    multiple
    accept=".mp4,.webp,video/mp4,image/webp"
    data-testid="scene-import-input"
    aria-hidden="true"
    tabindex="-1"
    onchange={picked}
  />
  {#if !plan}
    <button type="button" class="go" onclick={() => picker?.click()}>
      <Icon icon={IUpload} size={18} />{t('sceneImport.pick')}
    </button>
  {:else if plan.ok}
    <p class="found" data-testid="scene-import-found">
      {t('sceneImport.found', {
        files: plan.files.length,
        variants: plan.variants.map(variantLabel).join(', '),
      })}
    </p>
    <label class="field">
      <span>{t('sceneImport.name')}</span>
      <input type="text" bind:value={name} maxlength="40" />
    </label>
    <div class="btns">
      <button type="button" class="go" disabled={importedScenes.busy} onclick={doImport}>
        {t('sceneImport.import')}
      </button>
      <button type="button" class="ghost" onclick={cancel}>{t('sync.cancel')}</button>
    </div>
  {:else}
    <p class="warn" role="alert" data-testid="scene-import-error">{t(plan.error)}</p>
    <div class="btns">
      <button type="button" class="go" onclick={() => picker?.click()}>{t('sceneImport.pickAgain')}</button>
      <button type="button" class="ghost" onclick={cancel}>{t('sync.cancel')}</button>
    </div>
  {/if}
  {#if importedScenes.error}
    <p class="warn" role="alert" data-testid="scene-import-error">{t(importedScenes.error)}</p>
  {/if}
</section>

{#if helpOpen}<SceneImportHelp onclose={closeHelp} />{/if}

<style>
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    margin: var(--s-2) 0 var(--s-3);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--s-3);
  }
  li {
    position: relative;
  }
  .card {
    display: grid;
    width: 100%;
    gap: var(--s-2);
    padding: var(--s-2);
    border-radius: var(--r-lg);
    border: 2px solid transparent;
    background: var(--c-surface-raised);
    text-align: left;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .card:active {
    transform: scale(0.985);
  }
  .card.on {
    border-color: var(--c-accent);
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-radius: var(--r-md);
    background: var(--c-bg);
  }
  .meta {
    display: flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-2);
  }
  .name {
    flex: 1;
    font-family: var(--font-display);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .tag {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
    border: 1px solid var(--c-border);
    border-radius: var(--r-pill);
    padding: 2px var(--s-2);
  }
  .check {
    display: grid;
    place-items: center;
    color: var(--c-accent);
  }
  .spin :global(svg) {
    animation: scene-spin var(--dur-spin) linear infinite;
  }
  @keyframes scene-spin {
    to {
      transform: rotate(1turn);
    }
  }
  .trash {
    position: absolute;
    top: var(--s-3);
    right: var(--s-3);
    display: grid;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    border-radius: 50%;
    background: rgb(0 0 0 / 0.55);
    color: #fff;
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-2);
    padding: var(--s-2) var(--s-3);
    margin-top: var(--s-2);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-size: var(--fs-sm);
  }
  .confirm span {
    flex: 1 1 100%;
    overflow-wrap: anywhere;
  }
  .import {
    display: grid;
    gap: var(--s-2);
    margin-top: var(--s-5);
    padding-top: var(--s-4);
    border-top: 1px solid var(--c-border);
  }
  h3 {
    font-family: var(--font-display);
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .link {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    justify-self: start;
    min-height: var(--tap);
    color: var(--c-accent);
    font-size: var(--fs-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .file {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .found {
    font-size: var(--fs-sm);
    overflow-wrap: anywhere;
  }
  .field {
    display: grid;
    gap: var(--s-1);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .field input {
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-md);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
  }
  .btns {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
  }
  .go,
  .ghost {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-5);
    border-radius: var(--r-pill);
    font-size: var(--fs-sm);
  }
  .go {
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
  }
  .go:disabled {
    opacity: 0.5;
  }
  .ghost {
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
  }
  .ghost.danger {
    color: var(--c-danger);
  }
  .warn {
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    color: var(--c-danger);
    font-size: var(--fs-sm);
    overflow-wrap: anywhere;
  }
</style>
