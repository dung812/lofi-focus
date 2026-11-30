<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import IMixer from '~icons/lucide/sliders-horizontal';
  import IScenes from '~icons/lucide/film';
  import IFocus from '~icons/lucide/timer';
  import IStats from '~icons/lucide/chart-column';
  import ISettings from '~icons/lucide/settings';
  import ISun from '~icons/lucide/sun';
  import IMoon from '~icons/lucide/moon';
  import IMax from '~icons/lucide/maximize';
  import IMin from '~icons/lucide/minimize';
  import { scenes } from '$content';
  import { t } from '../i18n/index.svelte';
  import { panels, type PanelId } from './panels.svelte';
  import { settings } from '../data/settings.svelte';
  import { viewport } from './viewport.svelte';

  const items: {
    id: PanelId;
    icon: typeof IMixer;
    key: 'dock.mixer' | 'dock.scenes' | 'dock.focus' | 'dock.stats' | 'dock.settings';
    /** shown only when the build has more than one scene */
    needsScenes?: boolean;
  }[] = [
    { id: 'mixer', icon: IMixer, key: 'dock.mixer' },
    { id: 'scenes', icon: IScenes, key: 'dock.scenes', needsScenes: true },
    { id: 'focus', icon: IFocus, key: 'dock.focus' },
    { id: 'stats', icon: IStats, key: 'dock.stats' },
    { id: 'settings', icon: ISettings, key: 'dock.settings' },
  ];

  let fullscreen = $state(false);
  const canFullscreen = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

  $effect(() => {
    const on = () => (fullscreen = !!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  });

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      /* trình duyệt từ chối: bỏ qua */
    }
  }
</script>

<!-- Dock ngang dưới cùng khi màn dọc (điện thoại, tablet dọc); dọc bên trái khi màn ngang -->
<nav
  class="dock"
  data-mode={viewport.orientation === 'portrait' ? 'bottom' : 'side'}
  aria-label={t('app.name')}
>
  <div class="group">
    {#each items.filter((i) => !i.needsScenes || scenes().length > 1) as it (it.id)}
      <button
        type="button"
        class="btn"
        class:on={panels.open === it.id}
        aria-pressed={panels.open === it.id}
        aria-label={t(it.key)}
        title={t(it.key)}
        data-coach={it.id === 'mixer' || it.id === 'focus' ? it.id : undefined}
        onclick={() => panels.toggle(it.id)}
      >
        <Icon icon={it.icon} />
        <span class="cap">{t(it.key)}</span>
      </button>
    {/each}
  </div>
  <div class="group">
    <button
      type="button"
      class="btn"
      aria-label={t('dock.toggleDay')}
      title={t('dock.toggleDay')}
      data-coach="daynight"
      onclick={() => settings.toggleTimeOfDay()}
    >
      <Icon icon={settings.timeOfDay === 'day' ? ISun : IMoon} />
      <span class="cap">{settings.timeOfDay === 'day' ? t('dock.day') : t('dock.night')}</span>
    </button>
    <!-- Not on phones: no room for a sixth item, and the installed app is already full-screen. -->
    {#if canFullscreen && viewport.layout !== 'phone'}
      <button
        type="button"
        class="btn"
        aria-label={fullscreen ? t('dock.exitFullscreen') : t('dock.fullscreen')}
        title={fullscreen ? t('dock.exitFullscreen') : t('dock.fullscreen')}
        onclick={toggleFullscreen}
      >
        <Icon icon={fullscreen ? IMin : IMax} />
        <span class="cap">{fullscreen ? t('dock.exitFullscreen') : t('dock.fullscreen')}</span>
      </button>
    {/if}
  </div>
</nav>

<style>
  .dock {
    position: absolute;
    z-index: var(--z-ui);
    display: flex;
    gap: var(--s-2);
    padding: var(--s-2);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
  }
  .group {
    display: flex;
    gap: var(--s-1);
  }
  .btn {
    display: grid;
    place-items: center;
    gap: 2px;
    min-width: var(--tap);
    min-height: var(--tap);
    padding: var(--s-1) var(--s-2);
    border-radius: var(--r-md);
    color: var(--c-text-dim);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      transform var(--dur-fast) var(--ease-out);
  }
  .btn:active {
    transform: scale(0.94);
  }
  .btn.on {
    background: var(--c-accent);
    color: var(--c-accent-ink);
  }
  @media (hover: hover) {
    .btn:not(.on):hover {
      background: var(--c-surface-raised);
      color: var(--c-text);
    }
  }
  .cap {
    font-size: 0.68rem;
    line-height: 1;
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Immersive mode (focus running, no input for a few seconds): the dock fades out, any input brings it back. */
  .dock {
    transition: opacity var(--dur-slow) var(--ease-out);
  }
  :global(:root[data-immersive='true']) .dock {
    opacity: 0;
    pointer-events: none;
  }

  /* Dưới cùng, canh giữa, tôn trọng vùng an toàn của tai thỏ/thanh điều hướng */
  .dock[data-mode='bottom'] {
    left: 50%;
    bottom: calc(var(--s-3) + var(--safe-bottom));
    transform: translateX(-50%);
    flex-direction: row;
    justify-content: space-between;
    /* six buttons since the scene picker: a tighter gap and margin keep the captions whole at 412 px */
    gap: var(--s-1);
    width: min(calc(100% - var(--s-3) * 2), 640px);
  }
  /* The two groups dissolve: every button shares the width equally, so the dock can never be wider than the screen. */
  .dock[data-mode='bottom'] .group {
    display: contents;
  }
  .dock[data-mode='bottom'] .btn {
    flex: 1 1 0;
    min-width: 0;
    padding-inline: 2px;
  }
  /* Dọc bên trái */
  .dock[data-mode='side'] {
    left: calc(var(--s-4) + var(--safe-left));
    top: 50%;
    transform: translateY(-50%);
    flex-direction: column;
  }
  .dock[data-mode='side'] .group {
    flex-direction: column;
  }
  /* Điện thoại xoay ngang rất thấp: bỏ chữ để dock không tràn */
  :root[data-layout='phone'][data-orient='landscape'] .cap {
    display: none;
  }
</style>
