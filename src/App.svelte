<script lang="ts">
  import SceneStage from './lib/scene/SceneStage.svelte';
  import Dock from './lib/layout/Dock.svelte';
  import PanelHost from './lib/layout/PanelHost.svelte';
  import StartOverlay from './lib/ui/StartOverlay.svelte';
  import UpdateToast from './lib/ui/UpdateToast.svelte';

  let started = $state(false);
</script>

<SceneStage />
{#if started}
  <Dock />
  <PanelHost />
{:else}
  <StartOverlay onstart={() => (started = true)} />
{/if}
<UpdateToast />
