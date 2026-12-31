<script lang="ts">
  // Two moves that share one place in a workout. The first is the easier one.
  import { clockOf, drawn, play, variantsOf } from './clocks.svelte';
  let { id }: { id: string } = $props();
  const clock = $derived(clockOf(id));
  function pick(i: number) { Object.assign(clock, { variant: i, sec: 0, fresh: true }); play(); }
</script>

{#if variantsOf(id)}
  <div class="variants" role="group" aria-label="Which way to do it">{#each variantsOf(id)! as move, i (move)}<button type="button" onclick={() => pick(i)} aria-pressed={i === clock.variant}>{drawn(move).name}</button>{/each}</div>
{/if}
