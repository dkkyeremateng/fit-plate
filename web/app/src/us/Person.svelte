<script lang="ts">
  // Everything about one of you: weight, weeks, past workouts and bests. Your own has more in it, so a phone shows one part at a time.
  import { data } from '../core/store.svelte';
  import { myDays, theirDays } from '../core/progress.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import { ready } from '../core/meals.svelte';
  import { bring } from '../core/ui.svelte';
  import { wide } from '../core/wide.svelte';
  import Bests from './Bests.svelte';
  import FoodWeek from './FoodWeek.svelte';
  import Past from './Past.svelte';
  import SixWeeks from './SixWeeks.svelte';
  import Waist from './Waist.svelte';
  import Weight from './Weight.svelte';
  import WeekCheck from './WeekCheck.svelte';
  import WeekCard from './Week.svelte';
  import { part, type Part } from './whose.svelte';
  import Choice from '../parts/Choice.svelte';
  let { mine }: { mine: boolean } = $props();
  const week = $derived(mine ? myDays() : theirDays()), weight = $derived(mine ? myDays()?.weight : data.theirs?.progress?.weight?.days), waist = $derived(mine ? myDays()?.waist : data.theirs?.progress?.waist?.days), name = $derived(data.partner?.name);
  const split = $derived(mine && !wide.current && !!week), food = $derived(mine && ready()), at = $derived<Part>(part.now === 'food' && !food ? 'body' : part.now), check = $derived(food ? data.meals!.check_in : null);
  const has = (one: Part) => !split || at === one;
  const PARTS = $derived([['body', 'Body'], ['training', 'Training'], ...(food ? [['food', 'Food']] : [])] as [Part, string][]);
</script>

<div class="us-cols {mine ? '' : `theirs has-${week ? 2 + (weight || waist ? 1 : 0) : 1}`}">
  {#if !mine && !data.theirs?.progress}<div class="empty"><Icon name="heart" /><p>Go online to see {name}'s progress.</p></div>
  {:else if !week && !weight && !waist}<div class="empty"><Icon name="heart" /><p>{mine ? 'Getting your progress.' : `${name} isn't sharing workouts, weight or waist with you.`}</p></div>{/if}
  {#if split}<Choice label="What to see" options={PARTS} value={at} pick={v => { part.now = v; }} look="page" />{/if}
  {#if (weight || waist) && has('body')}<div class="stack">{#if weight}<Weight list={weight} {mine} />{/if}{#if split && check && (check.see || check.state === 'ready')}<section class="slab"><GoRow name="Weekly check-in" about={check.see ? 'About how fast your weight is changing. Please read this' : 'Ready for you'} icon="trend" colour="var(--lime-soft)" go={() => { part.now = 'food'; bring('#check-in', 'start'); }} /></section>{/if}{#if waist}<Waist list={waist} {mine} />{/if}</div>{/if}
  {#if week && has('training')}<div class="stack"><WeekCard {week} {mine} /><SixWeeks {week} />{#if mine || data.theirs.workouts}<Past {mine} count={week.workouts} />{/if}</div>{/if}
  {#if food && has('food') || week?.lifts.length && has('training')}<div class="stack">{#if food && has('food')}<WeekCheck /><FoodWeek />{/if}{#if week && has('training')}<Bests lifts={week.lifts} />{/if}</div>{/if}
</div>
