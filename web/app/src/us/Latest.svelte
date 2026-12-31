<script lang="ts">
  // The last workout of one of you. One you did together shows once, with a line of sets for each.
  import { data } from '../core/store.svelte';
  import { fromAPI, setsLabel } from '../core/labels';
  import { news } from '../core/partner.svelte';
  import { known } from '../core/session.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Did from '../parts/Did.svelte';
  import CheerButton from './CheerButton.svelte';
  import PastTop from './PastTop.svelte';
  let { mine, last, both = null }: { mine: boolean; last: any; both?: any } = $props(); // both: your partner's half of the same workout
  const name = $derived(data.partner.name), fresh = $derived(!mine && last && news()?.id === last.id);
  const ids = $derived(both ? [...new Set([...last.exercises, ...both.exercises].map((e: any) => e.exercise_id as string))] : []);
</script>

{#snippet sets(w: any, id: string, who: string, look: string)}
  {const e = $derived(w.exercises.find((x: any) => x.exercise_id === id))}
  {#if e}<p><span class="b {look}">{who}</span><span class="tab">{setsLabel(known(id), fromAPI(e.sets))}{e.felt ? `, felt ${e.felt}` : ''}{#if w.new_bests.includes(id)} <span class="tag">New best</span>{/if}</span></p>{/if}
{/snippet}

<section class="slab weight latest {mine ? '' : 'theirs'}">
  <div class="split"><h2>{both ? 'You trained together' : mine ? 'Your last workout' : `${name}'s last workout`}</h2>{#if fresh}<span class="tag">New</span>{/if}</div>
  {#if last}
    <details><PastTop workout={last} /><div class="open-d">{#if both}<ul class="did">{#each ids as id (id)}<li><Thumb {id} /><div class="grow"><p class="b">{known(id).name}</p><div class="by sm">{@render sets(last, id, 'You', '')}{@render sets(both, id, name, 'by-them')}</div></div></li>{/each}</ul>{:else}<Did workout={last} />{/if}</div></details>
    {#if !mine}<div><CheerButton id={last.id} /></div>{/if}
  {:else}<p class="muted">{mine ? 'Finish a workout and it will show here.' : !data.theirs?.progress ? `Go online to see ${name}'s last workout.` : data.theirs.workouts ? 'No workouts yet.' : `${name} isn't sharing workouts with you.`}</p>{/if}
</section>
