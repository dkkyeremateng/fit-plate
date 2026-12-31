<script lang="ts">
  // One line of news from your partner: a cheer, a workout they sent, or that they trained.
  import { data, niceDay } from '../core/store.svelte';
  import { newCheer, newShare, sawNotes } from '../core/cheers.svelte';
  import { fromAPI, setLabel } from '../core/labels';
  import { news } from '../core/partner.svelte';
  import { known } from '../core/session.svelte';
  import { plural } from '../core/words';
  import Avatar from '../parts/Avatar.svelte';
  import Icon from '../parts/Icon.svelte';
  import CheerButton from './CheerButton.svelte';
  import { openWhose } from './whose.svelte';
  let { trained = true }: { trained?: boolean } = $props(); // false where their last workout is on the page already
  const cheer = $derived(newCheer()), sent = $derived(newShare()), last = $derived(trained ? news() : null), name = $derived(data.partner?.name || '');
</script>

{#if cheer}
  <section class="from-them"><span class="them-pic"><Avatar {name} theirs /><i><Icon name="heart" look="full" /></i></span><p class="grow"><b>{name} cheered you</b><br />For {cheer.name.toLowerCase()}, {niceDay(cheer.performed_on)}</p><button type="button" onclick={sawNotes} class="chip on-berry">Thanks</button></section>
{:else if sent}
  <section class="from-them them-shout"><span class="them-pic"><Avatar {name} theirs /></span><div class="grow"><b>{name} shared a workout</b><br />{sent.name}, {plural(sent.sets, 'set')}{#if sent.new_bests.length}. New {sent.new_bests.length === 1 ? 'best' : 'bests'}:<ul>{#each sent.new_bests as b (b.exercise_id)}<li>{known(b.exercise_id).name}, {setLabel(known(b.exercise_id), fromAPI([b])[0])}</li>{/each}</ul>{/if}</div>
    <div class="them-do"><CheerButton id={sent.workout_id} /><button type="button" onclick={sawNotes} class="chip glass">Close</button></div></section>
{:else if last}
  <section class="from-them"><span class="them-pic"><Avatar {name} theirs /></span><button type="button" onclick={() => openWhose('partner')} class="grow"><b>{name} trained</b><br />{last.name}, {niceDay(last.performed_on)}</button><CheerButton id={last.id} /></section>
{/if}
