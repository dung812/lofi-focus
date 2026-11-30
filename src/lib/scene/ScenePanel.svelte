<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import { isLocalOnlyPack, scenes } from '$content';
  import { t } from '../i18n/index.svelte';
  import { sceneState } from './scene.svelte';
</script>

<p class="hint">{t('scenes.hint')}</p>

<ul class="list" data-testid="scene-list">
  {#each scenes() as s (s.id)}
    {@const on = sceneState.sceneId === s.id}
    <li data-scene={s.id}>
      <button
        type="button"
        class="card"
        class:on
        aria-pressed={on}
        aria-label={t('scenes.select', { name: t(s.nameKey) })}
        onclick={() => sceneState.select(s.id)}
      >
        <img src={s.thumb} alt="" width="395" height="222" loading="lazy" decoding="async" />
        <span class="meta">
          <span class="name">{t(s.nameKey)}</span>
          {#if isLocalOnlyPack(s.pack)}<span class="tag">{t('scenes.localOnly')}</span>{/if}
          {#if on}<span class="check"><Icon icon={ICheck} size={18} /></span>{/if}
        </span>
      </button>
    </li>
  {/each}
</ul>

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
</style>
