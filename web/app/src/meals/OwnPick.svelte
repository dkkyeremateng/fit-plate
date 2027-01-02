<script lang="ts">
  // The meal a new one starts from.
  import Find from '../parts/Find.svelte';
  import { bestFirst, found } from './find';
  import MealCard from './MealCard.svelte';
  import { startFrom } from './own.svelte';
  let typed = $state('');
  const list = $derived(found(bestFirst().filter(m => !m.ready), typed));
</script>

<p class="muted">You get a copy to change. The meal itself stays as it is.</p>
<Find label="Find a meal or a food" bind:value={typed} none={!list.length} />
<div class="pick-list">{#each list as meal (meal.id)}<MealCard {meal} go={() => startFrom(meal)} />{/each}</div>
