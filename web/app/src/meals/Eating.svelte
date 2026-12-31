<script lang="ts">
  import { call, why } from '../core/api';
  import { avoidOf, library } from '../core/food.svelte';
  import { changing, numbers, settings, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import type { Figures } from '../core/types';
  import { plural } from '../core/words';
  import TickRow from '../parts/TickRow.svelte';
  import Blocked from './Blocked.svelte';
  import { eatingChanged, flip, flipPlan, food, planBlocked, useEating } from './food.svelte';
  const f = $derived(food.now!), plans = $derived(library()!.eating_plans), all = $derived(library()!.meals.length), wrong = $derived(planBlocked()), changed = $derived(eatingChanged());
  const strict = $derived(plans.filter(p => f.plans.includes(p.id) && p.carbs_g)), notes = $derived(f.avoid.map(avoidOf).filter(x => x?.note)), limit = $derived(strict.length ? Math.min(...strict.map(p => p.carbs_g)) : 0);
  let got = $state<{ fits: { all: number; breakfast: number; main: number; snack: number }; changes: number; day: Figures | null } | null>(null), trouble = $state('');
  // What the ticks would do, a moment after the last tap.
  $effect(() => {
    const body = { eating_plans: $state.snapshot(f.plans), avoid: $state.snapshot(f.avoid) };
    void settings();
    if (wrong) { got = null; trouble = ''; return; }
    let on = true;
    const timer = setTimeout(async () => {
      try { const answer = await call('POST', '/v1/meals/settings/check', body); if (on) { got = answer; trouble = ''; } } catch (error) { if (on) { got = null; trouble = why(error); } }
    }, 300);
    return () => { on = false; clearTimeout(timer); };
  });
  // Only name what this person can eat.
  const fats = $derived([!f.avoid.includes('fish') && !f.plans.includes('vegetarian') && 'fish', !f.avoid.includes('groundnuts') && 'groundnuts', !f.avoid.includes('avocado') && 'avocado', !(f.avoid.includes('agushi') && f.avoid.includes('sesame')) && 'seeds'].filter(Boolean).join(', '));
  const few = $derived(!!got && (got.fits.main < 4 || got.fits.breakfast < 3)), none = $derived(!!got && !got.fits.main);
</script>

<h3>Eating plan</h3>
<p class="muted">Tick more than one to combine them. Keto stays on its own.</p>
<div class="rule">{#each plans as p (p.id)}<TickRow name={p.name} about={p.about} on={p.id === 'balanced' ? !f.plans.length : f.plans.includes(p.id)} toggle={() => flipPlan(p.id)} />{/each}</div>
{#if wrong}<Blocked by={wrong} />{/if}
{#if strict.length && !wrong}<div class="note stack" style="gap:8px"><p>Have your blood pressure and blood sugar checked before you start.{#if f.plans.includes('keto')}{' '}Keto cuts out most staples, beans and fruit, so it doesn't follow Ghana's dietary guidelines. It isn't proven to work better than other diets over time, and there is little evidence on safety beyond a year.{/if}</p>
  <p>{f.plans.includes('keto') ? 'Stop and get medical help if you are vomiting, have stomach pain, are breathing fast or are unusually sleepy.' : 'Stop if you feel unwell, and see a clinician.'}</p></div>{/if}
<h3>Foods to avoid</h3>
<p class="muted">For allergies, religion or taste. Meals with these foods stay out of your week.</p>
<div class="foods">{#each library()!.avoid as x (x.id)}<TickRow name={x.name} on={f.avoid.includes(x.id)} toggle={() => { f.avoid = flip(f.avoid, x.id); }} />{/each}</div>
{#if notes.length}<ul class="says">{#each notes as x (x!.id)}<li>{x!.note}</li>{/each}</ul>{/if}
<p class="note"><b>If you have an allergy:</b> this list helps you choose meals. It can't promise a meal is free from traces. Bread, seasoning cubes, shito, Milo, cooking oil, tom brown mixes and corned beef can hold other allergens, so read the label. If you have had a serious reaction, follow your clinician's advice.</p>
{#if !wrong}<div role="status" class="stack">
  {#if trouble}<p class="note">{trouble}</p>
  {:else if got}
    {#if none}<p class="note">No lunch or dinner in the app fits all of this yet. Untick something, or choose those meals yourself.</p>
    {:else}<p class="note {few ? '' : 'info'}"><b>{got.fits.all === all ? `All ${all} meals` : `${got.fits.all} of the ${all} meals`} suit you.</b>{got.fits.all === all ? '' : ` ${got.fits.breakfast} for breakfast, ${got.fits.main} for lunch and dinner, and ${plural(got.fits.snack, 'snack')}.`}{few ? ' Your week will repeat the same few.' : ''}</p>{/if}
    {#if got.day && numbers()}<div><p class="b">Each day on {got.day.kcal} kcal</p><dl class="three grams">{#each [['Protein', got.day.protein_g, 'var(--mark)'], [limit ? 'Carbs, up to' : 'Carbs', limit || got.day.carbs_g, 'var(--tang-line)'], ['Fat, up to', got.day.fat_g, 'var(--leaf)']] as [name, g, c] (name)}<div style:--c={c}><dt class="sm">{name}</dt><dd class="fig">{g} g</dd></div>{/each}</dl><p class="sm muted">Get most of your fat from {fats ? `${fats} and ` : ''}liquid oils.</p></div>{/if}
    {#if changed && food.now!.step < 0}<p>{got.changes ? `${plural(got.changes, 'planned meal')} will change in the weeks you have planned.` : 'The meals you have planned already fit.'}{shared() && got.changes ? ` They change for ${data.partner?.name} too.` : ''}</p>{/if}
  {/if}
  {#if changed && food.now!.step < 0}<button type="button" onclick={useEating} disabled={changing.busy} class="btn">Save what I eat</button>{/if}
</div>{/if}
