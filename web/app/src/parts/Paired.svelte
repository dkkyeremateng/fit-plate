<script lang="ts">
  // A list of exercises where two that go back to back share a label.
  import type { Snippet } from 'svelte';
  import { pairOf } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  let { list, row }: { list: Exercise[]; row: Snippet<[Exercise]> } = $props();
</script>

{#each list as ex (ex.id)}
  {const two = $derived(pairOf(ex))}
  {#if !two}{@render row(ex)}{:else if two[0].id === ex.id}<div class="two"><p class="sm b">Back to back</p>{#each two as e (e.id)}{@render row(e)}{/each}</div>{/if}
{/each}
