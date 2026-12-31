<script lang="ts">
  // The top of the player when two people each do their own version: a name, a figure and what to do for both.
  import { doing, isMe, nameOf } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import { hasDemo, variantName } from '../figures/clocks.svelte';
  import Figure from '../figures/Figure.svelte';
  import Avatar from '../parts/Avatar.svelte';
  let { ex, people, words, figures = true }: { ex: Exercise; people: string[]; words: (p: string) => string; figures?: boolean } = $props();
</script>

<div class="p-title p-two">{#each people as p (p)}{const own = $derived(doing(ex, p))}<div><p class="person b"><Avatar name={nameOf(p)} theirs={!isMe(p)} /><span class="cut">{nameOf(p)}</span></p><h2>{variantName(own.id) || own.name}</h2><p>{words(p)}</p></div>{/each}</div>
{#if figures}<div class="p-figs">{#each people as p (p)}{const own = $derived(doing(ex, p))}{#if hasDemo(own.id)}<Figure id={own.id} />{:else}<div></div>{/if}{/each}</div>{:else}<div></div>{/if}
