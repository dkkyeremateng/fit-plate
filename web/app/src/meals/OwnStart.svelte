<script lang="ts">
  // A new meal: from one that is there already, or from nothing.
  import Find from '../parts/Find.svelte';
  import { bestFirst, found } from './find';
  import MealCard from './MealCard.svelte';
  import { looker, lookOn, lookUnasked } from '../core/estimates.svelte';
  import { goBlank, goPhoto, goReady, startFrom } from './own.svelte';
  let typed = $state('');
  const list = $derived(found(bestFirst().filter(m => !m.ready), typed));
</script>

{#if looker() && (lookOn() || lookUnasked())}<button type="button" onclick={goPhoto} class="btn">Start from a picture</button>{/if}
<button type="button" onclick={goBlank} class="btn quiet">Start from scratch</button>
<section class="own-part"><h3>Not something you cook?</h3><p class="muted">A bottle of malt, a meat pie or a pot of yoghurt needs no ingredients or steps.</p>
  <button type="button" onclick={goReady} class="btn quiet">Add something ready to eat or drink</button></section>
<section class="own-part"><h3>Or start from a meal</h3><p class="muted">You get a copy to change. The meal itself stays as it is.</p>
  <Find label="Find a meal or a food" bind:value={typed} none={!list.length} />
  <div class="pick-list">{#each list as meal (meal.id)}<MealCard {meal} go={() => startFrom(meal)} />{/each}</div></section>
