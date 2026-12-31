<script lang="ts" module>
  // What you had: the planned meal or something else, how much of it, and a picture if you like. Only you see it.
  import { mealOf, type Meal } from '../core/food.svelte';
  import { fullName, logged, myTimes, pictureUrl, planned } from '../core/meals.svelte';
  import { shrink } from '../core/photos';
  import { today } from '../core/store.svelte';
  import type { MealLog, Plate } from '../core/types';
  import { openSheet, toast } from '../core/ui.svelte';
  // What one whole portion holds.
  interface Base { meal_id: string | null; name: string; kcal: number | null; protein_g: number | null; carbs_g: number | null }
  interface Draft {
    old: MealLog | null; date: string; time_id: string | null; time_name: string; plan: Base | null; what: 'plan' | 'other'; was: Base | null; meal_id: string; name: string; kcal: number | null;
    amount: MealLog['amount']; picture: Blob | null | undefined; url: string; wrong: string; busy: boolean;
  }
  const open = $state<{ now: Draft | null }>({ now: null });
  const BY = { half: 0.5, all: 1, more: 1.5 };
  export function openLog(day: string, time: string | null) {
    const old = time ? logged(day, time) : undefined;
    if (old) return editLog(old);
    begin(null, day, time, time ? myTimes().find(t => t.id === time)?.name || 'Meal' : 'Extra');
  }
  // Nothing, when some food values of the meal aren't known.
  const figures = (meal: Meal, plate: Plate) => meal.unknown ? { kcal: null, protein_g: null, carbs_g: null } : { kcal: plate.kcal, protein_g: plate.protein_g, carbs_g: plate.carbs_g };
  export const editLog = (log: MealLog) => begin(log, log.date, log.time_id, log.time_name);
  function begin(old: MealLog | null, date: string, time_id: string | null, time_name: string) {
    const whole = (n: number | null) => n === null ? null : n / BY[old!.amount];
    const was = old && { meal_id: old.meal_id, name: old.name, kcal: whole(old.kcal), protein_g: whole(old.protein_g), carbs_g: whole(old.carbs_g) };
    const now = time_id ? planned(date, time_id) : undefined, meal = mealOf(now?.meal_id);
    const plan = old?.planned ? was : meal && now?.plate ? { meal_id: meal.id, name: fullName(meal, now.plate.side), ...figures(meal, now.plate) } : null;
    const other = old && !old.planned;
    open.now = {
      old, date, time_id, time_name, plan, was, what: other || !plan ? 'other' : 'plan', meal_id: other && mealOf(old.meal_id) ? old.meal_id! : '', name: other && !mealOf(old.meal_id) ? old.name : '',
      kcal: other && !mealOf(old.meal_id) ? old.kcal : null, amount: old?.amount || 'all', picture: undefined, url: old ? pictureUrl(old) : '', wrong: '', busy: false
    };
    openSheet('log', { title: time_name === 'Extra' ? 'Something else you had' : time_name, close: 'Cancel', onClose() { if (open.now?.picture) URL.revokeObjectURL(open.now.url); open.now = null; } });
  }
</script>

<script lang="ts">
  import { library } from '../core/food.svelte';
  import { AMOUNTS, numbers, plateFor, removeLog, saveLog, settings } from '../core/meals.svelte';
  import { addDays, niceDay } from '../core/store.svelte';
  import { ask, closeSheet } from '../core/ui.svelte';
  import Choice from '../parts/Choice.svelte';
  import Radio from '../parts/Radio.svelte';
  const d = $derived(open.now), quiet = $derived(!numbers());
  const list = $derived([...library()!.meals].sort((a, b) => a.short_name.localeCompare(b.short_name)));
  const days = $derived(d ? [...new Set([...Array(7).keys()].map(n => addDays(today(), -n)).concat(d.date))].sort().reverse() : []);
  async function add(event: Event & { currentTarget: HTMLInputElement }) {
    const box = event.currentTarget, file = box.files?.[0], mine = open.now;
    if (!file || !mine) return;
    mine.wrong = '';
    try {
      const picture = await shrink(file);
      if (open.now !== mine) return; // closed while it was loading
      if (mine.picture) URL.revokeObjectURL(mine.url);
      Object.assign(mine, { picture, url: URL.createObjectURL(picture) });
    } catch { mine.wrong = "That picture couldn't be opened. Try another one."; }
    box.value = ''; // so the same one can be chosen again
  }
  function drop() {
    if (d!.picture) URL.revokeObjectURL(d!.url);
    Object.assign(d!, { picture: d!.old && pictureUrl(d!.old) ? null : undefined, url: '' });
  }
  // The whole portion of what was chosen.
  function base(d: Draft): Base | string {
    if (d.what === 'plan') return d.plan!;
    const meal = mealOf(d.meal_id);
    if (meal) {
      if (d.was && !d.old!.planned && d.was.meal_id === meal.id) return d.was;
      const plate = plateFor(meal, myTimes().find(t => t.id === d.time_id)?.size)!;
      return { meal_id: meal.id, name: fullName(meal, plate.side), ...figures(meal, plate) };
    }
    if (!d.name.trim()) return 'Say what you had, or choose a meal from the list.';
    if (d.kcal !== null && !(d.kcal >= 0 && d.kcal <= 5000)) return 'Enter calories between 0 and 5000, or leave it empty.';
    return { meal_id: null, name: d.name.trim(), kcal: d.kcal, protein_g: null, carbs_g: null };
  }
  async function keep(event: SubmitEvent) {
    event.preventDefault();
    if (!d || d.busy) return;
    const whole = base(d);
    if (typeof whole === 'string') { d.wrong = whole; return; }
    // Nobody who said yes to the health question gets figures, also not in what is kept.
    const amount = whole.meal_id ? d.amount : 'all', hide = settings().health_condition === true, part = (n: number | null, near = 1) => n === null || hide ? null : Math.round(n * BY[amount] / near) * near;
    Object.assign(d, { busy: true, wrong: '' });
    const log: MealLog = { id: d.old?.id || crypto.randomUUID(), date: d.date, time_id: d.time_id, time_name: d.time_name, planned: d.what === 'plan', meal_id: whole.meal_id, name: whole.name, amount,
      kcal: part(whole.kcal, whole.meal_id ? 10 : 1), protein_g: part(whole.protein_g), carbs_g: part(whole.carbs_g), photo: d.old?.photo ?? null };
    try { await saveLog(log, $state.snapshot(d.picture) as Blob | null | undefined); } catch (error) {
      console.error('A meal could not be kept', error);
      Object.assign(d, { busy: false, wrong: "The picture couldn't be kept on this phone. Remove it to save the meal without one." });
      return;
    }
    toast(d.old ? 'Entry updated' : d.time_id ? `${d.time_name} logged` : 'Meal logged');
    closeSheet('log');
  }
  const remove = () => ask({ title: 'Delete this entry?', body: d!.url ? 'The meal and its picture are removed for good.' : 'The meal is removed from what you logged.', yes: 'Delete', no: 'Keep it', danger: true, onYes() { removeLog(d!.old!.id); closeSheet('log'); toast('Entry deleted'); } });
</script>

{#if d}<form onsubmit={keep} novalidate class="stack">
  {#if d.time_id || d.old}<p class="muted">{niceDay(d.date)}</p>{:else}<label class="field-l">Which day<select bind:value={d.date} class="input">{#each days as day (day)}<option value={day}>{niceDay(day)}</option>{/each}</select></label>{/if}
  <section class="slab"><h3>What did you have?</h3>
    {#if d.plan}<div role="radiogroup" aria-label="What you had" class="rule">
      <Radio name={d.plan.name} about={quiet || d.plan.kcal === null ? 'The planned meal' : `The planned meal, ${Math.round(d.plan.kcal / 10) * 10} kcal`} on={d.what === 'plan'} pick={() => { d.what = 'plan'; }} />
      <Radio name="Something else" on={d.what === 'other'} pick={() => { d.what = 'other'; }} /></div>{/if}
    {#if d.what === 'other'}
      <label class="field-l">A meal from the list<select bind:value={d.meal_id} class="input"><option value="">Not on the list</option>{#each list as m (m.id)}<option value={m.id}>{m.short_name}</option>{/each}</select></label>
      {#if !d.meal_id}<label class="field-l">What was it?<input bind:value={d.name} maxlength="60" autocomplete="off" placeholder="Jollof and chicken, for example" class="input" /></label>
        {#if !quiet}<label class="field-l">Calories, if you know them<input type="number" inputmode="numeric" min="0" max="5000" autocomplete="off" bind:value={d.kcal} class="input" /></label>{/if}{/if}{/if}
    {#if d.what === 'plan' || d.meal_id}<div class="stack" style="gap:8px"><p class="b">How much of it?</p><Choice label="How much" options={Object.entries(AMOUNTS).map(([key, [words]]) => [key as MealLog['amount'], words])} value={d.amount} pick={v => { d.amount = v; }} /></div>{/if}</section>
  <section class="slab"><h3>Picture</h3>
    {#if d.url}<img src={d.url} alt="What you had" class="log-photo" />{/if}
    <div class={{ pair: !!d.url }}><label class="btn {d.url ? 'quiet' : 'soft'} file"><input type="file" accept="image/*" onchange={add} />{d.url ? 'Change picture' : 'Add a picture'}</label>{#if d.url}<button type="button" onclick={drop} class="btn quiet">Remove picture</button>{/if}</div>
    <p class="sm muted">Optional. Only you can see your pictures, and they come with you to a new phone. The app doesn't guess calories from them.</p></section>
  <p role="alert" class="err">{d.wrong}</p>
  <button type="submit" disabled={d.busy} class="btn big">{d.old ? 'Save changes' : 'Save'}</button>
  {#if d.old}<button type="button" onclick={remove} class="btn danger">Delete this entry</button>{/if}
</form>{/if}
