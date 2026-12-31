<script lang="ts">
  // The workouts that were made, before anything changes.
  import { specLabel } from '../core/labels';
  import { inDraft, plan, watchNew } from '../core/plan.svelte';
  import { restOf } from '../core/pace.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import WatchMark from '../parts/WatchMark.svelte';
</script>

{#each plan.draft!.workouts as w (w.label)}
  <section class="slab list"><div class="list-h split base"><h3>{w.name}</h3><p class="sm muted">About {w.minutes} min</p></div>
    <ul class="rule">{#each inDraft(w.label) as ex (ex.id)}<li><button type="button" onclick={() => watchNew(w.label, ex.id)} class="ex-row"><Thumb id={ex.id} /><span class="grow"><span class="b">{ex.name}</span>{#if ex.is_new && !plan.setupFor} <span class="tag soft">New</span>{/if}<br /><span class="sm muted">{specLabel(ex)}, {restOf(ex)} s rest</span></span><WatchMark /></button></li>{/each}</ul></section>
{/each}
