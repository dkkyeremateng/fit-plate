<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openCooking = () => openSheet('cooking', { title: 'How often do you cook?' });
</script>

<script lang="ts">
  import { call, why } from '../core/api';
  import { cooking, lowerDay, RHYTHMS, setCooking, WEEKLY } from '../core/cooking.svelte';
  import { changing, dayName, kitchenTimes, shared } from '../core/meals.svelte';
  import { addDays, data, today } from '../core/store.svelte';
  import { closeSheet, toast } from '../core/ui.svelte';
  import Radio from '../parts/Radio.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  const now = cooking();
  let every = $state(now.every), from = $state(now.next || today()), freezer = $state(data.market?.has_freezer ?? now.has_freezer), busy = $state(false);
  const pots = 2 * kitchenTimes().filter(t => t.size === 'main').length; // two take turns at each meal
  const days = $derived(Array.from({ length: every }, (_, i) => addDays(today(), i))), first = $derived(days.includes(from) ? from : days[0]);
  const same = $derived(every === cooking().every && (every === 1 || first === cooking().next)), noFreezer = $derived(every === WEEKLY && !freezer);
  async function use() {
    if (noFreezer) return;
    busy = true;
    try {
      if (every === WEEKLY && !cooking().has_freezer) await call('PATCH', '/v1/market', { has_freezer: true });
      if (await setCooking(every, every === 1 ? null : first)) closeSheet('cooking');
    } catch (error) { toast(why(error)); }
    busy = false;
  }
</script>

<p class="muted">Soups and stews can feed more than one day. This is for lunch and dinner{shared() ? `, for you and ${data.partner?.name} both` : ''}.</p>
<div role="radiogroup" aria-label="How often do you cook" class="rule">{#each RHYTHMS as [n, name, about] (n)}<Radio {name} about={n === WEEKLY ? `You cook ${pots} pots on one day. ${about}` : about} on={every === n} pick={() => { every = n; }} />{/each}</div>
{#if every === WEEKLY}<SwitchRow name="We have a freezer" about="Cooking for a whole week needs one" on={freezer} toggle={() => { freezer = !freezer; }} />{/if}
{#if every > 1}
  <section class="own-part"><h3>When do you cook next?</h3><div class="chips" role="group" aria-label="When do you cook next">{#each days as day (day)}<button type="button" onclick={() => { from = day; }} aria-pressed={day === first} class="chip kind">{dayName(day).replace('Next ', '')}</button>{/each}</div></section>
  <section class="own-part"><h3>What stays fresh</h3><p>Breakfast, snacks, and what goes with the pot: banku, plain rice, yam and salad. Grilled fish and fried eggs don't keep, so the app leaves them out unless you choose them.</p></section>
  <section class="own-part"><h3>Keep it safe</h3><ul class="says">
    <li>Cool the pot within 2 hours, and jollof, waakye and other rice within 1 hour. Small boxes cool faster.</li>
    <li>Eat it from the fridge by the third day, and rice the next day.</li>
    <li>Warm only what you eat, once, until it steams all through.</li>
    <li>If the power was off for more than 4 hours, throw away what was in the fridge.</li></ul></section>
{/if}
{#if !same}<p class="note info">The app plans {every === 1 ? 'your lunches and dinners again from tomorrow' : `your lunches and dinners again from ${lowerDay(first).replace('next ', '')}`}. What is already cooked stays.</p>{/if}
<button type="button" onclick={use} disabled={same || noFreezer || busy || changing.busy} class="btn big">{noFreezer ? 'Turn on the freezer first' : 'Save'}</button>
