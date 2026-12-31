<script lang="ts">
  import { changing, planNames, target } from '../core/meals.svelte';
  import { upper } from '../core/words';
  import Icon from '../parts/Icon.svelte';
  import Calories from './Calories.svelte';
  import Eating from './Eating.svelte';
  import Fasting from './Fasting.svelte';
  import { food, goStep, nextStep, steps, type Section } from './food.svelte';
  import Health from './Health.svelte';
  import Home from './Home.svelte';
  import Times from './Times.svelte';
  const at = $derived(food.now?.step ?? -1), all = $derived(steps());
  const show = $derived<Section[]>(at < 0 ? ['health', 'calories', 'times', 'home', 'eating', 'fasting'] : all[Math.min(at, all.length - 1)][0]);
  const PARTS = { health: Health, calories: Calories, times: Times, home: Home, eating: Eating, fasting: Fasting };
</script>

{#if food.now}
  {#if at >= 0}<p class="muted">Step {at + 1} of {all.length}. You can change every answer later.</p>
  {:else}<p class="b">{upper(planNames())} plan{target() ? `, ${target()} kcal a day` : ''}</p>{/if}
  {#each show as part (part)}{const Part = $derived(PARTS[part])}<section id="food-{part}" class="slab"><Part /></section>{/each}
  <p class="sm muted">For healthy adults. This is general guidance, not medical advice. Your partner never sees your calories, body details, health answer or fasting.</p>
  {#if at >= 0}<div class="setup-foot">{#if at}<button type="button" onclick={() => goStep(at - 1)} aria-label="Back" class="ring-btn"><Icon name="left" /></button>{/if}<button type="button" onclick={nextStep} disabled={changing.busy} class="btn big">{at === all.length - 1 ? 'Finish' : 'Continue'}</button></div>{/if}
{/if}
