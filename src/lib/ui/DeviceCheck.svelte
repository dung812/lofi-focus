<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { formatBytes } from '$core/offlinePlan';
  import { viewport } from '../layout/viewport.svelte';
  import { sceneState } from '../scene/scene.svelte';
  import { formatClock } from '$core/dates';

  interface Row {
    label: string;
    value: string;
    ok?: boolean;
  }

  let video1080 = $state<boolean | null>(null);
  let sw = $state<boolean>(false);
  let copied = $state(false);
  let storage = $state('?');

  $effect(() => {
    void navigator.storage
      ?.estimate?.()
      .then((e) => {
        if (e.quota) storage = `${formatBytes(e.usage ?? 0)} / ${formatBytes(e.quota)}`;
      })
      .catch(() => undefined);
  });

  $effect(() => {
    sw = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
    const caps = navigator.mediaCapabilities;
    if (!caps) {
      video1080 = null;
      return;
    }
    caps
      .decodingInfo({
        type: 'file',
        video: {
          contentType: 'video/mp4; codecs="avc1.640028"',
          width: 1920,
          height: 1080,
          bitrate: 4_000_000,
          framerate: 30,
        },
      })
      .then((r) => (video1080 = r.supported && r.smooth))
      .catch(() => (video1080 = null));
  });

  // Times the scene video had stopped and was loaded again (lib/scene/SceneStage.svelte, core/videoWatch.ts).
  const recoveries = $derived.by(() => {
    const last = sceneState.lastRecovery;
    if (!last) return t('device.videoRecoveries.none');
    return t('device.videoRecoveries.value', {
      n: sceneState.recoveries,
      time: formatClock(last.at),
      reason: t(`device.videoReason.${last.reason}` as const),
    });
  });

  const sup = (v: boolean | null) => (v === null ? '?' : v ? t('device.supported') : t('device.unsupported'));
  const yn = (v: boolean) => (v ? t('device.yes') : t('device.no'));

  const rows = $derived<Row[]>([
    { label: t('device.viewport'), value: `${viewport.width} × ${viewport.height}` },
    {
      label: t('device.screen'),
      value: `${Math.round(screen.width * viewport.dpr)} × ${Math.round(screen.height * viewport.dpr)}`,
    },
    { label: t('device.dpr'), value: viewport.dpr.toFixed(2) },
    {
      label: t('device.aspect'),
      value: `${viewport.aspect.toFixed(3)} (${document.documentElement.dataset.aspect ?? '-'})`,
    },
    {
      label: t('device.orientation'),
      value: viewport.orientation === 'landscape' ? t('device.landscape') : t('device.portrait'),
    },
    {
      label: t('device.layout'),
      value: `${t(`device.layout.${viewport.layout}` as const)} · ${viewport.panelMode}`,
    },
    { label: t('device.pointer'), value: viewport.coarse ? t('device.coarse') : t('device.fine') },
    { label: t('device.standalone'), value: yn(viewport.standalone) },
    { label: t('device.sw'), value: yn(sw), ok: sw },
    { label: t('device.storage'), value: storage },
    { label: t('device.wakeLock'), value: sup('wakeLock' in navigator), ok: 'wakeLock' in navigator },
    { label: t('device.notification'), value: sup('Notification' in window), ok: 'Notification' in window },
    {
      label: t('device.mediaSession'),
      value: sup('mediaSession' in navigator),
      ok: 'mediaSession' in navigator,
    },
    { label: t('device.video1080'), value: sup(video1080), ok: video1080 === true },
    { label: t('device.videoRecoveries'), value: recoveries },
  ]);

  async function copy() {
    const text = rows.map((r) => `${r.label}: ${r.value}`).join('\n') + `\nUA: ${navigator.userAgent}`;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      /* clipboard bị chặn */
    }
  }
</script>

<p class="hint">{t('device.hint')}</p>
<dl>
  {#each rows as r (r.label)}
    <div class="row">
      <dt>{r.label}</dt>
      <dd class:bad={r.ok === false}>{r.value}</dd>
    </div>
  {/each}
</dl>
<button type="button" class="copy" onclick={copy}>{copied ? t('device.copied') : t('device.copy')}</button>

<style>
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    margin-bottom: var(--s-3);
  }
  dl {
    margin: 0;
    display: grid;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: var(--s-3);
    padding: var(--s-2) 0;
    border-bottom: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  dt {
    color: var(--c-text-dim);
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  dd.bad {
    color: var(--c-danger);
  }
  .copy {
    margin-top: var(--s-4);
    min-height: var(--tap);
    padding: 0 var(--s-5);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
  }
</style>
