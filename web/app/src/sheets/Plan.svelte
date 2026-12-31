<script lang="ts">
  import { data } from '../core/store.svelte';
  import { changeDraft, changeWorkouts } from '../core/edit.svelte';
  import { openGear, ownGear } from '../core/gear.svelte';
  import { CARE, dropPlan, editPlan, makePlan, plan, usePlan, usualPlan } from '../core/plan.svelte';
  import { plural } from '../core/words';
  import Gear from '../parts/Gear.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import NewWorkouts from './NewWorkouts.svelte';
  import Questions from './Questions.svelte';
  const form = $derived(plan.form), made = $derived(plan.draft), own = $derived(data.gear && data.catalogue ? ownGear() : []);
</script>

{#if made && form}
  <p class="muted">{made.new_exercises ? `${plural(made.new_exercises, 'exercise')} ${made.new_exercises === 1 ? 'is' : 'are'} new to you.` : 'The same exercises, with new sets and reps.'} Lifts you keep carry on from your last weights.{form.goal !== data.plan.goal ? ' A new goal has its own number of reps, so they start again from the fewest.' : ''} Times don't include the warm-up.</p>
  {#if form.bodyweight_only && !data.plan.bodyweight_only}<p class="note">These need no equipment. You can go back to your usual workouts, swaps and weights at any time.</p>{/if}
  <NewWorkouts />
  <button type="button" onclick={usePlan} disabled={plan.busy} class="btn big">Use these workouts</button>
  <div class="pair"><button type="button" onclick={editPlan} class="btn quiet">Change answers</button><button type="button" onclick={() => makePlan('another')} disabled={plan.busy} class="btn quiet">Try another</button></div>
  <button type="button" onclick={changeDraft} class="btn quiet">Change exercises by hand</button>
{:else if form}
  {#if data.gear && data.catalogue}<section class="slab"><div class="split"><h3>Your equipment</h3><button type="button" onclick={openGear} aria-label="Change your equipment" class="link">Change</button></div>
    {#if own.length}<ul class="gear-list">{#each own as e (e.id)}<li><Gear id={e.id} />{e.short_name}</li>{/each}</ul>{:else}<p class="muted">None, so your workouts use body weight only.</p>{/if}
    {#if own.length || form.bodyweight_only}<div class="rule"><SwitchRow name="Body weight only" about="For a trip, or days without your equipment. Your equipment and usual workouts stay saved." on={form.bodyweight_only} toggle={() => { form.bodyweight_only = !form.bodyweight_only; }} /></div>{/if}</section>{/if}
  <Questions />
  <button type="button" onclick={() => makePlan('usual')} disabled={plan.busy} class="btn big">Make my workouts</button>
  <button type="button" onclick={changeWorkouts} class="btn quiet">Change exercises by hand</button>
  {#if data.plan.bodyweight_only}<button type="button" onclick={usualPlan} class="btn quiet">Back to my usual workouts</button>{:else if data.plan.source !== 'standard'}<button type="button" onclick={dropPlan} class="btn quiet">Go back to the standard workouts</button>{/if}
  <p class="sm muted">You see the workouts before anything changes. {CARE}</p>
{/if}
