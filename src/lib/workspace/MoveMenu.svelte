<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import ICheck from '~icons/lucide/check';
  import IPlay from '~icons/lucide/play';
  import INext from '~icons/lucide/arrow-right';
  import { BOARD_STATUSES } from '$core/boardLogic';
  import type { TaskStatus } from '$core/taskLogic';
  import { wt as t } from './wt.svelte';

  /**
   * A card's action menu (its ⋯ button, or a long press): focus on it, send it to the next column, or pick any column.
   * On a phone this is the only button a card shows, so every card action must be reachable from here.
   */
  let {
    title,
    current,
    next,
    canFocus,
    onpick,
    onfocus,
    onclose,
  }: {
    title: string;
    current: TaskStatus;
    next: TaskStatus | null;
    canFocus: boolean;
    onpick: (s: TaskStatus) => void;
    onfocus: () => void;
    onclose: () => void;
  } = $props();

  let menu: HTMLDivElement | undefined = $state();
  $effect(() => menu?.querySelector<HTMLButtonElement>('button.opt')?.focus());
</script>

<!-- data-ws-sub: the board's keyboard shortcuts leave this dialog alone; it handles Escape itself -->
<div
  class="wrap"
  data-ws-sub
  role="presentation"
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onclose();
    }
  }}
>
  <button type="button" class="scrim" tabindex="-1" aria-label={t('panel.close')} onclick={onclose}></button>
  <div class="menu" role="dialog" aria-modal="true" aria-label={t('ws.board.menu')} bind:this={menu}>
    <p class="name">{title}</p>
    {#if canFocus || next}
      <div class="quick">
        {#if canFocus}
          <button type="button" class="opt main" onclick={onfocus}>
            <Icon icon={IPlay} size={18} />{t('todo.startFocus')}
          </button>
        {/if}
        {#if next}
          <button type="button" class="opt main s-{next}" onclick={() => onpick(next)}>
            <Icon icon={next === 'done' ? ICheck : INext} size={18} />{t('ws.board.next', {
              column: t(`status.${next}`),
            })}
          </button>
        {/if}
      </div>
    {/if}
    <p class="head">{t('ws.board.moveTo')}</p>
    {#each BOARD_STATUSES as s (s)}
      <button type="button" class="opt s-{s}" class:on={s === current} onclick={() => onpick(s)}>
        <span class="dot"></span>{t(`status.${s}`)}
        {#if s === current}<Icon icon={ICheck} size={18} />{/if}
      </button>
    {/each}
    <button type="button" class="cancel" onclick={onclose}>{t('ws.cancel')}</button>
  </div>
</div>

<style>
  .wrap {
    position: fixed;
    inset: 0;
    z-index: var(--z-drag);
    display: grid;
    place-items: center;
    padding: var(--s-4);
  }
  .scrim {
    position: absolute;
    inset: 0;
    background: var(--c-scrim);
    cursor: default;
  }
  .menu {
    position: relative;
    width: min(100%, 340px);
    display: grid;
    gap: var(--s-1);
    padding: var(--s-4);
    border-radius: var(--r-lg);
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
  }
  .name {
    margin-bottom: var(--s-2);
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .quick {
    display: grid;
    gap: var(--s-1);
    padding-bottom: var(--s-2);
    margin-bottom: var(--s-1);
    border-bottom: 1px solid var(--c-border);
  }
  .opt.main :global(svg) {
    margin-left: 0;
    color: var(--c-accent);
  }
  .opt.main.s-done :global(svg) {
    color: var(--c-ok);
  }
  .head {
    padding: 0 var(--s-3);
    color: var(--c-text-dim);
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .opt {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-md);
    text-align: left;
  }
  .opt:hover,
  .opt.on {
    background: var(--c-surface-raised);
  }
  .opt :global(svg) {
    margin-left: auto;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: currentColor;
  }
  .s-backlog .dot {
    background: var(--c-status-backlog);
  }
  .s-todo .dot {
    background: var(--c-status-todo);
  }
  .s-doing .dot {
    background: var(--c-status-doing);
  }
  .s-done .dot {
    background: var(--c-status-done);
  }
  .cancel {
    min-height: var(--tap);
    margin-top: var(--s-2);
    border-radius: var(--r-pill);
    border: 1px solid var(--c-border);
  }
</style>
