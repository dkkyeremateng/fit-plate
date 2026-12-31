<script lang="ts">
  // After a workout: what you did, what went up, and what comes next.
  import { data, sub } from '../core/store.svelte';
  import { cheeredYou, shareWorkout, shared } from '../core/cheers.svelte';
  import { changeWorkouts } from '../core/edit.svelte';
  import { setCount } from '../core/history.svelte';
  import { amount, fromAPI, setLabel } from '../core/labels';
  import { coolMinutes, minutes, stretches } from '../core/pace.svelte';
  import { exercises, known, workout } from '../core/session.svelte';
  import type { Done, LoadedSet } from '../core/types';
  import { coolDownNow, startAnother } from '../core/workout.svelte';
  import { niceDay } from '../core/store.svelte';
  import { plural } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Did from '../parts/Did.svelte';
  import Icon from '../parts/Icon.svelte';
  import PartnerLine from '../us/PartnerLine.svelte';
  import Needs from './Needs.svelte';
  import PlanRow from './PlanRow.svelte';
  import WeekDots from './WeekDots.svelte';
  import { goal, liftsNow } from './week.svelte';
  let { done }: { done: Done } = $props();
  const next = $derived(exercises()), n = $derived(Math.max(1, liftsNow(done.performed_on))), of = $derived(goal()), cool = $derived(stretches(done)), them = $derived(data.partner?.name);
  const fresh = $derived(!!done.finished_at && Date.now() - Date.parse(done.finished_at) < 6e4);
  // What went up because of this workout. The API works it out, so it shows once the workout has synced.
  const slots = $derived(data.training.solo.workouts.find((w: any) => w.label === done.label).exercises.flatMap((s: any) => [s, ...s.alternatives]));
  const ups = $derived(data.done ? [] : done.exercises.map(e => ({ ex: known(e.exercise_id), target: slots.find((s: any) => s.exercise_id === e.exercise_id)?.targets[0].target })).filter(u => u.target?.increase && u.target.last_time?.workout_id === done.id));
  const better = $derived(done.new_bests.map((id: string) => {
    const ex = known(id), sets: LoadedSet[] = done.exercises.find(e => e.exercise_id === id)?.sets || [], top = sets.reduce((a, b) => (b.weight_kg || 0) > (a.weight_kg || 0) || ((b.weight_kg || 0) === (a.weight_kg || 0) && b.reps > a.reps) ? b : a, sets[0]);
    return { ex, top, was: (done.bests_before || []).find((b: any) => b.exercise_id === id) };
  }).filter((b: any) => b.top));
  const words = (ex: any, set: LoadedSet) => setLabel(ex, fromAPI([set])[0]);
</script>

<div class="done-view">
  <div>
    <section class={['well-done', { fresh }]}>
      <span class="big-tick"><Icon name="check" heavy={3.2} /><span class="plates" aria-hidden="true">{#each { length: 12 }, i}<i></i>{/each}</span></span>
      <div><h2>{done.name}</h2><p>{plural(setCount(done), 'set')}{done.new_bests.length ? ` and ${plural(done.new_bests.length, 'new best')}` : ''}. {n >= of ? `All ${of} workouts done this week.` : `That is ${n} of ${of} this week.`}</p></div>
      <div class="well-steps" aria-hidden="true">{#each { length: Math.max(of, n) }, i}<i class={{ on: i < n, last: i === n - 1 }}></i>{/each}</div>
      {#if data.partner && !done.with_partner && (done.mode || 'solo') === 'solo' && !data.done}
        {#if cheeredYou(done.id)}<p class="shared"><Icon name="heart" look="full" />{them} cheered this workout</p>
        {:else if shared(done.id)}<p class="shared"><Icon name="check" heavy={3.2} />Shared with {them}</p>
        {:else}<button type="button" onclick={() => shareWorkout(done.id)} class="btn glass share-b"><Avatar name={them} theirs />Share with {them}</button>{/if}
      {/if}
    </section>
    <div class="done-body">
      {#if better.length}<section class="sec"><h2>{better.length === 1 ? 'Your new best' : `Your ${better.length} new bests`}</h2>
        <ul class="new-bests">{#each better as b (b.ex.id)}<li><Thumb id={b.ex.id} /><div class="grow"><p class="b">{b.ex.name}</p><p class="nb-now"><b class="fig">{words(b.ex, b.top)}</b></p>{#if b.was}<p class="sm muted">Before: {words(b.ex, b.was)} on {niceDay(b.was.performed_on)}</p>{/if}</div></li>{/each}</ul></section>{/if}
      {#if cool.length && data.choices.cooled !== done.id}<section class="ask"><div class="ask-top"><Thumb id={cool[0].move} look="lime" /><div><h3>Cool down</h3><p>{plural(cool.length, 'stretch', 'stretches')} for the muscles you just trained, about {coolMinutes(done)} min.</p></div></div><button type="button" onclick={coolDownNow} class="btn">Start cool-down</button></section>{/if}
      {#if data.done}<p class="note info">{sub.online && !sub.signedOut ? 'Working out your next weights.' : 'Saved on this phone. Your next weights are worked out when it syncs.'}</p>
      {:else if ups.length}<section class="sec"><h2>Going up next time</h2>
        <ul class="rule">{#each ups as { ex, target } (ex.id)}<li class="up-row"><Thumb id={ex.id} /><span class="grow b">{ex.name}</span><span class="fig">{amount(ex, target.increase.to, target.increase.from.some((x: any) => x.weight_kg !== target.increase.to.weight_kg))}</span></li>{/each}</ul></section>{/if}
      <section class="sec next-w">
        <div><h2>Next: {workout().name}</h2><p class="muted">About {minutes()} min. A rest day first helps you recover, and it will be here when you're ready.</p></div>
        <div class="thumbs">{#each next as ex (ex.id)}<Thumb id={ex.id} />{/each}</div>
        <Needs list={next} />
        <div class="pair"><button type="button" onclick={changeWorkouts} class="btn quiet">Change exercises</button><button type="button" onclick={startAnother} class="btn quiet">Train again today</button></div>
      </section>
      <details class="plain"><summary>See every set you did</summary><div class="open-d"><Did workout={done} /></div></details>
    </div>
  </div>
  <div class="train-side"><WeekDots /><PartnerLine /><PlanRow /></div>
</div>
