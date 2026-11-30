<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { panels, type PanelId } from './panels.svelte';
  import { viewport } from './viewport.svelte';
  import BottomSheet from './BottomSheet.svelte';
  import FloatingPanel from './FloatingPanel.svelte';
  import SettingsPanel from '../ui/SettingsPanel.svelte';
  import MixerPanel from '../audio/MixerPanel.svelte';
  import { cssMs } from '../ui/css';
  import ComingSoon from '../ui/ComingSoon.svelte';

  /**
   * Giữ panel mounted thêm một nhịp sau khi đóng để animation đóng chạy xong, rồi mới gỡ khỏi DOM.
   * `shown` là panel đang hiển thị (kể cả đang đóng dần), `open` là trạng thái thật.
   */
  let shown = $state<PanelId | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = $derived(panels.open !== null);

  $effect(() => {
    const next = panels.open;
    clearTimeout(timer);
    if (next) {
      shown = next;
    } else if (shown) {
      timer = setTimeout(() => (shown = null), cssMs('--dur-slow') + 40);
    }
    return () => clearTimeout(timer);
  });

  const titles: Record<
    PanelId,
    | 'panel.mixer.title'
    | 'panel.scenes.title'
    | 'panel.focus.title'
    | 'panel.stats.title'
    | 'panel.settings.title'
  > = {
    mixer: 'panel.mixer.title',
    scenes: 'panel.scenes.title',
    focus: 'panel.focus.title',
    stats: 'panel.stats.title',
    settings: 'panel.settings.title',
  };
</script>

{#snippet content(id: PanelId)}
  {#if id === 'settings'}
    <SettingsPanel />
  {:else if id === 'mixer'}
    <MixerPanel />
  {:else if id === 'scenes'}
    {#await import('../scene/ScenePanel.svelte') then { default: ScenePanel }}
      <ScenePanel />
    {/await}
  {:else if id === 'stats'}
    {#await import('../history/StatsPanel.svelte') then { default: StatsPanel }}
      <StatsPanel />
    {/await}
  {:else if id === 'focus'}
    <!-- loaded on first use: keeps the Focus / Todo screens out of the initial bundle -->
    {#await import('../focus/FocusPanel.svelte') then { default: FocusPanel }}
      <FocusPanel />
    {/await}
  {:else}
    <ComingSoon />
  {/if}
{/snippet}

{#if shown}
  {#key viewport.panelMode}
    {#if viewport.panelMode === 'sheet'}
      <BottomSheet title={t(titles[shown])} {open} onclose={() => panels.close()}>
        {@render content(shown)}
      </BottomSheet>
    {:else}
      <FloatingPanel title={t(titles[shown])} {open} onclose={() => panels.close()}>
        {@render content(shown)}
      </FloatingPanel>
    {/if}
  {/key}
{/if}
