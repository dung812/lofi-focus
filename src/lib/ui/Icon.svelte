<script lang="ts">
  import type { Component } from 'svelte';
  import type { SVGAttributes } from 'svelte/elements';
  let { icon, size = 24 }: { icon: Component<SVGAttributes<SVGSVGElement>>; size?: number } = $props();
  const Cmp = $derived(icon);
</script>

<Cmp width={size} height={size} aria-hidden="true" />
