<script lang="ts">
  // The bar at the bottom of a workout. It always offers the next step.
  import { endWarmUp, guideByHand, guideNext, led, nextWarmUp, pauseGuide, pauseWarmUp } from '../core/follow.svelte';
  import { setLabel } from '../core/labels';
  import { current, doing, isMe, nameOf, nextRow, nextUp, setsOf, together, underWay, upNext } from '../core/session.svelte';
  import { rest } from '../core/timers.svelte';
  import { finishWorkout, logSet, nextExercise, openExercise, startSet } from '../core/workout.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Icon from '../parts/Icon.svelte';
  import Play from '../parts/Play.svelte';
  import { liftingNow, restCovers } from './cover.svelte';
  const warm = $derived(led.warm), guide = $derived(led.guide), ex = $derived(!warm && !guide && underWay() ? current() : null);
  const people = $derived(ex ? liftingNow(ex) : []), then = $derived(ex && nextUp(ex)), up = $derived(ex && upNext(ex)), next = $derived(warm?.steps[warm.i + 1]), word = $derived(warm?.name.toLowerCase());

  let readyAt = 0; // a second tap straight after the first is ignored, so one tap never counts twice
  function once(event: MouseEvent) {
    if (!(event.target as Element).closest('.btn')) return;
    if (Date.now() >= readyAt) { readyAt = Date.now() + 450; return; }
    event.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div id="dock-actions" onclickcapture={once}>
  {#if warm}
    <div class="p-btns with-side"><button type="button" onclick={pauseWarmUp} aria-label="{warm.paused ? 'Carry on' : 'Pause'} the {word}" class="btn side"><Play paused={warm.paused} /></button>
      <button type="button" onclick={nextWarmUp} class="btn">{!next ? warm.cool || warm.over ? 'Finish' : 'Start lifting' : next.turn === 2 ? `Other ${next.per_side}` : warm.hold ? 'Next stretch' : 'Next move'}</button></div>
    <button type="button" onclick={endWarmUp} class="link" style="justify-self:center">{warm.over ? 'End' : 'Skip'} {word}</button>
  {:else if guide?.paused}<div class="p-btns"><button type="button" onclick={guideByHand} class="btn glass">Do it by hand</button><button type="button" onclick={pauseGuide} class="btn">Carry on</button></div>
  {:else if guide?.stage === 'end'}<div class="p-btns"><button type="button" onclick={guideByHand} class="btn glass">Fix a set</button><button type="button" onclick={guideNext} class="btn">Save now</button></div>
  {:else if guide}<div class="p-btns with-side"><button type="button" onclick={pauseGuide} aria-label="Pause" class="btn side"><Play paused={false} /></button><button type="button" onclick={guideNext} class="btn">{guide.stage === 'lift' ? 'End this set' : 'Start now'}</button></div>
  {:else if ex}
    {#if people.length && then && !restCovers(ex)}<button type="button" onclick={() => openExercise(then.id)} class="p-next"><Thumb id={then.id} /><span class="grow"><span class="sm">Up next</span><span class="b">{then.name}</span></span><Icon name="right" /></button>{/if}
    <div class="p-btns">
      {#each people as p (p)}
        {const i = $derived(nextRow(ex, p))}{const resting = $derived(rest.on && rest.who.has(p))}
        <button type="button" onclick={() => resting ? startSet(p) : logSet(ex.id, i, p)} class="btn">{#if together()}<Avatar name={nameOf(p)} theirs={!isMe(p)} />{/if}<span>{#if together()}<span class="sr">{nameOf(p)}: </span>{/if}{resting ? `Start set ${i + 1}` : `Set ${i + 1} done`}<small>{setLabel(doing(ex, p), setsOf(ex, p)[i])}</small></span></button>
      {:else}
        {#if up}<button type="button" onclick={() => nextExercise(up.id)} class="btn"><span>Next exercise<small>{up.name}</small></span></button>{:else}<button type="button" onclick={finishWorkout} class="btn">Finish workout</button>{/if}
      {/each}
    </div>
  {:else}<div class="p-btns"><button type="button" onclick={finishWorkout} class="btn">Finish workout</button></div>{/if}
</div>
