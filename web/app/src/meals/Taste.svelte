<script lang="ts">
  // How often someone wants this meal.
  import type { Meal } from '../core/food.svelte';
  import { changing, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import type { Taste } from '../core/types';
  import Choice from '../parts/Choice.svelte';
  import { myTaste, setTaste, theirTaste } from './tastes.svelte';
  let { meal }: { meal: Meal } = $props();
  const mine = $derived(myTaste(meal.id)), theirs = $derived(theirTaste(meal.id)), name = $derived(data.partner?.name);
  const OPTIONS: [Taste, string][] = [['more', 'More often'], ['usual', 'As usual'], ['never', 'Never']];
  const about = $derived(theirs === 'never' ? `${name} never wants it planned, so the app leaves it out when you both eat.`
    : mine === 'never' ? `The app won't pick it${shared() ? ' for the two of you' : ''}. You can still choose it yourself.`
      : mine === 'more' ? 'It comes back in most weeks that the app plans from now on.'
        : theirs === 'more' ? `${name} wants it more often, so it comes back in most weeks.` : '');
</script>

<div class="stack taste" style="gap:10px"><h3>How often should the app plan this?</h3>
  <Choice label="How often to plan it" options={OPTIONS} value={mine} pick={plan => { if (!changing.busy) setTaste(meal.id, plan); }} />
  {#if about}<p class="sm muted">{about}</p>{/if}</div>
