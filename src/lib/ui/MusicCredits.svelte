<script lang="ts">
  import { ambiences, isLocalOnlyPack, packs, tracks } from '$content';
  import { parseSynthSrc } from '$core/synthIds';
  import { t } from '../i18n/index.svelte';
  import { audio } from '../audio/audio.svelte';

  const credited = tracks().filter((x) => x.license);
  const creditedSounds = ambiences().filter((a) => a.credit);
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
  {#each creditedSounds as a (a.id)}
    {@const c = a.credit!}
    <li data-credit-ambience={a.id}>
      <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" class="title">{c.title}</a>
      <span class="by">{t(a.nameKey)} · {c.artist}</span>
      <a href={c.license.url} target="_blank" rel="noopener noreferrer" class="lic">
        {t('credits.license')}: {c.license.name}
      </a>
    </li>
  {/each}
</ul>
{#if ambiences().some((a) => isLocalOnlyPack(a.pack))}
  <p class="hint">{t('credits.legacy')}</p>
{/if}
{#if ambiences().some((a) => parseSynthSrc(a.src))}
  <p class="hint">{t('credits.synth')}</p>
{/if}

<h3>{t('credits.packs')}</h3>
<ul data-testid="credits-packs">
  {#each packs as p (p.id)}
    <li data-pack={p.id}>
      <span class="pname">{p.name}</span>
      <span class="by">{p.enabled ? t('credits.pack.on') : t('credits.pack.off')}</span>
      <span class="lic">{p.license}</span>
    </li>
  {/each}
</ul>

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
  h3 {
    margin-top: var(--s-5);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
  }
  .pname {
    font-size: var(--fs-md);
    font-weight: 600;
  }
  .by,
  .lic {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
</style>
