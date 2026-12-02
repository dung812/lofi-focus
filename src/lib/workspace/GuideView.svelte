<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IChevron from '~icons/lucide/chevron-down';
  import { wt as t } from './wt.svelte';
  import { GUIDE } from './guide';

  /** How to classify and organise tasks; the first section starts open. */
  let open = $state<string[]>([GUIDE[0]!.id]);
  const all = $derived(open.length === GUIDE.length);

  function toggle(id: string) {
    open = open.includes(id) ? open.filter((x) => x !== id) : [...open, id];
  }
</script>

<div class="guide">
  <div class="top">
    <p class="intro">{t('guide.intro')}</p>
    <button type="button" class="all" onclick={() => (open = all ? [] : GUIDE.map((s) => s.id))}>
      {all ? t('guide.collapseAll') : t('guide.expandAll')}
    </button>
  </div>
  {#each GUIDE as sec (sec.id)}
    {@const isOpen = open.includes(sec.id)}
    <section class="sec" class:open={isOpen}>
      <h3>
        <button
          type="button"
          class="head"
          aria-expanded={isOpen}
          aria-controls="guide-{sec.id}"
          onclick={() => toggle(sec.id)}
        >
          <span class="txt">
            <span class="title">{t(`guide.${sec.id}.title`)}</span>
            <span class="sum">{t(`guide.${sec.id}.summary`)}</span>
          </span>
          <span class="chev"><Icon icon={IChevron} size={20} /></span>
        </button>
      </h3>
      {#if isOpen}
        <ul id="guide-{sec.id}" class="items">
          {#each Array.from({ length: sec.items }, (_, i) => i + 1) as n (n)}
            <li>
              {#if sec.code}
                <code>{t(`guide.${sec.id}.${n}.lead`)}</code>
              {:else}
                <strong>{t(`guide.${sec.id}.${n}.lead`)}</strong>
              {/if}
              <span>{t(`guide.${sec.id}.${n}.text`)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
</div>

<style>
  .guide {
    display: grid;
    gap: var(--s-2);
    align-content: start;
    max-width: 760px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    margin-bottom: var(--s-2);
  }
  .intro {
    flex: 1;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .all {
    flex: none;
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .sec {
    border-radius: var(--r-lg);
    background: var(--c-surface-raised);
    border: 1px solid transparent;
  }
  .sec.open {
    border-color: var(--c-border);
  }
  h3 {
    font: inherit;
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    width: 100%;
    min-height: calc(var(--tap) + var(--s-3));
    padding: var(--s-2) var(--s-3) var(--s-2) var(--s-4);
    text-align: left;
  }
  .txt {
    flex: 1;
    display: grid;
    gap: 2px;
  }
  .title {
    font-family: var(--font-display);
    font-size: var(--fs-md);
  }
  .sec.open .title {
    color: var(--c-accent);
  }
  .sum {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .chev {
    display: grid;
    color: var(--c-text-dim);
    transition: transform var(--dur-base) var(--ease-out);
  }
  .sec.open .chev {
    transform: rotate(180deg);
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0 var(--s-4) var(--s-4);
    display: grid;
    gap: var(--s-3);
  }
  .items li {
    display: grid;
    gap: 2px;
    padding-left: var(--s-4);
    position: relative;
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  .items li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.6em;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--c-accent);
  }
  code {
    justify-self: start;
    padding: 0 var(--s-2);
    border-radius: var(--r-sm);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
    font-size: var(--fs-sm);
    color: var(--c-prio-1);
  }
  strong {
    font-weight: 600;
  }
  span {
    color: var(--c-text);
  }
  .sum {
    color: var(--c-text-dim);
  }
</style>
