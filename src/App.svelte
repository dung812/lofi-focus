<script lang="ts">
  import SceneStage from './lib/scene/SceneStage.svelte';
  import Dock from './lib/layout/Dock.svelte';
  import PanelHost from './lib/layout/PanelHost.svelte';
  import StartOverlay from './lib/ui/StartOverlay.svelte';
  import UpdateToast from './lib/ui/UpdateToast.svelte';
  import SceneLoading from './lib/scene/SceneLoading.svelte';
  import FocusChip from './lib/focus/FocusChip.svelte';
  import TimerWidget from './lib/focus/TimerWidget.svelte';
  import FlipClock from './lib/focus/FlipClock.svelte';
  import PhaseOverlay from './lib/focus/PhaseOverlay.svelte';
  import FocusFlash from './lib/focus/FocusFlash.svelte';
  import UndoToast from './lib/todo/UndoToast.svelte';
  import { focus } from './lib/focus/focus.svelte';
  import { workspace } from './lib/workspace/state.svelte';
  import { sharedLinkPresent } from './lib/presets/link';
  import { syncLinkPresent } from './lib/sync/flag';
  import { coach } from './lib/ui/coach.svelte';

  let started = $state(false);
</script>

<SceneStage />
{#if started}
  <Dock />
  <FocusChip />
  <TimerWidget />
  <PanelHost />
  {#if workspace.open}
    <!-- the task board (Bảng việc): its own chunk, loaded the first time it opens -->
    {#await import('./lib/workspace/Workspace.svelte') then { default: Workspace }}
      <Workspace />
    {/await}
  {/if}
  <UndoToast />
  <SceneLoading />
  {#if coach.active}
    <!-- first-run hints: loaded only until they have been seen -->
    {#await import('./lib/ui/CoachMarks.svelte') then { default: CoachMarks }}
      <CoachMarks />
    {/await}
  {/if}
  <PhaseOverlay />
  <FocusFlash />
  {#if focus.flipOpen}<FlipClock />{/if}
{:else}
  <StartOverlay
    onstart={() => {
      started = true;
      // a mix that arrived by link (#mix=…) is applied right after the start tap
      if (sharedLinkPresent)
        void import('./lib/presets/presets.svelte').then((m) => m.presets.applyPending());
      // a sync link (#sync=…) opens the Sync screen so the person confirms joining
      if (syncLinkPresent) void import('./lib/sync/sync.svelte').then((m) => m.sync.openPending());
    }}
  />
{/if}
<UpdateToast />
