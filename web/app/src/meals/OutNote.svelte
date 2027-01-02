<script lang="ts">
  // What eating out does to the rest. `whole`: they chose a whole day.
  import { numbers, planNames, settings } from '../core/meals.svelte';
  import { carbLimit, makesRoom, MEAL_OUT } from '../core/out.svelte';
  import { upper } from '../core/words';
  let { whole = false }: { whole?: boolean } = $props();
  const room = $derived(makesRoom());
</script>

<ul class="says">
  <li>Nothing is planned, bought or cooked for a meal out.</li>
  {#if numbers()}<li>It still counts in your day. A main meal counts as about {MEAL_OUT} kcal until you log yours. That is the average of 20 popular restaurant meals measured in Accra, without drinks.</li>{/if}
  {#if room}<li>{numbers() ? `Your other meals that week get a little smaller to make room. No day gives up more than a tenth, and none goes below ${settings().kcal_floor} kcal for it.` : 'Your other portions that week can get a little smaller to make room.'}</li>{/if}
  {#if carbLimit()}<li>{whole ? `On ${planNames()}, one or two meals out a week are easier to fit than a whole day. ` : ''}{whole ? 'Grilled' : `${upper(planNames())} fits best with grilled`} fish or chicken and salad or kontomire{whole ? ' fit best' : ''}, without the rice, banku or chips.</li>{/if}
</ul>
