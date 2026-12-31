<script lang="ts">
  // Along the top of the workout: a part for each exercise that fills up with its sets.
  import { exercises, lifters, setsOf } from '../core/session.svelte';
  import { openSheet, openTab } from '../core/ui.svelte';
  import { setsDone } from '../core/workout.svelte';
  import type { Exercise } from '../core/types';
  import Icon from '../parts/Icon.svelte';
  let { now }: { now?: string } = $props();
  const count = $derived(setsDone());
  const share = (ex: Exercise) => { const rows = lifters().flatMap(p => setsOf(ex, p)); return rows.filter(r => r.done).length / rows.length * 100; };
</script>

<header class="p-bar">
  <button type="button" onclick={() => openTab('today')} aria-label="Back to today. Your workout stays open" class="ring-btn"><Icon name="down" /></button>
  <div class="p-prog" role="img" aria-label="{count.done} of {count.all} sets done">{#each exercises() as ex (ex.id)}<i style:flex={ex.sets} class={{ now: ex.id === now }}><b style:width="{share(ex)}%"></b></i>{/each}</div>
  <button type="button" onclick={() => openSheet('session', { title: 'This workout', pop: true })} aria-label="All exercises and sets" class="ring-btn sess-btn"><Icon name="list" /></button>
</header>
