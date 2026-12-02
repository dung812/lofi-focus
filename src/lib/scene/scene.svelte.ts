import { DEFAULT_SCENE_ID, getScene, scenes, type SceneDef, type VariantKey } from '$content';
import type { WatchReason } from '$core/videoWatch';
import { settings } from '../data/settings.svelte';
import { importedScenes } from './imported.svelte';

/**
 * Scene state. The chosen scene is saved in the settings; an id that does not exist in this build (for example a
 * local-only scene in the public build) falls back to the default scene. A scene changes only the picture and its effects: the music
 * and ambient sounds are shared by every scene. `raining` is driven by the audio facade (rain-driving ambiences, with
 * hysteresis), see lib/audio.
 */
class SceneState {
  raining = $state(false);

  /**
   * True while the stage is still loading the picture that was asked for (a scene or a rain / day-night change) and it has
   * taken longer than a moment: the UI shows that it is working. Set by SceneStage; a first visit on a slow connection can
   * take seconds, later visits play from the cache.
   */
  loading = $state(false);

  /** The scenes of the app plus the ones imported on this device. */
  all: SceneDef[] = $derived([...scenes(), ...importedScenes.list]);
  scene: SceneDef = $derived(
    this.all.find((s) => s.id === settings.sceneId) ?? getScene(settings.sceneId || DEFAULT_SCENE_ID),
  );
  sceneId: string = $derived(this.scene.id);
  variantKey: VariantKey = $derived(
    this.raining ? (settings.timeOfDay === 'day' ? 'rainDay' : 'rainNight') : settings.timeOfDay,
  );

  /**
   * How many times the shown video had stopped and was loaded again in this page session (core/videoWatch.ts), and why the
   * last time. Shown in Settings → Device check, to tell a real recovery from nothing happening.
   */
  recoveries = $state(0);
  lastRecovery = $state<{ reason: WatchReason; at: number } | null>(null);

  select(id: string): void {
    settings.setSceneId(id);
  }

  noteRecovery(reason: WatchReason, at: number): void {
    this.recoveries++;
    this.lastRecovery = { reason, at };
  }
}

export const sceneState = new SceneState();
