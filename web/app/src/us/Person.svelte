<script lang="ts">
  // Everything about one of you: weight, weeks, past workouts and bests.
  import { data } from '../core/store.svelte';
  import { openAccount } from '../core/account.svelte';
  import { openPartner } from '../core/partner.svelte';
  import { myDays, theirDays } from '../core/progress.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import { ready } from '../core/meals.svelte';
  import { wide } from '../core/wide.svelte';
  import Bests from './Bests.svelte';
  import FoodWeek from './FoodWeek.svelte';
  import Past from './Past.svelte';
  import SixWeeks from './SixWeeks.svelte';
  import Waist from './Waist.svelte';
  import Weight from './Weight.svelte';
  import WeekCheck from './WeekCheck.svelte';
  import WeekCard from './Week.svelte';
  let { mine }: { mine: boolean } = $props();
  const week = $derived(mine ? myDays() : theirDays()), weight = $derived(mine ? myDays()?.weight : data.theirs?.progress?.weight?.days), waist = $derived(mine ? myDays()?.waist : data.theirs?.progress?.waist?.days), name = $derived(data.partner?.name);
</script>

<div class="us-cols {mine ? '' : `theirs has-${week ? 2 + (weight || waist ? 1 : 0) : 1}`}">
  {#if !mine && !data.theirs?.progress}<div class="empty"><Icon name="heart" /><p>Go online to see {name}'s progress.</p></div>
  {:else if !week && !weight && !waist}<div class="empty"><Icon name="heart" /><p>{mine ? 'Getting your progress.' : `${name} isn't sharing workouts, weight or waist with you.`}</p></div>{/if}
  {#if weight || waist}<div class="stack">{#if weight}<Weight list={weight} {mine} />{/if}{#if waist}<Waist list={waist} {mine} />{/if}{#if mine && ready() && !wide.current}<WeekCheck /><FoodWeek />{/if}</div>{/if}
  {#if week}<div class="stack"><WeekCard {week} {mine} /><SixWeeks {week} />{#if mine || data.theirs.workouts}<Past {mine} count={week.workouts} />{/if}</div>{/if}
  {#if mine || week?.lifts.length}<div class="stack">{#if mine && ready() && wide.current}<WeekCheck /><FoodWeek />{/if}{#if week}<Bests lifts={week.lifts} />{/if}
    {#if mine}<section class="slab"><div class="go-rows">{#if !data.partner}<GoRow name="Partner and sharing" icon="heart" colour="var(--berry-soft)" go={openPartner} />{/if}{#if data.partner}<GoRow name="Settings" icon="sliders" colour="var(--lime)" go={openAccount} />{/if}</div></section>{/if}</div>{/if}
</div>
