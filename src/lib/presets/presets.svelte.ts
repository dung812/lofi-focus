import { DEFAULT_PRESET_MIX, sameMix, type PresetMix } from '$core/presets';
import { decodeShare, encodeShare, extractShareCode, shareHash } from '$core/presetShare';
import { audio } from '../audio/audio.svelte';
import { data } from '../data/data.svelte';
import { settings } from '../data/settings.svelte';
import { t } from '../i18n/index.svelte';
import { todoUi } from '../todo/todo.svelte';

/**
 * Mix presets and share links. A preset captures time of day + mood + volumes + shuffle / repeat + every ambience level;
 * applying one goes through the audio facade (ramped, so no clicks) and the settings store (the scene crossfades).
 */
class Presets {
  /** a mix that arrived by link, waiting for the start tap (audio needs a gesture) */
  private pending: PresetMix | 'invalid' | null = null;

  /** The mix that is on right now. */
  current(): PresetMix {
    return { timeOfDay: settings.timeOfDay, ...audio.mixSnapshot() };
  }

  /** Id of the preset that matches what is playing, if any. */
  activeId: string | null = $derived(
    data.livePresets.find((p) => sameMix(p.mix, this.current()))?.id ?? null,
  );

  apply(mix: PresetMix): void {
    settings.setTimeOfDay(mix.timeOfDay);
    audio.applyMix(mix);
  }

  save(name: string): boolean {
    return data.addPreset(name, this.current()) !== null;
  }

  /** The share link of a mix (the current one by default). Carries no track, no names, no assets. */
  link(mix: PresetMix = this.current()): string {
    return `${location.origin}${location.pathname}${shareHash(encodeShare(mix))}`;
  }

  /** Copies text to the clipboard; false when the browser refuses (the UI then shows the link to copy by hand). */
  async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  /** Reads `#mix=…` once at start-up and removes it from the address bar; the mix is applied by `applyPending()`. */
  initFromHash(): void {
    if (typeof location === 'undefined') return;
    const code = extractShareCode(location.hash);
    if (code === null) return;
    const fallback = { ...DEFAULT_PRESET_MIX, mood: audio.catalog.moods[0] ?? DEFAULT_PRESET_MIX.mood };
    this.pending = decodeShare(code, audio.catalog, fallback) ?? 'invalid';
    history.replaceState(null, '', location.pathname + location.search);
  }

  /** Called right after the start tap. */
  applyPending(): void {
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    if (p === 'invalid') {
      todoUi.notify(t('presets.linkInvalid'));
      return;
    }
    this.apply(p);
    todoUi.notify(t('presets.linkApplied'));
  }
}

export const presets = new Presets();
