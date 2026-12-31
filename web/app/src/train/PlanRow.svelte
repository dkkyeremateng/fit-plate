<script lang="ts">
  // Your plan, or a question about it when there is one: lighter weights after a break, or new workouts.
  import { data } from '../core/store.svelte';
  import { freshPlan, goalName, keepPlan, levelName, offerWords, openPlan, usualPlan } from '../core/plan.svelte';
  import { answerBreak } from '../core/workout.svelte';
  import { plural } from '../core/words';
  import Ask from '../parts/Ask.svelte';
  import Gear from '../parts/Gear.svelte';
  import GoRow from '../parts/GoRow.svelte';
  let { asks = true }: { asks?: boolean } = $props(); // false once a workout is done today
  const back = $derived(asks && data.training.solo.break_offer), offer = $derived(data.plan?.offer), own = $derived(data.plan && data.plan.source !== 'standard');
</script>

{#if back}
  <Ask title="Welcome back" no={['Keep my weights', () => answerBreak(false)]} yes={['Start lighter', () => answerBreak(true)]}>It has been {plural(back.days_away, 'day')}. Start {back.percent_lighter}% lighter for now?</Ask>
{:else if offer?.kind === 'six_weeks'}
  <Ask title="{offer.weeks} weeks on these workouts" no={['Keep these', () => keepPlan(offer.kind)]} yes={['See new ones', freshPlan]}>
    {offer.next_experience ? `You've done ${offer.workouts} workouts and most lifts have gone up. You could move from ${levelName(data.me!.experience)} to ${levelName(offer.next_experience)}, which allows more sets${offer.harder_exercises ? ' and harder exercises' : ''}.` : 'Do you want some new exercises? Lifts you keep carry on from your last weights.'}</Ask>
{:else if offer}
  <Ask no={offer.kind === 'equipment_removed' ? undefined : ['Keep these', () => keepPlan(offer.kind)]} yes={[offer.kind === 'equipment_removed' ? 'Make new workouts' : 'Make new ones', () => openPlan(true)]}>
    {#snippet top()}<span class="gears">{#each offer.equipment as id (id)}<Gear {id} />{/each}</span>{/snippet}{offerWords(offer)}</Ask>
{/if}
{#if data.plan}
  <GoRow name={own ? 'Your plan' : 'Build my own plan'} about={own ? `${goalName(data.plan.goal)}, up to ${data.plan.minutes} min${data.plan.bodyweight_only ? ', body weight only' : ''}` : 'For your goal, time and equipment'} icon="book" go={() => openPlan()} />
  {#if data.plan.bodyweight_only}<button type="button" onclick={usualPlan} class="btn quiet">Back to my usual workouts</button>{/if}
{/if}
