<script lang="ts">
  import Play from '../parts/Play.svelte';
  import { clockOf, play } from './clocks.svelte';
  let { id }: { id: string } = $props();
  const clock = $derived(clockOf(id));
  function toggle() { clock.paused = !clock.paused; clock.fresh = false; play(); }
</script>

<button type="button" onclick={toggle} aria-label="{clock.paused ? 'Play' : 'Pause'} the demo" class="round"><Play paused={clock.paused} /></button>
