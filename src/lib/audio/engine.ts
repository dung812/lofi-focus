/**
 * Web Audio glue. Everything that touches AudioContext / HTMLMediaElement lives here; the UI never sees a node.
 * Decisions that can be pure (volume curve, buffer eviction, track picking) live in src/core and are unit-tested.
 *
 * Graph:
 *   <audio> → MediaElementSource → fadeGain → musicGain ┐
 *   AudioBufferSource → ambGain[id] (one per sound) ────┴→ masterGain → destination
 *
 * Contract: nothing in here throws into the UI. Autoplay blocks, offline, 404 and decode failures degrade to
 * "that sound does not play" and are reported through `EngineEvents`.
 */
import { parseSynthSrc } from '$core/synthIds';
import { MAX_DECODED_BUFFERS, planEviction } from '$core/bufferCache';
import { dbToGain } from '$core/clock';
import { volumeToGain } from '$core/volume';
import { notifyMediaPlaying } from '../pwa/mediaHint';

/** Time constant (s) for volume changes: ≈ 95 % of the way in 3×. Short enough to feel instant, long enough to not click. */
const VOLUME_TC = 0.05;
/** Time constant (s) for the mood / track switch fade. */
const FADE_TC = 0.1;
/** How long the fade-out is given before the source is swapped (≈ 4 × FADE_TC). */
const FADE_MS = 400;
/** A sound that has been at 0 for this long stops its source node (the decoded buffer stays cached). */
const STOP_AFTER_MS = 600;
/** A sound that has been at 0 for this long also releases its decoded buffer. */
const RELEASE_AFTER_MS = 30_000;

export interface EngineEvents {
  /** The current track reached its end. */
  trackEnded(): void;
  /** The music element really started / stopped (also fires for OS-initiated pauses, e.g. a phone call). */
  musicPlaying(playing: boolean): void;
  /** `AudioContext` entered or left the "running" state. */
  contextReady(ready: boolean): void;
  /** An ambience could not be loaded or decoded. */
  ambienceFailed(id: string): void;
  /** The music file could not be loaded (offline, 404). */
  musicFailed(): void;
}

interface Channel {
  id: string;
  src: string;
  gain: GainNode;
  /** Percent, 0–100: what the UI asked for most recently. */
  volume: number;
  source: AudioBufferSourceNode | null;
  loading: Promise<AudioBuffer | null> | null;
  stopTimer: ReturnType<typeof setTimeout> | undefined;
  releaseTimer: ReturnType<typeof setTimeout> | undefined;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  private trimGain: GainNode | null = null;
  private trimDb = 0;
  private readonly music: HTMLAudioElement;
  private readonly preloader: HTMLAudioElement;
  private readonly channels = new Map<string, Channel>();
  private readonly buffers = new Map<string, { buffer: AudioBuffer; lastUsed: number }>();
  private stamp = 0;
  private musicToken = 0;
  private swapping = false;
  private masterPct = 0;
  private musicPct = 0;
  private disposed = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly events: EngineEvents) {
    this.music = new Audio();
    this.music.preload = 'auto';
    this.preloader = new Audio();
    this.preloader.preload = 'auto';
    this.preloader.muted = true;

    this.listen(this.music, 'ended', () => this.events.trackEnded());
    this.listen(this.music, 'play', () => !this.swapping && this.events.musicPlaying(true));
    this.listen(this.music, 'pause', () => !this.swapping && this.events.musicPlaying(false));
    this.listen(this.music, 'error', () => !this.swapping && this.events.musicFailed());
    // the service worker caches a track once it plays (not while its first bytes are still awaited)
    this.listen(this.music, 'playing', () => notifyMediaPlaying(this.music.currentSrc));
    // Resume a suspended / interrupted context on the next gesture and when coming back to the tab.
    for (const type of ['pointerdown', 'keydown', 'touchend'] as const)
      this.listen(window, type, () => this.resumeContext(), { passive: true });
    this.listen(document, 'visibilitychange', () => !document.hidden && this.resumeContext());
  }

  get ready(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Creates the context lazily and tries to resume it. Call from a user gesture (the start overlay tap). */
  unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) this.build();
    this.resumeContext();
  }

  private build(): void {
    try {
      const ctx = new AudioContext({ latencyHint: 'playback' });
      const master = ctx.createGain();
      const musicGain = ctx.createGain();
      const fadeGain = ctx.createGain();
      const trimGain = ctx.createGain();
      master.gain.value = volumeToGain(this.masterPct);
      musicGain.gain.value = volumeToGain(this.musicPct);
      fadeGain.gain.value = 1;
      trimGain.gain.value = dbToGain(this.trimDb);
      ctx.createMediaElementSource(this.music).connect(trimGain);
      trimGain.connect(fadeGain);
      fadeGain.connect(musicGain);
      musicGain.connect(master);
      master.connect(ctx.destination);
      ctx.addEventListener('statechange', () => this.events.contextReady(this.ready));
      this.ctx = ctx;
      this.master = master;
      this.musicGain = musicGain;
      this.fadeGain = fadeGain;
      this.trimGain = trimGain;
      this.events.contextReady(this.ready);
    } catch (err) {
      console.warn('[audio] Web Audio is unavailable; falling back to the media element only', err);
      this.ctx = null;
      this.applyFallbackVolume();
    }
  }

  private resumeContext(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    ctx.resume().catch(() => undefined);
  }

  // ---------------------------------------------------------------- volumes

  private ramp(param: AudioParam | undefined, target: number, tc = VOLUME_TC): void {
    if (!param || !this.ctx) return;
    // No cancelScheduledValues: stacking SetTarget events continues from the current value, so there is no jump.
    param.setTargetAtTime(target, this.ctx.currentTime, tc);
  }

  /** Without Web Audio the only lever left is the element volume. */
  private applyFallbackVolume(): void {
    if (this.ctx) return;
    this.music.volume = volumeToGain(this.masterPct) * volumeToGain(this.musicPct);
  }

  setMaster(percent: number): void {
    this.masterPct = percent;
    this.ramp(this.master?.gain, volumeToGain(percent));
    this.applyFallbackVolume();
  }

  setMusicVolume(percent: number): void {
    this.musicPct = percent;
    this.ramp(this.musicGain?.gain, volumeToGain(percent));
    this.applyFallbackVolume();
  }

  // ---------------------------------------------------------------- music

  /**
   * Loads `src` into the music element. With `fade`, the current track fades out first (≈ 400 ms) and the new one
   * fades in. Only the most recent call wins if several overlap.
   */
  async loadTrack(src: string, opts: { play: boolean; fade: boolean; gainDb?: number }): Promise<void> {
    const token = ++this.musicToken;
    const audible = !this.music.paused && !!this.music.src;
    if (opts.fade && audible && this.ctx) {
      this.ramp(this.fadeGain?.gain, 0, FADE_TC);
      await sleep(FADE_MS);
      if (token !== this.musicToken) return;
    }
    this.swapping = true;
    try {
      this.setTrim(opts.gainDb ?? 0);
      this.music.src = src;
      if (!opts.play) {
        this.music.pause();
        this.setFadeNow(1);
        return;
      }
      this.resumeContext();
      await this.music.play();
      if (token !== this.musicToken) return;
      this.ramp(this.fadeGain?.gain, 1, FADE_TC);
    } catch (err) {
      if (token === this.musicToken) {
        console.warn('[audio] music could not start', err);
        this.setFadeNow(1);
        this.events.musicPlaying(false);
      }
    } finally {
      if (token === this.musicToken) this.swapping = false;
    }
  }

  /** Per-track loudness trim (dB), applied while the old track is silent or at the swap. */
  private setTrim(db: number): void {
    this.trimDb = db;
    if (this.trimGain && this.ctx) this.trimGain.gain.setValueAtTime(dbToGain(db), this.ctx.currentTime);
  }

  async play(): Promise<void> {
    const token = ++this.musicToken;
    try {
      this.resumeContext();
      this.setFadeNow(0);
      await this.music.play();
      if (token === this.musicToken) this.ramp(this.fadeGain?.gain, 1, FADE_TC);
    } catch (err) {
      console.warn('[audio] play() was rejected', err);
      this.setFadeNow(1);
      this.events.musicPlaying(false);
    }
  }

  async pause(): Promise<void> {
    const token = ++this.musicToken;
    this.ramp(this.fadeGain?.gain, 0, FADE_TC / 2);
    if (this.ctx) await sleep(FADE_MS / 2);
    if (token !== this.musicToken) return;
    this.music.pause();
    this.setFadeNow(1);
  }

  /** Repeat-one: the element loops the current track by itself (no gap logic, `ended` never fires). */
  setLoop(on: boolean): void {
    this.music.loop = on;
  }

  /** Warms the cache for the track that will play next (no decoding cost: the element is never played). */
  preload(src: string | null): void {
    if (!src || this.preloader.getAttribute('src') === src) return;
    this.preloader.src = src;
  }

  get currentSrc(): string {
    return this.music.getAttribute('src') ?? '';
  }

  private setFadeNow(value: number): void {
    const p = this.fadeGain?.gain;
    if (!p || !this.ctx) return;
    p.cancelScheduledValues(this.ctx.currentTime);
    p.setValueAtTime(value, this.ctx.currentTime);
  }

  // ---------------------------------------------------------------- chime

  /** A short three-note bell for the end of a pomodoro phase. Follows the master volume; never throws. */
  playChime(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.disposed) return;
    try {
      this.resumeContext();
      const start = ctx.currentTime + 0.03;
      [659.25, 880, 1318.51].forEach((freq, i) => {
        const at = start + i * 0.2;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(0.3, at, 0.01); // soft attack
        gain.gain.setTargetAtTime(0, at + 0.06, 0.28); // bell-like decay
        osc.connect(gain).connect(master);
        osc.start(at);
        osc.stop(at + 1.6);
        osc.onended = () => gain.disconnect();
      });
    } catch (err) {
      console.warn('[audio] chime failed', err);
    }
  }

  // ---------------------------------------------------------------- ambience

  /** Sets one ambience's volume (percent). Decodes lazily the first time it is audible; 0 stops and later releases it. */
  setAmbience(id: string, src: string, percent: number): void {
    if (this.disposed) return;
    const ctx = this.ctx;
    if (!ctx) {
      if (percent > 0) this.events.ambienceFailed(id);
      return;
    }
    let ch = this.channels.get(id);
    if (!ch) {
      if (percent <= 0) return; // never touched and still silent: nothing to do
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.master!);
      ch = {
        id,
        src,
        gain,
        volume: 0,
        source: null,
        loading: null,
        stopTimer: undefined,
        releaseTimer: undefined,
      };
      this.channels.set(id, ch);
    }
    ch.volume = percent;
    clearTimeout(ch.stopTimer);
    clearTimeout(ch.releaseTimer);
    if (percent > 0) {
      this.ramp(ch.gain.gain, volumeToGain(percent));
      void this.ensurePlaying(ch);
    } else {
      this.ramp(ch.gain.gain, 0);
      const channel = ch;
      ch.stopTimer = setTimeout(() => this.stopSource(channel), STOP_AFTER_MS);
      ch.releaseTimer = setTimeout(() => this.releaseBuffer(channel), RELEASE_AFTER_MS);
    }
    this.evict();
  }

  private async ensurePlaying(ch: Channel): Promise<void> {
    if (ch.source) return;
    const buffer = await this.bufferFor(ch);
    // The user may have lowered the slider to 0, or another call may have started the source meanwhile.
    if (!buffer || ch.volume <= 0 || ch.source || !this.ctx || this.disposed) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true; // gapless: the loop is handled by the audio thread, not by an "ended" event
    source.connect(ch.gain);
    const now = this.ctx.currentTime;
    ch.gain.gain.cancelScheduledValues(now);
    ch.gain.gain.setValueAtTime(0, now);
    ch.gain.gain.setTargetAtTime(volumeToGain(ch.volume), now, VOLUME_TC);
    source.start();
    ch.source = source;
  }

  private stopSource(ch: Channel): void {
    if (ch.volume > 0 || !ch.source) return;
    try {
      ch.source.stop();
      ch.source.disconnect();
    } catch {
      /* already stopped */
    }
    ch.source = null;
  }

  private releaseBuffer(ch: Channel): void {
    if (ch.volume > 0) return;
    this.stopSource(ch);
    this.buffers.delete(ch.id);
  }

  private bufferFor(ch: Channel): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(ch.id);
    if (cached) {
      cached.lastUsed = ++this.stamp;
      return Promise.resolve(cached.buffer);
    }
    ch.loading ??= this.fetchAndDecode(ch).finally(() => {
      ch.loading = null;
    });
    return ch.loading;
  }

  private async fetchAndDecode(ch: Channel): Promise<AudioBuffer | null> {
    try {
      const synth = parseSynthSrc(ch.src);
      let buffer: AudioBuffer;
      if (synth) {
        // a sound made by code: let the slider move first, then render the loop (a fraction of a second)
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const { renderAmbience } = await import('$core/ambienceSynth'); // its own chunk, loaded on first use
        const { rate, channels } = renderAmbience(synth);
        buffer = this.ctx!.createBuffer(channels.length, channels[0]!.length, rate);
        channels.forEach((samples, i) => buffer.getChannelData(i).set(samples));
      } else {
        const res = await fetch(ch.src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buffer = await this.ctx!.decodeAudioData(await res.arrayBuffer());
      }
      this.buffers.set(ch.id, { buffer, lastUsed: ++this.stamp });
      this.evict();
      return buffer;
    } catch (err) {
      console.warn(`[audio] could not load ambience "${ch.id}"`, err);
      ch.volume = 0;
      this.events.ambienceFailed(ch.id);
      return null;
    }
  }

  /** Keeps at most MAX_DECODED_BUFFERS decoded buffers; the audible ones are never dropped. */
  private evict(): void {
    const audible = new Set<string>();
    for (const ch of this.channels.values()) if (ch.volume > 0 || ch.loading) audible.add(ch.id);
    const entries = [...this.buffers].map(([id, e]) => ({ id, lastUsed: e.lastUsed }));
    for (const id of planEviction(entries, audible, MAX_DECODED_BUFFERS)) {
      this.buffers.delete(id);
      const ch = this.channels.get(id);
      if (ch) this.stopSource(ch);
    }
  }

  // ---------------------------------------------------------------- lifecycle

  private listen<K extends string>(
    target: EventTarget,
    type: K,
    fn: () => void,
    opts?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, fn, opts);
    this.cleanups.push(() => target.removeEventListener(type, fn));
  }

  dispose(): void {
    this.disposed = true;
    this.musicToken++;
    for (const off of this.cleanups) off();
    for (const ch of this.channels.values()) {
      clearTimeout(ch.stopTimer);
      clearTimeout(ch.releaseTimer);
      try {
        ch.source?.stop();
      } catch {
        /* ignore */
      }
    }
    this.channels.clear();
    this.buffers.clear();
    this.music.pause();
    this.music.removeAttribute('src');
    this.preloader.removeAttribute('src');
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
