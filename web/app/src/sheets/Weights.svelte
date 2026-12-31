<script lang="ts">
  import { addDays, data, today } from '../core/store.svelte';
  import { myDays, removeWeight, saveWeight, shortDay, trend, weightsOf } from '../core/progress.svelte';
  const mine = $derived(weightsOf.mine), days = $derived(trend((mine ? myDays()?.weight : data.theirs?.progress?.weight?.days) || []).days.toReversed());
  let day = $state(today()), kg = $state<number | null>(null), wrong = $state('');
  function save(event: SubmitEvent) {
    event.preventDefault();
    wrong = saveWeight(day, kg);
    if (!wrong) kg = null;
  }
</script>

{#if mine}<form onsubmit={save} novalidate class="slab"><h3>Add or change a day</h3>
  <label class="field-l">Day<input type="date" min={addDays(today(), -700)} max={today()} bind:value={day} class="input" /></label>
  <label class="field-l">Weight, kg<input type="number" inputmode="decimal" step="any" autocomplete="off" bind:value={kg} class="input" /></label>
  <p role="alert" class="err">{wrong}</p><button type="submit" class="btn">Save</button></form>{/if}
{#if days.length}<section class="slab"><table class="weights tab"><thead><tr><th scope="col">Day</th><th scope="col">Weight</th><th scope="col">Average</th>{#if mine}<th><span class="sr">Remove</span></th>{/if}</tr></thead>
  <tbody>{#each days as w (w.logged_on)}<tr><td>{shortDay(w.logged_on)}</td><td>{w.weight_kg.toFixed(1)}</td><td>{w.average_kg.toFixed(1)}</td>{#if mine}<td><button type="button" onclick={() => removeWeight(w.logged_on)} aria-label="Remove the weight for {shortDay(w.logged_on)}">×</button></td>{/if}</tr>{/each}</tbody></table>
  <p class="sm muted">In kg. The average is for the 7 days up to that day.</p></section>{/if}
