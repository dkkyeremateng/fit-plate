<script lang="ts">
  import { openMuscles } from '../sheets/Muscles.svelte';
  import { today, weekOf } from '../core/store.svelte';
  import { plural } from '../core/words';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import { goal, liftsNow, trainedOn, workoutsNow } from './week.svelte';
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
</script>

<section class="sec">
  <div class="split base"><h2>This week</h2><p class="muted">{workoutsNow() > liftsNow() ? `${workoutsNow()} workouts on ${plural(liftsNow(), 'day')}` : `${liftsNow()} of ${plural(goal(), 'workout')}`}</p></div>
  <ul class="week-dots">{#each weekOf(today()) as day, i (day)}{const on = $derived(trainedOn().includes(day))}<li class={{ today: day === today() }}><span class={['disc', { on }]}>{#if on}<Icon name="check" heavy={3.2} />{/if}</span>{DAYS[i]}<span class="sr">{on ? 'trained' : 'no workout'}</span></li>{/each}</ul>
  <GoRow name="Muscles worked" about="Sets for each one this week" icon="trend" go={openMuscles} />
</section>
