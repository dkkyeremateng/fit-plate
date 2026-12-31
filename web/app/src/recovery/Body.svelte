<script lang="ts">
  // The list of muscles further down says the same in words and works with a keyboard, so this picture is hidden from screen readers.
  import { muscles } from '../core/recovery.svelte';
  import { BODY, PARTS } from '../figures/body';
  import { pick, picked } from './picked.svelte';
  const MIRROR = 'matrix(-1 0 0 1 200 0)', all = $derived(muscles());
</script>

<div class="rec-bodies" aria-hidden="true">{#each ['front', 'back'] as const as view (view)}
  <figure><svg class="body-map" viewBox="14 4 172 420"><g class="b-base"><path d={BODY} /><path d={BODY} transform={MIRROR} /></g>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    {#each Object.entries(PARTS[view]) as [id, d] (id)}<g class={['b-m', all[id]?.state, { on: picked.id === id }]} data-muscle={id} onclick={() => pick(id, 'body')}><path {d} /><path {d} transform={MIRROR} /></g>{/each}</svg>
    <figcaption>{view === 'front' ? 'Front' : 'Back'}</figcaption></figure>{/each}
</div>
