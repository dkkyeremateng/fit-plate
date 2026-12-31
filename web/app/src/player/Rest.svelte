<script lang="ts">
  import { setLabel } from '../core/labels';
  import { data } from '../core/store.svelte';
  import { doing, exercises, isDone, nameOf, nextRow, platesFor, setsOf, timed, together, upNext } from '../core/session.svelte';
  import { openBreaks } from '../core/settings.svelte';
  import { longerRest, pauseRest, rest } from '../core/timers.svelte';
  import type { Exercise } from '../core/types';
  import { mmss } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Play from '../parts/Play.svelte';
  import { liftingNow, lookUnder, restShare } from './cover.svelte';
  import Feels from './Feels.svelte';
  import FirstSet from './FirstSet.svelte';
  import PlateHint from './PlateHint.svelte';
  import SetRow from './SetRow.svelte';
  let { ex }: { ex: Exercise } = $props();
  const done = $derived(isDone(ex)), up = $derived(done ? upNext(ex) : ex), list = $derived(exercises()), who = $derived(up ? liftingNow(up) : []);
</script>

<section class="p-rest" data-exercise={ex.id}><i class="fill" style:transform="scaleY({restShare()})"></i>
  <p class="word">{rest.paused ? 'Rest paused' : 'Rest'}</p>
  <p id="rest-left" role="timer" aria-label="Rest" class="clock">{mmss(rest.left)}</p>
  <div class="p-do"><button type="button" onclick={pauseRest} aria-label={rest.paused ? 'Carry on resting' : 'Pause the rest'} class="chip glass"><Play paused={rest.paused} />{rest.paused ? 'Carry on' : 'Pause'}</button><button type="button" onclick={longerRest} aria-label="15 more seconds" class="chip glass">15 s more</button><button type="button" onclick={openBreaks} aria-label="Change the countdown times" class="chip glass">Change times</button></div>
</section>
<section class="p-panel">
  {#if up}
    <div class="p-coming"><Thumb id={up.id} /><div><p class="sm">Next, exercise {list.findIndex(e => e.id === up.id) + 1} of {list.length}</p><h3>{up.name}</h3>
      {#each who as p (p)}{const i = $derived(nextRow(up, p))}{const own = $derived(doing(up, p))}<p class="tab">{who.length > 1 ? `${nameOf(p)}: ` : ''}{own.id === up.id ? '' : `${own.name}. `}Set {i + 1} of {setsOf(up, p).length}, {setLabel(own, setsOf(up, p)[i])}</p>{/each}</div></div>
  {/if}
  {#if done}
    <Feels {ex} />
    {#if up}{#each who as p (p)}<PlateHint ex={up} {p} weight={setsOf(up, p)[nextRow(up, p)].weight} />{/each}{/if}
  {:else}
    <FirstSet {ex} both />
    {#each who as p (p)}{const rows = $derived(setsOf(ex, p))}{const i = $derived(nextRow(ex, p))}{#if i > 0 && rows[i].weight !== rows[i - 1].weight && platesFor(ex, p, rows[i].weight)}<div>{#if together()}<p class="sm b">{nameOf(p)}</p>{/if}<PlateHint {ex} {p} weight={rows[i].weight} /></div>{/if}{/each}
    {#if !together()}<div class="p-person"><p class="sm b">Your sets. Tap a done one to change it</p><SetRow {ex} p={data.me!.id} /></div>{/if}
    <button type="button" onclick={() => lookUnder(true)} class="link start">Change {who.some(p => !doing(ex, p).is_bodyweight) ? 'weight or reps' : timed(ex) ? 'time' : 'reps'} for the next set</button>
  {/if}
</section>
