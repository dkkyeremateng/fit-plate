<script lang="ts">
  // A still of the hardest point of a move, for lists.
  import { drawn, variantsOf } from './clocks.svelte';
  import { LOW, partsAt } from './moves';
  import { stillOf, wantStill } from './pictures.svelte';
  let { id, look = '' }: { id: string; look?: string } = $props();
  const move = $derived((variantsOf(id) || [id])[0]), shape = $derived(drawn(move)), still = $derived(stillOf(move));
  $effect(() => { if (shape) wantStill(move); });
</script>

<span class="thumb {look}">
  {#if still}<img src={still.src} alt="" />
  {:else if shape}<svg viewBox={shape.box === LOW.box ? '24 22 192 192' : '46 -6 150 150'} aria-hidden="true">{@html shape.props || ''}{#each partsAt(shape, 1) as [fill, d], i (i)}<path {fill} {d} />{/each}</svg>{/if}
</span>
