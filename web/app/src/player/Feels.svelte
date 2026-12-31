<script lang="ts">
  // Asked when an exercise is over. For a pair, once both are, about each of the two.
  import { isDone, pairOf } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import Feel from './Feel.svelte';
  let { ex }: { ex: Exercise } = $props();
  const two = $derived(pairOf(ex));
</script>

{#if !two}<Feel {ex} />{:else if two.every(isDone)}{#each two as e (e.id)}<Feel ex={e} words="{e.name}, how did it feel?" />{/each}{/if}
