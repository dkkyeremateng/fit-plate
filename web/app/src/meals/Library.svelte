<script lang="ts">
  import { library, type Size } from '../core/food.svelte';
  import Find from '../parts/Find.svelte';
  import { bestFirst, found } from './find';
  import MealCard from './MealCard.svelte';
  import { isPicked, openBlock } from './picked.svelte';
  let typed = $state('');
  const list = $derived(found(bestFirst(), typed));
  const GROUPS: [Size, string][] = [['breakfast', 'Breakfast'], ['main', 'Lunch and dinner'], ['snack', 'Snacks']];
</script>

<section class="library"><div class="lib-top"><h2>All {library()!.meals.length} meals</h2><p class="sm muted">Food values are estimates and depend on how you cook.</p><Find label="Find a meal or a food" bind:value={typed} none={!list.length} /></div>
  {#each GROUPS as [size, title] (size)}{const these = $derived(list.filter(m => m.suits[0] === size))}{#if these.length}
    <div class="lib-group"><h3>{title}</h3>{#key these[0].id}<div class="dish-row">{#each these as meal (meal.id)}<MealCard {meal} small on={isPicked({ kind: 'library', id: meal.id })} go={() => openBlock({ kind: 'library', id: meal.id }, 'From all meals')} />{/each}</div>{/key}</div>{/if}{/each}
</section>
