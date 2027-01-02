<script lang="ts">
  // What someone had: their own picture or what was drawn from it, the drawing of the meal, or a plate with a mark on it for a meal they typed in.
  import { readPictures, seenUrl } from '../core/meals.svelte';
  import type { MealLog } from '../core/types';
  import Dish from './Dish.svelte';
  import Icon from './Icon.svelte';
  let { log, look = '' }: { log: MealLog; look?: string } = $props();
  const url = $derived(log.skipped ? '' : seenUrl(log));
  let failed = $state(''); // a picture that can't be fetched now, without a connection
  $effect(() => { readPictures(); });
</script>

{#if url && url !== failed}<span class="dish photo {look}"><img src={url} alt="" decoding="sync" onerror={() => { failed = url; }} /></span>{:else if log.meal_id}<Dish id={log.meal_id} look={log.skipped ? `${look} gone` : look} />{:else}<span class="dish typed {look}"><Dish id="plain" /><Icon name="meals" /></span>{/if}
