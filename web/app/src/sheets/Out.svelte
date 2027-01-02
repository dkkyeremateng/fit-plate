<script lang="ts" module>
  // Eating out on one day: which meals, and if your partner comes along.
  import { planned, shared } from '../core/meals.svelte';
  import { openSheet } from '../core/ui.svelte';
  const at = $state<{ day: string; out: string[]; both: boolean }>({ day: '', out: [], both: false });
  export function openOut(day: string, time: string) {
    const was = outOn(day).map(t => t.id);
    Object.assign(at, { day, out: was.length ? was : [time], both: shared() && was.includes(time) && !!planned(day, time)?.partner_out });
    if (!at.out.includes(time)) at.out = [...at.out, time];
    openSheet('out', { title: 'Eating out' });
  }
</script>

<script lang="ts">
  import { foodOf, mealOf } from '../core/food.svelte';
  import { isBought } from '../core/market.svelte';
  import { changing, logged, myTimes, whichDay } from '../core/meals.svelte';
  import { cookedAlready, outOn, saveOut } from '../core/out.svelte';
  import { data } from '../core/store.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import { listWords } from '../core/words';
  import OutNote from '../meals/OutNote.svelte';
  import Choice from '../parts/Choice.svelte';
  import TickRow from '../parts/TickRow.svelte';
  const times = $derived(myTimes().filter(t => !logged(at.day, t.id)?.planned)), was = $derived(outOn(at.day).map(t => t.id));
  const out = $derived(at.out.filter(id => times.some(t => t.id === id))), home = $derived(was.filter(id => !out.includes(id)));
  const cooked = $derived([...new Set(out.filter(id => cookedAlready(at.day, id)).map(id => mealOf(planned(at.day, id)?.meal_id)?.short_name).filter(Boolean))] as string[]);
  // Food that was ticked on the market list. Only the kitchen knows what becomes of it.
  const bought = $derived(out.some(id => !was.includes(id) && !cookedAlready(at.day, id) && mealOf(planned(at.day, id)?.meal_id)?.ingredients.some(i => !foodOf(i.food)?.spoon && isBought(i.food))));
  const theyToo = $derived(out.length > 0 && out.every(id => planned(at.day, id)?.partner_out));
  const flip = (id: string) => { at.out = at.out.includes(id) ? at.out.filter(x => x !== id) : [...at.out, id]; };
  async function save() { if (await saveOut(at.day, out, home, at.both)) closeSheet('out'); }
</script>

<section class="slab"><h3>{whichDay(at.day)}</h3>
  <p class="muted">Tick the meals you eat out.</p>
  <div class="rule">{#each times as t (t.id)}<TickRow name={t.name} about={was.includes(t.id) ? 'Out' : mealOf(planned(at.day, t.id)?.meal_id)?.short_name || ''} on={out.includes(t.id)} toggle={() => flip(t.id)} />{/each}</div>
  {#if shared()}<Choice label="Who eats out" options={[[false, 'Just me'], [true, 'Both of us']]} value={at.both} pick={v => { at.both = v; }} />
    <p class="sm muted">{at.both ? `This changes the day for ${data.partner?.name} too.` : theyToo ? `${data.partner?.name} is eating out then too.` : `${data.partner?.name}'s ${out.length > 1 ? 'meals stay' : 'meal stays'}, and the market list buys for one.`}</p>{/if}
  {#if cooked.length}<p class="note">{listWords(cooked)} {cooked.length > 1 ? 'are' : 'is'} cooked already. Keep your part in the fridge or freezer for another meal.</p>{/if}
  {#if bought}<p class="note info">You may have bought food for this already. If you keep it, count it under "What you have at home" on the market page, so your next list asks for less.</p>{/if}</section>
<button type="button" onclick={save} disabled={changing.busy || !out.length && !home.length} class="btn big">{out.length ? 'Save' : home.length ? "I'm home after all" : 'Save'}</button>
<OutNote whole={times.length > 1 && out.length === times.length} />
