<script lang="ts">
  // For a meal with a photo: show that, or a drawing of it. `path` is where the API has it, and `took` gets its answer.
  // `inApp`: the meal has a drawing in the app, so nothing is made for it.
  import { call, why } from '../core/api';
  import { drawer, drawOn, drawUnasked } from '../core/drawings.svelte';
  import { data } from '../core/store.svelte';
  import { sync } from '../core/sync.svelte';
  import type { Pictured } from '../core/types';
  import { toast } from '../core/ui.svelte';
  import Choice from './Choice.svelte';
  import DrawAsk from './DrawAsk.svelte';
  let { of, path, took, inApp = false }: { of: Pictured; path: string; took: (answer: any) => void; inApp?: boolean } = $props();
  let busy = $state(false), asking = $state(false);
  const made = $derived(of.drawing?.state), has = $derived(inApp || made === 'ready');
  async function show(what: 'photo' | 'drawing', again = false) {
    if (busy) return;
    busy = true;
    try {
      if (data.mePatch) await sync(); // they said yes a moment ago
      took(await call('PUT', `${path}/drawing`, { show: what, ...(again && { again }) }));
    } catch (error) { toast(why(error)); }
    busy = false;
  }
  const make = () => { if (drawUnasked()) asking = true; else show('drawing'); };
</script>

{#if of.photo && (has ? drawer() || of.drawn : drawer() && data.me?.draw_with !== 'no')}<div class="stack draw-choice" style="gap:10px">
  {#if has}<Choice label="What shows for this meal" options={[['drawing', 'Drawing'], ['photo', 'My photo']]} value={of.drawn ? 'drawing' : 'photo'} pick={v => { if ((v === 'drawing') !== !!of.drawn) show(v as 'photo' | 'drawing'); }} />
    {#if !inApp && of.drawn && drawOn()}<button type="button" onclick={() => show('drawing', true)} disabled={busy} class="link">Draw it again</button>{/if}
  {:else if made === 'waiting'}<p role="status" class="note info">Your meal is being drawn. That takes about a minute, and you can close the app. Your photo shows until then.</p>
  {:else if asking && drawUnasked()}<DrawAsk yes={() => show('drawing')} />
  {:else}{#if made === 'failed'}<p class="note">The drawing didn't work this time, so your photo stays.</p>{/if}
    <button type="button" onclick={make} disabled={busy} class="btn quiet">{made === 'failed' ? 'Try again' : 'Make a drawing of it'}</button>{/if}</div>{/if}
