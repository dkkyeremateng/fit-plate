<script lang="ts">
  // The whole workout: every exercise and set, who is training, and the ways out.
  import { data } from '../core/store.svelte';
  import { led } from '../core/follow.svelte';
  import { current, exercises, isShared, oneWithout, savedWords, together, view, workout } from '../core/session.svelte';
  import { awake, toggleAwake } from '../core/sound.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import { finishWorkout, setsDone } from '../core/workout.svelte';
  import Icon from '../parts/Icon.svelte';
  import Paired from '../parts/Paired.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import WhoTrains from '../train/WhoTrains.svelte';
  import ExRow from './ExRow.svelte';
  import WaysOut from './WaysOut.svelte';
  const count = $derived(setsDone()), now = $derived(led.guide?.exId || current()?.id);
  const who = $derived(together() ? `Together, ${isShared() ? 'sharing one pair' : oneWithout() ? 'each your own version' : 'a pair each'}` : 'Training on your own');
</script>

<div class="split base"><h3>{workout().name}</h3><p class="sm b tab">{count.done} of {count.all} sets</p></div>
<div class="p-rows"><Paired list={exercises()}>{#snippet row(ex)}<ExRow {ex} now={ex.id === now} />{/snippet}</Paired></div>
<button type="button" data-finish disabled={!count.done} onclick={() => { closeSheet('session'); finishWorkout(); }} class="btn {count.done === count.all ? '' : 'quiet'}">Finish workout</button>
<p class="sm muted sync">{savedWords()}</p>
{#if data.partner && !led.guide}
  {#if count.done}<p class="sm muted">{who}</p>
  {:else if view.setup}<WhoTrains />
  {:else}<div class="more-rows"><button type="button" onclick={() => { view.setup = true; }}><span class="grow"><span class="b">{who}</span><br /><span class="sm muted">Change who is training</span></span><Icon name="right" /></button></div>{/if}
{/if}
<SwitchRow name="Keep the screen on" on={awake.on} toggle={toggleAwake} />
<WaysOut />
