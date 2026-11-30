<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Slider from '../ui/Slider.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import IPlay from '~icons/lucide/play';
  import IPause from '~icons/lucide/pause';
  import IPrev from '~icons/lucide/skip-back';
  import INext from '~icons/lucide/skip-forward';
  import IShuffle from '~icons/lucide/shuffle';
  import IRepeat from '~icons/lucide/repeat-1';
  import IReset from '~icons/lucide/rotate-ccw';
  import IMute from '~icons/lucide/volume-x';
  import IChevron from '~icons/lucide/chevron-down';
  import IPlaying from '~icons/lucide/audio-lines';
  import { t } from '../i18n/index.svelte';
  import { formatClock } from '$core/clock';
  import { audio } from './audio.svelte';
  import { durations } from './durations.svelte';

  const pct = (v: number) => t('mixer.percent', { v });

  // Track picker: a drop-down list under the transport. Closes on pick, Escape (without closing the panel) or outside tap.
  let pickerOpen = $state(false);
  let deckEl: HTMLElement | undefined = $state();
  let listEl: HTMLElement | undefined = $state();

  // Lengths missing from the manifest are measured from the mp3 files when the list opens.
  $effect(() => {
    if (pickerOpen) durations.ensure(audio.tracks);
  });

  $effect(() => {
    if (!pickerOpen || !listEl) return;
    listEl.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  });

  function pick(id: string) {
    audio.playTrackId(id);
    pickerOpen = false;
  }
  function deckKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && pickerOpen) {
      pickerOpen = false;
      e.stopPropagation(); // do not let the panel treat this Escape as "close the panel"
    }
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (pickerOpen && deckEl && !deckEl.contains(e.target as Node)) pickerOpen = false;
  }}
/>

<div class="mixer">
  <!-- Stays at the top while the sound list scrolls underneath. -->
  <div class="deck" bind:this={deckEl} onkeydown={deckKey} role="presentation">
    <div class="moodrow">
      <Segmented
        label={t('mixer.mood')}
        value={audio.mood}
        options={audio.moodOptions.map((m) => ({ value: m, label: t(`mood.${m}`) }))}
        onchange={(m) => audio.setMood(m)}
      />
      <div class="modes">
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
          class:on={audio.repeat}
          aria-pressed={audio.repeat}
          aria-label={t('mixer.repeat')}
          title={t('mixer.repeat')}
          onclick={() => audio.setRepeat(!audio.repeat)}
        >
          <Icon icon={IRepeat} size={20} />
        </button>
      </div>
    </div>
    <div class="transport">
      <button
        type="button"
        class="track"
        aria-expanded={pickerOpen}
        aria-controls="track-list"
        aria-label="{t('mixer.pickTrack')}: {audio.trackLabel}"
        onclick={() => (pickerOpen = !pickerOpen)}
      >
        <span class="np">{t('mixer.nowPlaying')}</span>
        <span class="line" aria-live="polite" data-testid="track-label">
          <span class="name">{audio.trackLabel}</span>
          <span class="chev" class:open={pickerOpen}><Icon icon={IChevron} size={18} /></span>
        </span>
        <span class="sub">
          {audio.trackArtist ? `${audio.trackArtist} · ` : ''}{t('mixer.trackCount', {
            n: audio.tracks.length,
          })}
        </span>
      </button>
      <div class="buttons">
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
    {#if pickerOpen}
      <ul class="picker" id="track-list" bind:this={listEl} aria-label={t('mixer.pickTrack')}>
        {#each audio.tracks as tr (tr.id)}
          {@const current = tr.id === audio.trackId}
          <li>
            <button
              type="button"
              class="item"
              class:current
              aria-current={current ? 'true' : undefined}
              data-track={tr.id}
              onclick={() => pick(tr.id)}
            >
              <span class="mark" aria-hidden="true">
                {#if current}<Icon icon={audio.playing ? IPlaying : IPlay} size={18} />{/if}
              </span>
              <span class="meta">
                <span class="ttl">{audio.labelOf(tr)}</span>
                {#if tr.artist}
                  <span class="by">{tr.artist}{tr.license ? ` · ${tr.license.name}` : ''}</span>
                {/if}
              </span>
              <span class="dur">
                {#if durations.of(tr) !== undefined}{formatClock(durations.of(tr)!)}{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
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

  {#await import('../presets/PresetsSection.svelte') then { default: PresetsSection }}
    <PresetsSection />
  {/await}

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
    {#if audio.groupedDefs.length > 0}
      <button
        type="button"
        class="action"
        disabled={audio.activeCount === 0}
        onclick={() => audio.silenceAmbience()}
      >
        <Icon icon={IMute} size={18} />{t('mixer.silenceAmbience')}
      </button>
    {/if}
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
    /* a long track title must shrink inside the deck, never widen it past the panel */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-3);
    margin: 0 calc(var(--s-5) * -1);
    padding: var(--s-2) var(--s-5) var(--s-3);
    background: var(--c-surface-solid);
    border-bottom: 1px solid var(--c-border);
  }
  .modes {
    display: flex;
    gap: var(--s-1);
  }
  .moodrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s-2);
  }
  /* the mood pill may give up a little padding so the shuffle / repeat buttons never leave the panel */
  .moodrow :global(.seg) {
    min-width: 0;
  }
  .moodrow :global(.seg button) {
    padding-inline: var(--s-3);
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
    flex: 1;
    min-height: var(--tap);
    text-align: left;
    align-content: center;
    border-radius: var(--r-md);
  }
  .line {
    display: flex;
    align-items: center;
    gap: var(--s-1);
    min-width: 0;
  }
  .chev {
    flex: none;
    display: grid;
    color: var(--c-text-dim);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .chev.open {
    transform: rotate(180deg);
  }
  .sub {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .picker {
    position: absolute;
    z-index: 2;
    left: var(--s-4);
    right: var(--s-4);
    top: calc(100% - var(--s-1));
    margin: 0;
    padding: var(--s-1);
    list-style: none;
    max-height: min(18rem, 50dvh);
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--c-surface-solid);
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.55);
  }
  .item {
    display: grid;
    grid-template-columns: 22px 1fr auto;
    align-items: center;
    column-gap: var(--s-2);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s-1) var(--s-2);
    border-radius: var(--r-sm);
    text-align: left;
  }
  .item.current {
    color: var(--c-accent);
    background: var(--c-surface-raised);
  }
  @media (hover: hover) {
    .item:not(.current):hover {
      background: var(--c-surface-raised);
    }
  }
  .mark {
    display: grid;
    place-items: center;
  }
  .meta {
    display: grid;
    min-width: 0;
  }
  .ttl {
    font-size: var(--fs-md);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .by {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dur {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    font-variant-numeric: tabular-nums;
  }
  .np {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .track .name {
    font-family: var(--font-display);
    font-size: var(--fs-md);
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
