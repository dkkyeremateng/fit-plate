<script lang="ts">
  import { clock, loggedWords } from '../core/meals.svelte';
  import { addDays, today } from '../core/store.svelte';
  import Icon from '../parts/Icon.svelte';
  import { dayItems, titleOf, type Item } from './day.svelte';
  let { items }: { items: Item[] } = $props();
  const meals = $derived(items.filter(x => x.kind === 'meal')), ate = $derived(meals.filter(x => x.done).length), had = $derived(meals.filter(x => x.done && !(x.kind === 'meal' && x.log?.skipped)).length), trained = $derived(items.some(x => x.kind === 'workout' && x.done)), first = $derived(dayItems(addDays(today(), 1)).find(x => x.kind === 'meal' && x.meal));
  const about = $derived([ate && loggedWords(today()), trained && 'workout done'].filter(Boolean).join(', '));
</script>

<section class="day-done"><Icon name="sun" /><div><h2>{meals.length && had === meals.length && trained ? 'All done for today' : "That's today"}</h2><p>{about ? `${about.replace(/^./, c => c.toUpperCase())}.` : 'Tomorrow is a fresh page.'}{first ? ` Tomorrow starts with ${titleOf(first)} at ${clock(first.at)}.` : ''}</p></div></section>
