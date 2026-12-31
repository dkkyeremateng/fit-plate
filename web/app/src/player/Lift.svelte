<script lang="ts">
  // Logging by hand: one exercise and one set at a time.
  import { setsLabel, specLabel } from '../core/labels';
  import { data, sub } from '../core/store.svelte';
  import { canSwap, doing, isDone, isMe, known, lifterFor, lifters, nameOf, nextRow, oneAtATime, other, partnerOf, setsOf } from '../core/session.svelte';
  import { restAfter } from '../core/pace.svelte';
  import { startGuide } from '../core/follow.svelte';
  import { hideDemo, openSwap } from '../core/settings.svelte';
  import { rest } from '../core/timers.svelte';
  import type { Exercise } from '../core/types';
  import { mmss } from '../core/words';
  import { giveTurn } from '../core/workout.svelte';
  import Figure from '../figures/Figure.svelte';
  import Pause from '../figures/Pause.svelte';
  import Phases from '../figures/Phases.svelte';
  import Variants from '../figures/Variants.svelte';
  import { hasDemo, variantsOf } from '../figures/clocks.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import { lookUnder } from './cover.svelte';
  import Dots from './Dots.svelte';
  import Moves from './Moves.svelte';
  import FirstSet from './FirstSet.svelte';
  import Feels from './Feels.svelte';
  import OwnNote from './OwnNote.svelte';
  import PairClock from './PairClock.svelte';
  import Person from './Person.svelte';
  import ShareHint from './ShareHint.svelte';
  let { ex }: { ex: Exercise } = $props();
  const all = $derived(isDone(ex)), hidden = $derived(!!data.choices.hiddenDemos[ex.id] || !hasDemo(ex.id)), mate = $derived(partnerOf(ex));
  const waiting = $derived(oneAtATime(ex) ? other(lifterFor(ex)) : null), people = $derived(lifters().filter(p => p !== waiting)), then = $derived(waiting ? nextRow(ex, waiting) : -1);
  const two = $derived(people.some(p => doing(ex, p).id !== ex.id)); // each their own version
</script>

<section data-exercise={ex.id} class="p-stage">
  {#if two}<Moves {ex} {people} words={p => `${specLabel(doing(ex, p))}`} figures={!hidden} />
    <div class="p-foot">{#if hidden && hasDemo(ex.id)}<button type="button" onclick={() => hideDemo(ex.id)} class="chip glass">Show the pictures</button>{/if}<span class="grow sm">{restAfter(ex)} s rest</span><Dots {ex} /></div>
  {:else}
  <div class="p-title"><h2>{ex.name}</h2><p>{specLabel(ex)}, {restAfter(ex)} s rest{mate ? ` after both. Back to back with ${mate.name}` : ''}{ex.slot.planned_id === ex.id ? '' : `. Swapped in for ${known(ex.slot.planned_id).name}`}</p></div>
  {#if hidden}
    <div></div>
    <div class="p-foot">{#if hasDemo(ex.id)}<button type="button" onclick={() => hideDemo(ex.id)} class="chip glass">Show the picture</button>{/if}<span class="grow"></span><Dots {ex} /></div>
  {:else}
    <Figure id={ex.id} />
    <div class="p-foot">{#if variantsOf(ex.id)}<Variants id={ex.id} />{:else}<Phases id={ex.id} />{/if}<Pause id={ex.id} /><Dots {ex} /></div>
  {/if}
  {/if}
</section>
<section class="p-panel">
  {#if sub.full}<p class="note b">This phone's storage is full, so new sets may not be kept. Stay online until this goes away.</p>{/if}
  {#if rest.on}<div class="p-box"><p><span id="rest-left" role="timer" aria-label="Rest" class="fig tab">{mmss(rest.left)}</span> rest left</p><button type="button" onclick={() => lookUnder(false)} class="link">Show the rest</button></div>{/if}
  <div class={people.length > 1 ? 'p-duo' : ''}>{#each people as p (p)}<Person {ex} {p} />{/each}</div>
  {#if all}<Feels {ex} />{:else}<FirstSet {ex} />{/if}
  {#if waiting}<button type="button" onclick={() => giveTurn(waiting!)} class="wait-row"><span class="person b"><Avatar name={nameOf(waiting)} theirs={!isMe(waiting)} />{nameOf(waiting)}</span><span class="sm">{then < 0 ? 'All sets done' : `Set ${then + 1} next: ${setsLabel(ex, [setsOf(ex, waiting)[then]])}`}</span></button>{/if}
  <PairClock {ex} /><ShareHint {ex} /><OwnNote id={ex.id} />
  {#if two}{#each people as p (p)}<p class="p-line"><b>{nameOf(p)}:</b> {doing(ex, p).tip}</p>{/each}{:else}<p class="p-line">{ex.tip}</p>{/if}
  <div class="p-more">{#if !all}<button type="button" onclick={startGuide} class="chip glass">Go hands-free</button>{/if}{#if canSwap(ex)}<button type="button" onclick={() => openSwap(ex.id)} class="chip glass">Swap exercise</button>{/if}</div>
</section>
