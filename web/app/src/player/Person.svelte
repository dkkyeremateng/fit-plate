<script lang="ts">
  // One person's sets of the exercise: what is done, and the two numbers of the next one.
  import { data } from '../core/store.svelte';
  import { fromAPI, setsLabel } from '../core/labels';
  import { doing, easySet, isMe, nameOf, newBest, nextRow, setsOf, targetOf, timed, together } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import { plural } from '../core/words';
  import { adjustSet } from '../core/workout.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import BigNumber from './BigNumber.svelte';
  import PlateHint from './PlateHint.svelte';
  import SetRow from './SetRow.svelte';
  import TargetNote from './TargetNote.svelte';
  let { ex, p }: { ex: Exercise; p: string } = $props();
  const own = $derived(doing(ex, p));
  const rows = $derived(setsOf(ex, p)), i = $derived(nextRow(ex, p)), row = $derived(rows[i]), last = $derived(targetOf(ex, p).target.last_time), easy = $derived(easySet(ex, p)), best = $derived(newBest(ex, p));
</script>

<section class="p-person">
  {#if together()}<h3 class="person"><Avatar name={nameOf(p)} theirs={!isMe(p)} /><span class="cut">{nameOf(p)}</span></h3>{/if}
  <SetRow {ex} {p} />
  {#if row}
    <div data-active-set={p} class="p-nums"><BigNumber label={timed(own) ? 'seconds' : `reps${own.per_side ? ` per ${own.per_side}` : ''}`} value={row.reps} step={dir => adjustSet(ex.id, i, 'reps', dir, p)} what={timed(own) ? 'time' : 'reps'} />
      {#if !own.is_bodyweight}<BigNumber label="kg" value={row.weight} step={dir => adjustSet(ex.id, i, 'weight', dir, p)} what="weight" />{/if}</div>
    {#if easy}<p class="note info"><b>Easy set first:</b> {easy.reps} reps at {easy.weight_kg} kg. It isn't counted.</p>{/if}
    {#if i === 0 || rows[i - 1].weight !== row.weight}<PlateHint {ex} {p} weight={row.weight} />{/if}
  {:else}<h3>{plural(rows.length, 'set')} done</h3>{/if}
  {#if best}<p class="note good">New best: {setsLabel(own, [best])}</p>{/if}
  <TargetNote {ex} {p} />
  {#if last}<p class="p-line">Last time: {setsLabel(own, fromAPI(last.sets))}</p>{:else if isMe(p) || data.partner?.shares?.workouts}<p class="p-line">First time doing this one</p>{/if}
</section>
