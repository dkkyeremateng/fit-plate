<script lang="ts">
  import { library, type MealTime, type Size } from '../core/food.svelte';
  import { change, changing, myTimes, settings, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { toast } from '../core/ui.svelte';
  import { lower } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import TickRow from '../parts/TickRow.svelte';
  import { fastOf, food } from './food.svelte';
  const WHEN: [number, string][] = [[5, 'Before breakfast'], [25, 'Before lunch'], [45, 'Before dinner'], [65, 'After dinner']], MOST = 8;
  // What they ticked shows at once. A tap while the one before is being saved goes next, with everything ticked so far.
  let want = $state<MealTime[] | null>(null), saving: Promise<boolean> | null = null;
  const usual = $derived(library()!.usual_times), mine = $derived(want || myTimes()), own = $derived(mine.filter(t => t.id.startsWith('own_'))), fits = $derived(fastOf(settings().fast_hours || 0)?.meals_that_fit);
  let name = $state(''), size = $state<Size>('snack'), order = $state(45), open = $state(false);
  async function save(next: MealTime[]) {
    if (!next.some(t => t.size !== 'snack')) { toast('Keep at least one full meal'); return false; }
    if (next.length > MOST) { toast(`${MOST} a day is the most`); return false; }
    want = next;
    return saving ||= (async () => {
      let ok = true;
      while (want && ok) { const now: MealTime[] = want; ok = await change('PATCH', '/v1/meals/settings', { meal_times: now }); if (want === now) want = null; }
      want = saving = null;
      return ok;
    })();
  }
  const flip = (t: MealTime) => save(mine.some(x => x.id === t.id) ? mine.filter(x => x.id !== t.id) : [...mine, t]);
  async function add(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim()) return toast('Give it a name');
    if (await save([...mine, { id: `own_${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`, name: name.trim(), size, order }])) { name = ''; open = false; }
  }
</script>

{#if food.now && food.now.step >= 0}<h3>Meals in a day</h3>{/if}
<p class="muted">Tick the ones you have. The app plans a meal for each and sizes it to your day.</p>
<div class="foods">{#each usual as t (t.id)}<TickRow name={t.name} on={mine.some(x => x.id === t.id)} toggle={() => flip(t)} />{/each}</div>
{#if own.length}<ul class="rule">{#each own as t (t.id)}<li class="split own-time"><span><b>{t.name}</b><br /><span class="sm muted">{t.size === 'snack' ? 'Snack' : 'Full meal'}, {lower(WHEN.find(([o]) => o === t.order)?.[1] || 'your own time')}</span></span><button type="button" onclick={() => save(mine.filter(x => x.id !== t.id))} aria-label="Remove {t.name}" class="link">Remove</button></li>{/each}</ul>{/if}
<details class="plain" bind:open><summary>Add another one</summary>
  <form onsubmit={add} novalidate class="stack" style="padding-top:8px">
    <label class="field-l">Name<input bind:value={name} maxlength="24" autocomplete="off" placeholder="After the gym, for example" class="input" /></label>
    <Choice label="How big" options={[['snack', 'Snack'], ['main', 'Full meal']]} value={size} pick={v => { size = v as Size; }} />
    <label class="field-l">When<select bind:value={order} class="input">{#each WHEN as [o, words] (o)}<option value={o}>{words}</option>{/each}</select></label>
    <button type="submit" disabled={changing.busy} class="btn soft">Add</button></form></details>
{#if fits && mine.length > fits}<p class="note">You eat within {fastOf(settings().fast_hours!)!.eating_hours} hours a day. {fits} meals or snacks usually fit better than {mine.length}.</p>{/if}
{#if shared()}<p class="sm muted">{data.partner?.name} picks their own. You share the pot at meals you both have.</p>{/if}
