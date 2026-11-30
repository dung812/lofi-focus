import { DEFAULT_SCENE_ID, getScene, type SceneDef, type VariantKey } from '$content';
import { settings } from '../data/settings.svelte';

/**
 * Scene state. The chosen scene is saved in the settings; an id that does not exist in this build (for example the lofi.co
 * scene in the public build) falls back to the default scene. A scene changes only the picture and its effects: the music
 * and ambient sounds are shared by every scene. `raining` is driven by the audio facade (rain-driving ambiences, with
 * hysteresis), see lib/audio.
 */
class SceneState {
  raining = $state(false);

  scene: SceneDef = $derived(getScene(settings.sceneId || DEFAULT_SCENE_ID));
  sceneId: string = $derived(this.scene.id);
  variantKey: VariantKey = $derived(
    this.raining ? (settings.timeOfDay === 'day' ? 'rainDay' : 'rainNight') : settings.timeOfDay,
  );

  select(id: string): void {
    settings.setSceneId(id);
  }
}

export const sceneState = new SceneState();
