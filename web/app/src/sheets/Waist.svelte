<script lang="ts">
  import { addDays, data, today } from '../core/store.svelte';
  import { halfHeight } from '../core/meals.svelte';
  import { openPartner, toggleShare } from '../core/partner.svelte';
  import { myDays, removeWaist, saveWaist, shortDay, waistOf, type Waist } from '../core/progress.svelte';
  import NumInput from '../parts/NumInput.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  const mine = $derived(waistOf.mine), days = $derived<Waist[]>(((mine ? myDays()?.waist : data.theirs?.progress?.waist?.days) || []).toReversed()), half = $derived(mine ? halfHeight() : null);
  let day = $state(today()), cm = $state<number | null>(null), wrong = $state('');
  function save(event: SubmitEvent) {
    event.preventDefault();
    wrong = saveWaist(day, cm);
    if (!wrong) cm = null;
  }
</script>

{#if mine}<form onsubmit={save} novalidate class="slab">
    <label class="field-l">Day<input type="date" min={addDays(today(), -700)} max={today()} bind:value={day} class="input" /></label>
    <label class="field-l">Waist, cm<NumInput bind:value={cm} class="input" /></label>
    <p role="alert" class="err">{wrong}</p><button type="submit" class="btn">Save</button></form>
  {#if data.partner}<section class="slab">{#if data.sharing}<SwitchRow name="Share with {data.partner.name}" about={data.sharing.waist ? `${data.partner.name} sees your waist chart and every measurement` : 'Only you see this now'} on={!!data.sharing.waist} toggle={() => toggleShare('waist')} />
    {:else}<p class="muted">Only you see this now. You can share it with {data.partner.name}.</p><button type="button" onclick={openPartner} class="btn soft">Choose what {data.partner.name} can see</button>{/if}</section>{/if}
  <section class="slab"><h3>How to measure</h3>
    <ol class="how"><li>Stand up straight, without thick clothes on.</li><li>Find the bottom of your ribs and the top of your hips. Put the tape around your belly, halfway between them.</li><li>Pull it snug, but not so tight that it presses into your skin.</li><li>Breathe out as usual, then read the tape.</li></ol>
    <p class="muted">Do it the same way each time, about once a month. A centimetre more or less is often just how the tape sat.</p>
    {#if half}<p class="muted">The UK's health service suggests that adults keep their waist under half their height. For you that is {half} cm.</p>{/if}</section>{/if}
{#if days.length}<section class="slab"><table class="weights tab"><thead><tr><th scope="col">Day</th><th scope="col">Waist, cm</th>{#if mine}<th><span class="sr">Remove</span></th>{/if}</tr></thead>
  <tbody>{#each days as w (w.logged_on)}<tr><td>{shortDay(w.logged_on)}</td><td>{w.waist_cm.toFixed(1)}</td>{#if mine}<td><button type="button" onclick={() => removeWaist(w.logged_on)} aria-label="Remove the waist for {shortDay(w.logged_on)}">×</button></td>{/if}</tr>{/each}</tbody></table></section>{/if}
