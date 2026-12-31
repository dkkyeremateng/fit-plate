<script lang="ts">
  import { exercise, known, swapsFor, together } from '../core/session.svelte';
  import { swapping, swapTo } from '../core/settings.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Choice from '../parts/Choice.svelte';
  import Icon from '../parts/Icon.svelte';
  const ex = $derived(exercise(swapping.id));
</script>

{#if ex}
  <Choice label="How long" options={[[false, 'This workout'], [true, 'Every time']]} value={swapping.always} pick={v => { swapping.always = v; }} look="page" />
  <div class="pick-list">{#each swapsFor(ex) as o (o.exercise_id)}<button type="button" onclick={() => swapTo(o.exercise_id)} class="meal-card"><Thumb id={o.exercise_id} /><span class="grow"><span class="b">{known(o.exercise_id).name}</span><br /><span class="sm muted">{o.reason}</span></span><Icon name="right" look="end" /></button>{/each}</div>
  <p class="sm muted">{together() ? 'This changes the exercise for both of you. ' : ''}If something hurts, stop. A swap is not a treatment for an injury.</p>
{/if}
