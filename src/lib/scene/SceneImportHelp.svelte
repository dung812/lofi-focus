<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IClose from '~icons/lucide/x';
  import { t } from '../i18n/index.svelte';

  /** A dialog in the middle of the screen that explains how to prepare the files of a scene to import. */
  let { onclose }: { onclose: () => void } = $props();

  /**
   * Moves the dialog to <body>. Inside the side panel (which is positioned and animated) a `position: fixed` element would be
   * centred in the panel instead of in the window.
   */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  let closeButton: HTMLButtonElement | undefined = $state();
  const MINIMAL = ['day.webp', 'day.mp4'];
  const FULL = [
    'day.webp',
    'day.1080.mp4',
    'day.720.mp4',
    'night.webp',
    'night.1080.mp4',
    'night.720.mp4',
    'rain-day.webp',
    'rain-day.1080.mp4',
    'rain-day.720.mp4',
    'rain-night.webp',
    'rain-night.1080.mp4',
    'rain-night.720.mp4',
  ];

  $effect(() => {
    closeButton?.focus();
    // Esc closes only this dialog, not the panel behind it (capture phase, before the panel's own listener)
    const onkey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onclose();
    };
    window.addEventListener('keydown', onkey, true);
    return () => window.removeEventListener('keydown', onkey, true);
  });
</script>

<div
  class="backdrop"
  role="presentation"
  use:portal
  onclick={(e) => e.target === e.currentTarget && onclose()}
>
  <div
    class="dlg"
    role="dialog"
    aria-modal="true"
    aria-labelledby="scene-help-title"
    data-testid="scene-import-help"
  >
    <header>
      <h2 id="scene-help-title">{t('sceneHelp.title')}</h2>
      <button
        type="button"
        class="close"
        bind:this={closeButton}
        aria-label={t('sceneHelp.close')}
        onclick={onclose}
      >
        <Icon icon={IClose} size={22} />
      </button>
    </header>

    <div class="body">
      <p>{t('sceneHelp.intro')}</p>

      <h3>{t('sceneHelp.required.title')}</h3>
      <p>{t('sceneHelp.required.text')}</p>

      <h3>{t('sceneHelp.recommended.title')}</h3>
      <p>{t('sceneHelp.recommended.text')}</p>

      <h3>{t('sceneHelp.quality.title')}</h3>
      <p>{t('sceneHelp.quality.text')}</p>

      <h3>{t('sceneHelp.format.title')}</h3>
      <ul>
        <li>{t('sceneHelp.format.video')}</li>
        <li>{t('sceneHelp.format.poster')}</li>
        <li>{t('sceneHelp.format.size')}</li>
      </ul>

      <h3>{t('sceneHelp.example.title')}</h3>
      <div class="examples">
        <div>
          <p class="cap">{t('sceneHelp.example.minimal')}</p>
          <ul class="files" data-testid="scene-help-minimal">
            {#each MINIMAL as f (f)}<li>{f}</li>{/each}
          </ul>
        </div>
        <div>
          <p class="cap">{t('sceneHelp.example.full')}</p>
          <ul class="files" data-testid="scene-help-full">
            {#each FULL as f (f)}<li>{f}</li>{/each}
          </ul>
        </div>
      </div>

      <p class="note">{t('sceneHelp.where')}</p>
    </div>

    <footer>
      <button type="button" class="go" onclick={onclose}>{t('sceneHelp.close')}</button>
    </footer>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-overlay);
    display: grid;
    place-items: center;
    padding: var(--s-4);
    background: rgb(0 0 0 / 0.6);
    animation: fade var(--dur-base) var(--ease-out);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .dlg {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: min(560px, 100%);
    max-height: min(86dvh, 720px);
    border-radius: var(--r-lg);
    border: 1px solid var(--c-border);
    background: var(--c-surface-solid);
    color: var(--c-text);
    box-shadow: 0 16px 48px rgb(0 0 0 / 0.5);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    padding: var(--s-3) var(--s-4);
    border-bottom: 1px solid var(--c-border);
  }
  h2 {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
  }
  .close {
    display: grid;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
  }
  .body {
    overflow-y: auto;
    padding: var(--s-3) var(--s-4);
    display: grid;
    gap: var(--s-2);
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  h3 {
    margin-top: var(--s-2);
    font-size: var(--fs-md);
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding-left: var(--s-4);
    display: grid;
    gap: var(--s-1);
  }
  .examples {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: var(--s-3);
  }
  .cap {
    font-weight: 600;
    margin-bottom: var(--s-1);
  }
  .files {
    list-style: none;
    padding: var(--s-2) var(--s-3);
    border-radius: var(--r-md);
    background: var(--c-surface-raised);
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: var(--fs-xs);
    gap: 2px;
  }
  .note {
    color: var(--c-text-dim);
  }
  footer {
    display: flex;
    justify-content: flex-end;
    padding: var(--s-3) var(--s-4);
    border-top: 1px solid var(--c-border);
  }
  .go {
    min-height: var(--tap);
    padding: 0 var(--s-6);
    border-radius: var(--r-pill);
    background: var(--c-accent);
    color: var(--c-accent-ink);
    font-weight: 600;
    font-size: var(--fs-sm);
  }
</style>
