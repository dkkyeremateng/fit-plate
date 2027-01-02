<script lang="ts">
  // One page of the food settings.
  import Calories from './Calories.svelte';
  import Eating from './Eating.svelte';
  import Fasting from './Fasting.svelte';
  import { food, type Section } from './food.svelte';
  import Health from './Health.svelte';
  import Home from './Home.svelte';
  import Out from './Out.svelte';
  import Times from './Times.svelte';
  let { id }: { id: string } = $props();
  const part = $derived(id.slice('food_'.length) as Section);
  const Part = $derived({ health: Health, calories: Calories, times: Times, home: Home, eating: Eating, out: Out, fasting: Fasting }[part]);
</script>

{#if food.now}<section class="slab"><Part /></section>
  {#if part !== 'times' && part !== 'home'}<p class="sm muted">For healthy adults. This is general guidance, not medical advice. Your partner never sees your calories, body details, health answer or fasting.</p>{/if}{/if}
