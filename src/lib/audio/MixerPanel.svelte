<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Slider from '../ui/Slider.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import IPrev from '~icons/lucide/skip-back';
  import INext from '~icons/lucide/skip-forward';
  import IShuffle from '~icons/lucide/shuffle';
  import IReset from '~icons/lucide/rotate-ccw';
  import IMute from '~icons/lucide/volume-x';
  import { t } from '../i18n/index.svelte';
  import { audio } from './audio.svelte';

  const pct = (v: number) => t('mixer.percent', { v });
</script>

<div class="mixer">
  <!-- Stays at the top while the sound list scrolls underneath. -->
  <div class="deck">
    <Segmented
      label={t('mixer.mood')}
      value={audio.mood}
      options={audio.moodOptions.map((m) => ({ value: m, label: t(`mood.${m}`) }))}
      onchange={(m) => audio.setMood(m)}
    />
    <div class="transport">
      <p class="track" aria-live="polite" data-testid="track-label">
        <span class="np">{t('mixer.nowPlaying')}</span>
        <span class="name">{audio.trackLabel}</span>
      </p>
      <div class="buttons">
        <button
          type="button"
          class="ctl"
          class:on={audio.shuffle}
          aria-pressed={audio.shuffle}
          aria-label={t('mixer.shuffle')}
          title={t('mixer.shuffle')}
          onclick={() => audio.setShuffle(!audio.shuffle)}
        >
          <Icon icon={IShuffle} size={20} />
        </button>
        <button
          type="button"
          class="ctl"
          aria-label={t('mixer.previous')}
          title={t('mixer.previous')}
          onclick={() => audio.prev()}
        >
          <Icon icon={IPrev} size={22} />
        </button>
        <button
          type="button"
          class="ctl play"
          aria-label={audio.playing ? t('mixer.pause') : t('mixer.play')}
          title={audio.playing ? t('mixer.pause') : t('mixer.play')}
          onclick={() => audio.togglePlay()}
        >
          <Icon icon={audio.playing ? IPause : IPlay} size={26} />
        </button>
        <button
          type="button"
          class="ctl"
          aria-label={t('mixer.next')}
          title={t('mixer.next')}
          onclick={() => audio.next()}
        >
          <Icon icon={INext} size={22} />
        </button>
      </div>
    </div>
  </div>

  <section class="block" aria-labelledby="mx-vol">
    <h3 id="mx-vol">{t('mixer.volume')}</h3>
    <div class="row">
      <span class="name">{t('mixer.master')}</span>
      <span class="val">{pct(audio.masterVolume)}</span>
      <div class="slide">
        <Slider
          value={audio.masterVolume}
          label={t('mixer.master')}
          valueText={pct(audio.masterVolume)}
          onchange={(v) => audio.setMaster(v)}
        />
      </div>
    </div>
    <div class="row">
      <span class="name">{t('mixer.music')}</span>
      <span class="val">{pct(audio.musicVolume)}</span>
      <div class="slide">
        <Slider
          value={audio.musicVolume}
          label={t('mixer.music')}
          valueText={pct(audio.musicVolume)}
          onchange={(v) => audio.setMusicVolume(v)}
        />
      </div>
    </div>
  </section>

  {#each audio.groupedDefs as g (g.group)}
    <section class="block" aria-labelledby="mx-{g.group}">
      <h3 id="mx-{g.group}">{t(`ambience.group.${g.group}`)}</h3>
      {#each g.items as def (def.id)}
        {@const level = audio.ambienceVolume(def.id)}
        <div class="row" class:active={level > 0} data-ambience={def.id}>
          <span class="ico" style:--icon="url({def.icon})" aria-hidden="true"></span>
          <span class="name">{t(def.nameKey)}</span>
          <span class="val">{pct(level)}</span>
          <div class="slide">
            <Slider
              value={level}
              label={t(def.nameKey)}
              valueText={pct(level)}
              active={level > 0}
              onchange={(v) => audio.setAmbience(def.id, v)}
            />
          </div>
        </div>
      {/each}
    </section>
  {/each}

  <div class="actions">
    <button type="button" class="action" onclick={() => audio.resetToDefaults()}>
      <Icon icon={IReset} size={18} />{t('mixer.reset')}
    </button>
    <button
      type="button"
      class="action"
      disabled={audio.activeCount === 0}
      onclick={() => audio.silenceAmbience()}
    >
      <Icon icon={IMute} size={18} />{t('mixer.silenceAmbience')}
    </button>
  </div>
</div>

<style>
  .mixer {
    display: grid;
    gap: var(--s-2);
  }
  .deck {
    position: sticky;
    top: calc(var(--s-2) * -1);
    z-index: 1;
    display: grid;
    gap: var(--s-3);
    margin: 0 calc(var(--s-5) * -1);
    padding: var(--s-2) var(--s-5) var(--s-3);
    background: var(--c-surface-solid);
    border-bottom: 1px solid var(--c-border);
  }
  .transport {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-3);
    flex-wrap: wrap;
  }
  .track {
    display: grid;
    min-width: 0;
  }
  .np {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .track .name {
    font-family: var(--font-display);
    font-size: var(--fs-lg);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .buttons {
    display: flex;
    align-items: center;
    gap: var(--s-1);
  }
  .ctl {
    display: grid;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    border-radius: 50%;
    color: var(--c-text-dim);
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      transform var(--dur-fast) var(--ease-out);
  }
  .ctl:active {
    transform: scale(0.92);
  }
  .ctl.on {
    color: var(--c-accent);
  }
  .ctl.play {
    background: var(--c-accent);
    color: var(--c-accent-ink);
  }
  @media (hover: hover) {
    .ctl:not(.play):hover {
      background: var(--c-surface-raised);
      color: var(--c-text);
    }
  }

  .block {
    display: grid;
    padding-top: var(--s-3);
  }
  h3 {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-weight: 400;
  }
  /* icon | name … value on the first line, slider across the whole second line */
  .row {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    column-gap: var(--s-3);
    color: var(--c-text-dim);
    padding-top: var(--s-1);
  }
  .row:not(:has(.ico)) {
    grid-template-columns: 1fr auto;
  }
  .row.active {
    color: var(--c-accent);
  }
  .ico {
    width: 22px;
    height: 22px;
    background: currentColor;
    mask: var(--icon) center / contain no-repeat;
    -webkit-mask: var(--icon) center / contain no-repeat;
  }
  .row .name {
    color: var(--c-text);
    font-size: var(--fs-md);
  }
  .val {
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
  }
  .slide {
    grid-column: 1 / -1;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s-2);
    padding-top: var(--s-4);
  }
  .action {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
    min-height: var(--tap);
    padding: 0 var(--s-4);
    border-radius: var(--r-pill);
    background: var(--c-surface-raised);
    border: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
</style>
