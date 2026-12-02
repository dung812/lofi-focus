<script lang="ts">
  import Icon from './Icon.svelte';
  import IBack from '~icons/lucide/chevron-left';
  import IPhone from '~icons/lucide/smartphone';
  import IDownload from '~icons/lucide/download';
  import Segmented from './Segmented.svelte';
  import Toggle from './Toggle.svelte';
  import MusicCredits from './MusicCredits.svelte';
  import ITimer from '~icons/lucide/timer';
  import IMusic from '~icons/lucide/music';
  import IData from '~icons/lucide/database';
  import ICloudOff from '~icons/lucide/cloud-off';
  import ISync from '~icons/lucide/refresh-cw';
  import IHelp from '~icons/lucide/circle-help';
  import { panels } from '../layout/panels.svelte';
  import { t, i18n } from '../i18n/index.svelte';
  import { settings } from '../data/settings.svelte';
  import { pwa } from '../pwa/pwa.svelte';
  import { wakeLock } from '../pwa/wakeLock.svelte';
  import { coach } from './coach.svelte';

  type View = 'main' | 'device' | 'credits' | 'pomodoro' | 'data' | 'offline' | 'sync';
  const asked = panels.takeSettingsView();
  let view = $state<View>(asked === 'sync' ? 'sync' : 'main');
</script>

{#if view === 'device'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('device.title')}
  </button>
  {#await import('./DeviceCheck.svelte') then { default: DeviceCheck }}
    <DeviceCheck />
  {/await}
{:else if view === 'pomodoro'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('settings.pomodoro')}
  </button>
  {#await import('./PomodoroSettings.svelte') then { default: PomodoroSettings }}
    <PomodoroSettings />
  {/await}
{:else if view === 'offline'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('settings.offline')}
  </button>
  {#await import('../offline/OfflineSettings.svelte') then { default: OfflineSettings }}
    <OfflineSettings />
  {/await}
{:else if view === 'sync'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('settings.sync')}
  </button>
  {#await import('../sync/SyncSettings.svelte') then { default: SyncSettings }}
    <SyncSettings />
  {/await}
{:else if view === 'data'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('settings.data')}
  </button>
  {#await import('./DataSettings.svelte') then { default: DataSettings }}
    <DataSettings />
  {/await}
{:else if view === 'credits'}
  <button type="button" class="back" onclick={() => (view = 'main')}>
    <Icon icon={IBack} size={20} />{t('credits.title')}
  </button>
  <MusicCredits />
{:else}
  <section class="group">
    <h3>{t('settings.language')}</h3>
    <Segmented
      label={t('settings.language')}
      value={i18n.lang}
      options={[
        { value: 'vi', label: t('settings.language.vi') },
        { value: 'en', label: t('settings.language.en') },
      ]}
      onchange={(v) => i18n.set(v)}
    />
  </section>

  <section class="group">
    <Toggle
      label={t('settings.batterySaver')}
      hint={t('settings.batterySaverHint')}
      checked={settings.batterySaver}
      onchange={(v) => settings.setBatterySaver(v)}
    />
  </section>

  <section class="group">
    <Toggle
      label={t('settings.autoDayNight')}
      hint={t('settings.autoDayNightHint')}
      checked={settings.autoDayNight}
      onchange={(v) => settings.setAutoDayNight(v)}
    />
  </section>

  <section class="group">
    <Toggle
      label={t('settings.keepAwake')}
      hint={wakeLock.supported ? t('settings.keepAwakeHint') : t('settings.keepAwakeUnsupported')}
      checked={settings.keepAwake && wakeLock.supported}
      disabled={!wakeLock.supported}
      onchange={(v) => settings.setKeepAwake(v)}
    />
  </section>

  <section class="group list">
    {#if pwa.canInstall}
      <button type="button" class="item" onclick={() => pwa.install()}>
        <Icon icon={IDownload} size={20} />{t('settings.install')}
      </button>
    {/if}
    <button type="button" class="item" onclick={() => (view = 'pomodoro')}>
      <Icon icon={ITimer} size={20} />{t('settings.pomodoro')}
    </button>
    <button type="button" class="item" onclick={() => (view = 'offline')}>
      <Icon icon={ICloudOff} size={20} />{t('settings.offline')}
    </button>
    <button type="button" class="item" onclick={() => (view = 'sync')}>
      <Icon icon={ISync} size={20} />{t('settings.sync')}
    </button>
    <button type="button" class="item" onclick={() => (view = 'data')}>
      <Icon icon={IData} size={20} />{t('settings.data')}
    </button>
    <button type="button" class="item" onclick={() => (view = 'credits')}>
      <Icon icon={IMusic} size={20} />{t('settings.credits')}
    </button>
    <button type="button" class="item" onclick={() => (view = 'device')}>
      <Icon icon={IPhone} size={20} />{t('settings.deviceCheck')}
    </button>
    <button
      type="button"
      class="item"
      onclick={() => {
        panels.close();
        coach.replay();
      }}
    >
      <Icon icon={IHelp} size={20} />{t('settings.coach')}
    </button>
  </section>

  <p class="version" data-testid="app-version">
    {t('settings.version', { v: __APP_VERSION__, date: __BUILD_DATE__ })}
  </p>
{/if}

<style>
  .group {
    display: grid;
    gap: var(--s-3);
    padding: var(--s-4) 0;
    border-bottom: 1px solid var(--c-border);
  }
  .group:last-child {
    border-bottom: 0;
  }
  h3 {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
  }
  .list {
    gap: var(--s-1);
  }
  .item,
  .back {
    display: flex;
    align-items: center;
    gap: var(--s-3);
    min-height: var(--tap);
    font-size: var(--fs-md);
    text-align: left;
  }
  .version {
    margin-top: var(--s-4);
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
    text-align: center;
  }
  .back {
    margin-bottom: var(--s-3);
    color: var(--c-text-dim);
  }
</style>
