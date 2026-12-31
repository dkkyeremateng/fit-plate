<script lang="ts">
  // What someone had: their own picture, or the drawing of the meal.
  import { pictureUrl, readPictures } from '../core/meals.svelte';
  import type { MealLog } from '../core/types';
  import Dish from './Dish.svelte';
  let { log, look = '' }: { log: MealLog; look?: string } = $props();
  const url = $derived(log.skipped ? '' : pictureUrl(log));
  let failed = $state(''); // a picture that can't be fetched now, without a connection
  $effect(() => { readPictures(); });
</script>

{#if url && url !== failed}<span class="dish photo {look}"><img src={url} alt="" onerror={() => { failed = url; }} /></span>{:else}<Dish id={log.meal_id} look={log.skipped ? `${look} gone` : look} />{/if}
