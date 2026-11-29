import {
  DEFAULT_SCENE_ID,
  ambiences,
  getScene,
  moods,
  tracks,
  tracksOfMood,
  type AmbienceDef,
  type AmbienceGroup,
  type Mood,
  type TrackDef,
  groups,
} from '$content';
import { MIX_KEY, defaultMix, parseMix, serializeMix, type Mix, type MixCatalog } from '$core/mixStorage';
import { firstTrackId, nextTrackId, popHistory, prevTrackId, pushHistory } from '$core/trackQueue';
import type { PresetMix } from '$core/presets';
import { clampVolume } from '$core/volume';
import { readStorage, writeStorage } from '../data/storage';
import { t } from '../i18n/index.svelte';
import { sceneState } from '../scene/scene.svelte';
import { AudioEngine } from './engine';
import { bindMediaSession, updateMediaSession } from './mediaSession';
import { RainDriver } from './rain';

const PERSIST_DEBOUNCE_MS = 300;

function buildCatalog(): MixCatalog {
  return {
    moods: moods.filter((m) => tracksOfMood(m).length > 0),
    trackMood: Object.fromEntries(tracks().map((tr) => [tr.id, tr.mood])),
    ambienceIds: new Set(ambiences().map((a) => a.id)),
  };
}

/**
 * Reactive audio state: the only thing the UI talks to. It owns the persisted mix, the track queue and the rain →
 * scene link, and drives the Web Audio `AudioEngine`, which only exists after the start-overlay tap (browsers do not
 * allow sound before a gesture). Until then all setters still work and are applied when the engine is created.
 */
class AudioState {
  /** True once the AudioContext is running (false while suspended / interrupted / not started). */
  ready = $state(false);
  /** True once the start overlay was tapped and the engine exists. */
  started = $state(false);
  playing = $state(false);
  mood = $state<Mood>('chill');
  trackId = $state<string | null>(null);
  masterVolume = $state(0);
  musicVolume = $state(0);
  shuffle = $state(true);
  repeat = $state(false);

  private levels = $state<Record<string, number>>({});

  readonly catalog = buildCatalog();
  readonly moodOptions: Mood[] = moods.filter((m) => this.catalog.moods.includes(m));
  readonly defs: AmbienceDef[] = ambiences();

  tracks: TrackDef[] = $derived(tracksOfMood(this.mood));
  track: TrackDef | null = $derived(this.tracks.find((x) => x.id === this.trackId) ?? null);
  trackLabel: string = $derived(this.track ? this.labelOf(this.track) : '');
  trackArtist: string = $derived(this.track?.artist ?? '');
  /** Ambience groups that have at least one sound, in manifest order. */
  groupedDefs: { group: AmbienceGroup; items: AmbienceDef[] }[] = groups
    .map((group) => ({ group, items: this.defs.filter((d) => d.group === group) }))
    .filter((g) => g.items.length > 0);
  /** How many ambience sounds are currently audible. */
  activeCount: number = $derived(this.defs.filter((d) => (this.levels[d.id] ?? 0) > 0).length);

  private engine: AudioEngine | null = null;
  private rain: RainDriver;
  private history: string[] = [];
  private upcomingId: string | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private inited = false;
  private disposeEffects: (() => void) | null = null;

  constructor() {
    const scene = getScene(DEFAULT_SCENE_ID);
    const fallback = defaultMix(scene.suggestedMix, this.catalog);
    const mix = parseMix(readStorage(MIX_KEY), this.catalog, fallback) ?? fallback;
    this.applyMixState(mix);
    this.rain = new RainDriver(this.rainVolume(), (raining) => (sceneState.raining = raining));
    sceneState.raining = this.rain.raining;
  }

  // ---------------------------------------------------------------- lifecycle

  /** Attaches page-level listeners (flush the mix when the page is hidden). Safe to call more than once. */
  init(): void {
    if (this.inited || typeof window === 'undefined') return;
    this.inited = true;
    const flush = () => this.flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.hidden && flush());
  }

  /**
   * Creates the engine, unlocks the AudioContext and starts the music. Must run inside the start-overlay tap.
   * Calling it again (another tap) just retries unlocking.
   */
  start(): void {
    if (this.engine) {
      this.engine.unlock();
      return;
    }
    let engine: AudioEngine;
    try {
      engine = new AudioEngine({
        trackEnded: () => this.advance(false),
        musicPlaying: (p) => (this.playing = p),
        contextReady: (r) => (this.ready = r),
        ambienceFailed: (id) => this.setAmbience(id, 0),
        musicFailed: () => (this.playing = false),
      });
    } catch (err) {
      console.warn('[audio] engine could not be created', err);
      return;
    }
    this.engine = engine;
    this.started = true;
    engine.unlock(); // inside the user gesture
    engine.setMaster(this.masterVolume);
    engine.setMusicVolume(this.musicVolume);
    engine.setLoop(this.repeat);
    for (const d of this.defs) {
      const v = this.levels[d.id] ?? 0;
      if (v > 0) engine.setAmbience(d.id, d.src, v);
    }
    this.ensureTrack();
    this.playing = true;
    this.loadCurrent({ play: true, fade: false });

    bindMediaSession({
      play: () => this.play(),
      pause: () => this.pause(),
      previous: () => this.prev(),
      next: () => this.next(),
    });
    this.disposeEffects = $effect.root(() => {
      $effect(() => {
        updateMediaSession({
          title: this.trackLabel,
          artist: this.trackArtist || t('app.name'),
          playing: this.playing,
        });
      });
    });
  }

  /** Plays the end-of-phase chime (no-op before the first tap). */
  chime(): void {
    this.engine?.playChime();
  }

  // ---------------------------------------------------------------- music

  /** Display name: the source's own title when the track has one, else "<mood> <n>". */
  labelOf(track: TrackDef): string {
    return track.title ?? t('mixer.track', { mood: t(`mood.${track.mood}`), n: track.index ?? 0 });
  }

  /** Plays a specific track of the current mood (the track picker). Re-selecting the current one just resumes. */
  playTrackId(id: string): void {
    if (!this.trackIds().includes(id)) return;
    if (id === this.trackId) {
      if (!this.playing) this.play();
      return;
    }
    if (this.trackId) this.history = pushHistory(this.history, this.trackId);
    this.selectTrack(id, true);
  }

  play(): void {
    if (!this.engine) return this.start();
    this.playing = true;
    this.ensureTrack();
    if (this.engine.currentSrc && this.track && this.engine.currentSrc === this.track.src)
      void this.engine.play();
    else this.loadCurrent({ play: true, fade: false });
  }

  pause(): void {
    this.playing = false;
    void this.engine?.pause();
  }

  togglePlay(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  next(): void {
    this.advance(true);
  }

  prev(): void {
    const ids = this.trackIds();
    const target = prevTrackId(ids, this.trackId, this.shuffle, this.history, Math.random);
    if (!target) return;
    this.history = popHistory(this.history, target);
    this.selectTrack(target, true);
  }

  /** Repeat-one on / off. Next / previous still move to another track. */
  setRepeat(on: boolean): void {
    this.repeat = on;
    this.engine?.setLoop(on);
    this.persistSoon();
  }

  setShuffle(on: boolean): void {
    this.shuffle = on;
    this.refreshUpcoming();
    this.persistSoon();
  }

  setMood(mood: Mood): void {
    if (!this.moodOptions.includes(mood) || mood === this.mood) return;
    this.mood = mood;
    this.history = [];
    this.trackId = firstTrackId(this.trackIds(), this.shuffle, Math.random);
    this.refreshUpcoming();
    if (this.engine) this.loadCurrent({ play: this.playing, fade: true });
    this.persistSoon();
  }

  /** Goes to the next track: the preloaded one when known. `fade` is false for natural track ends. */
  private advance(fade: boolean): void {
    const ids = this.trackIds();
    const target =
      this.upcomingId && ids.includes(this.upcomingId) && this.upcomingId !== this.trackId
        ? this.upcomingId
        : nextTrackId(ids, this.trackId, this.shuffle, Math.random);
    if (!target) return;
    if (this.trackId) this.history = pushHistory(this.history, this.trackId);
    this.selectTrack(target, fade);
  }

  /** Switches to `id` and plays it (next / previous / track end all start playback, like any player). */
  private selectTrack(id: string, fade: boolean): void {
    this.trackId = id;
    this.refreshUpcoming();
    this.playing = true;
    if (this.engine) this.loadCurrent({ play: true, fade });
    this.persistSoon();
  }

  private loadCurrent(opts: { play: boolean; fade: boolean }): void {
    const track = this.track;
    if (!this.engine || !track) return;
    void this.engine.loadTrack(track.src, { ...opts, gainDb: track.gainDb });
    this.engine.preload(this.tracks.find((x) => x.id === this.upcomingId)?.src ?? null);
  }

  private trackIds(): string[] {
    return this.tracks.map((x) => x.id);
  }

  private ensureTrack(): void {
    if (this.track) return;
    this.trackId = firstTrackId(this.trackIds(), this.shuffle, Math.random);
    this.refreshUpcoming();
  }

  private refreshUpcoming(): void {
    this.upcomingId = nextTrackId(this.trackIds(), this.trackId, this.shuffle, Math.random);
    this.engine?.preload(this.tracks.find((x) => x.id === this.upcomingId)?.src ?? null);
  }

  // ---------------------------------------------------------------- volumes

  setMaster(v: number): void {
    this.masterVolume = clampVolume(v);
    this.engine?.setMaster(this.masterVolume);
    this.persistSoon();
  }

  setMusicVolume(v: number): void {
    this.musicVolume = clampVolume(v);
    this.engine?.setMusicVolume(this.musicVolume);
    this.persistSoon();
  }

  ambienceVolume(id: string): number {
    return this.levels[id] ?? 0;
  }

  setAmbience(id: string, v: number): void {
    const def = this.defs.find((d) => d.id === id);
    if (!def) return;
    const level = clampVolume(v);
    if (level === (this.levels[id] ?? 0)) return;
    this.levels[id] = level;
    this.engine?.setAmbience(id, def.src, level);
    if (def.drivesRain) this.rain.update(this.rainVolume());
    this.persistSoon();
  }

  /** Sets every ambience to 0 (music and master are untouched). */
  silenceAmbience(): void {
    for (const d of this.defs) this.setAmbience(d.id, 0);
    this.rain.snap(this.rainVolume());
  }

  /** The current mix in preset form, without the time of day (that lives in the settings). */
  mixSnapshot(): Omit<PresetMix, 'timeOfDay'> {
    const ambience: Record<string, number> = {};
    for (const [id, v] of Object.entries(this.levels)) if (v > 0) ambience[id] = v;
    return {
      mood: this.mood,
      master: this.masterVolume,
      music: this.musicVolume,
      shuffle: this.shuffle,
      repeat: this.repeat,
      ambience,
    };
  }

  /**
   * Applies a preset / shared mix through the normal setters, so every change is ramped (no clicks, the music fades into
   * a new mood, the rain scene follows). The current track stays when the mood is the same.
   */
  applyMix(m: Omit<PresetMix, 'timeOfDay'>): void {
    this.setMaster(m.master);
    this.setMusicVolume(m.music);
    this.setShuffle(m.shuffle);
    this.setRepeat(m.repeat);
    for (const d of this.defs) this.setAmbience(d.id, m.ambience[d.id] ?? 0);
    this.rain.snap(this.rainVolume());
    if (this.catalog.moods.includes(m.mood)) this.setMood(m.mood as Mood);
  }

  /** The scene's suggested mix plus default volumes, as on first run. */
  resetToDefaults(): void {
    const fallback = defaultMix(getScene(DEFAULT_SCENE_ID).suggestedMix, this.catalog);
    const moodChanged = fallback.mood !== this.mood;
    this.setMaster(fallback.master);
    this.setMusicVolume(fallback.music);
    this.setShuffle(fallback.shuffle);
    this.setRepeat(fallback.repeat);
    for (const d of this.defs) this.setAmbience(d.id, fallback.ambience[d.id] ?? 0);
    this.rain.snap(this.rainVolume());
    if (moodChanged) this.setMood(fallback.mood as Mood);
  }

  private rainVolume(): number {
    let max = 0;
    for (const d of this.defs) if (d.drivesRain) max = Math.max(max, this.levels[d.id] ?? 0);
    return max;
  }

  // ---------------------------------------------------------------- persistence

  private applyMixState(mix: Mix): void {
    this.mood = (
      this.catalog.moods.includes(mix.mood) ? mix.mood : (this.catalog.moods[0] ?? 'chill')
    ) as Mood;
    this.trackId = mix.trackId;
    this.masterVolume = mix.master;
    this.musicVolume = mix.music;
    this.shuffle = mix.shuffle;
    this.repeat = mix.repeat;
    this.levels = { ...mix.ambience };
  }

  snapshot(): Mix {
    const ambience: Record<string, number> = {};
    for (const [id, v] of Object.entries(this.levels)) if (v > 0) ambience[id] = v;
    return {
      mood: this.mood,
      trackId: this.trackId,
      master: this.masterVolume,
      music: this.musicVolume,
      shuffle: this.shuffle,
      repeat: this.repeat,
      ambience,
    };
  }

  private persistSoon(): void {
    clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => this.flush(), PERSIST_DEBOUNCE_MS);
  }

  /** Writes the mix now (also called when the page is hidden or closed). */
  flush(): void {
    clearTimeout(this.persistTimer);
    this.persistTimer = undefined;
    writeStorage(MIX_KEY, serializeMix(this.snapshot()));
  }

  dispose(): void {
    this.flush();
    this.rain.dispose();
    this.disposeEffects?.();
    this.engine?.dispose();
    this.engine = null;
    this.started = false;
    this.ready = false;
    this.playing = false;
  }
}

export const audio = new AudioState();
