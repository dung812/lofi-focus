<script lang="ts">
  import { tracks } from '$content';
  import { t } from '../i18n/index.svelte';
  import { audio } from '../audio/audio.svelte';

  const credited = tracks().filter((x) => x.license);
</script>

<p class="hint">{t('credits.hint')}</p>
<ul>
  {#each credited as tr (tr.id)}
    <li>
      <a href={tr.sourceUrl} target="_blank" rel="noopener noreferrer" class="title">{audio.labelOf(tr)}</a>
      <span class="by">{tr.artist}</span>
      <a href={tr.license!.url} target="_blank" rel="noopener noreferrer" class="lic">
        {t('credits.license')}: {tr.license!.name}
      </a>
    </li>
  {/each}
</ul>
<p class="hint">{t('credits.legacy')}</p>

<style>
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    margin: var(--s-3) 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
  }
  li {
    display: grid;
    gap: 2px;
    padding: var(--s-3) 0;
    border-bottom: 1px solid var(--c-border);
  }
  a {
    color: inherit;
  }
  .title {
    font-size: var(--fs-md);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .by,
  .lic {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
</style>
