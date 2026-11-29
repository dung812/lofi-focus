<script lang="ts">
  import Toggle from './Toggle.svelte';
  import { AUTO_ARCHIVE_DAYS, POMODORO_RANGES, type PomodoroSettings } from '$core/pomodoroSettings';
  import { t } from '../i18n/index.svelte';
  import { settings } from '../data/settings.svelte';
  import {
    notificationPermission,
    notificationsSupported,
    requestNotificationPermission,
  } from '../focus/cues';

  type NumKey = keyof typeof POMODORO_RANGES;
  const numbers: {
    key: NumKey;
    label: 'settings.focusMin' | 'settings.shortMin' | 'settings.longMin' | 'settings.longEvery';
  }[] = [
    { key: 'focusMin', label: 'settings.focusMin' },
    { key: 'shortMin', label: 'settings.shortMin' },
    { key: 'longMin', label: 'settings.longMin' },
    { key: 'longEvery', label: 'settings.longEvery' },
  ];
  const p = $derived(settings.pomodoro);

  function commit(key: NumKey, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    settings.setPomodoro({ [key]: input.valueAsNumber } as Partial<PomodoroSettings>);
    input.value = String(settings.pomodoro[key]); // show the clamped value even when it did not change
  }

  const flag = (key: 'autoStart' | 'autoMusic' | 'chime' | 'vibration' | 'overlay') => (v: boolean) =>
    settings.setPomodoro({ [key]: v });

  // System notifications need a permission, asked from this tap.
  let notifyKey = $state(0);
  let notifyMsg = $state('');
  const supported = notificationsSupported();
  async function setNotify(on: boolean) {
    notifyMsg = '';
    if (!on) return settings.setPomodoro({ notify: false });
    const result = await requestNotificationPermission();
    if (result === 'granted') return settings.setPomodoro({ notify: true });
    settings.setPomodoro({ notify: false });
    notifyMsg = result === 'unsupported' ? t('settings.notifyUnsupported') : t('settings.notifyDenied');
    notifyKey++; // re-create the switch so it shows "off" again
  }
</script>

<section class="group nums">
  {#each numbers as n (n.key)}
    <label class="num">
      <span>{t(n.label)}</span>
      <input
        type="number"
        inputmode="numeric"
        min={POMODORO_RANGES[n.key].min}
        max={POMODORO_RANGES[n.key].max}
        value={p[n.key]}
        onchange={(e) => commit(n.key, e)}
      />
    </label>
  {/each}
</section>

<section class="group">
  <Toggle
    label={t('settings.autoStart')}
    hint={t('settings.autoStartHint')}
    checked={p.autoStart}
    onchange={flag('autoStart')}
  />
  <Toggle label={t('settings.autoMusic')} checked={p.autoMusic} onchange={flag('autoMusic')} />
  <Toggle label={t('settings.chime')} checked={p.chime} onchange={flag('chime')} />
  <Toggle label={t('settings.vibration')} checked={p.vibration} onchange={flag('vibration')} />
  <Toggle label={t('settings.overlay')} checked={p.overlay} onchange={flag('overlay')} />
  {#key notifyKey}
    <Toggle
      label={t('settings.notify')}
      hint={!supported
        ? t('settings.notifyUnsupported')
        : notifyMsg ||
          (notificationPermission() === 'denied' ? t('settings.notifyDenied') : t('settings.notifyHint'))}
      checked={p.notify && supported}
      disabled={!supported}
      onchange={setNotify}
    />
  {/key}
  <Toggle
    label={t('settings.autoImmersive')}
    hint={t('settings.autoImmersiveHint')}
    checked={settings.autoImmersive}
    onchange={(v) => settings.setAutoImmersive(v)}
  />
</section>

<section class="group">
  <label class="num">
    <span>{t('settings.autoArchive')}</span>
    <select
      value={String(p.autoArchiveDays)}
      onchange={(e) => settings.setPomodoro({ autoArchiveDays: Number(e.currentTarget.value) })}
    >
      {#each AUTO_ARCHIVE_DAYS as d (d)}
        <option value={String(d)}>
          {d === 0 ? t('settings.autoArchiveOff') : t('settings.autoArchiveDays', { n: d })}
        </option>
      {/each}
    </select>
  </label>
</section>

<style>
  .group {
    display: grid;
    gap: var(--s-3);
    padding: var(--s-3) 0;
    border-bottom: 1px solid var(--c-border);
  }
  .group:last-child {
    border-bottom: 0;
  }
  .num {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    min-height: var(--tap);
    font-size: var(--fs-md);
  }
  input[type='number'],
  select {
    width: 6.5rem;
    min-height: var(--tap);
    padding: 0 var(--s-3);
    border-radius: var(--r-sm);
    border: 1px solid var(--c-border);
    background: var(--c-surface-raised);
    color: var(--c-text);
    font: inherit;
    text-align: right;
    color-scheme: dark;
  }
  select {
    width: auto;
    text-align: left;
  }
</style>
