import { DEFAULT_SCENE_ID, getScene, type SceneDef, type VariantKey } from '$content';
import { settings } from '../data/settings.svelte';

/** Scene state. `raining` is driven by the audio facade (rain-driving ambiences, with hysteresis), see lib/audio. */
class SceneState {
  sceneId = $state(DEFAULT_SCENE_ID);
  raining = $state(false);

  scene: SceneDef = $derived(getScene(this.sceneId));
  variantKey: VariantKey = $derived(
    this.raining ? (settings.timeOfDay === 'day' ? 'rainDay' : 'rainNight') : settings.timeOfDay,
  );
}

export const sceneState = new SceneState();
