<script lang="ts">
  // What to get ready. Together, when one of you needs less, it says who needs what.
  import { data } from '../core/store.svelte';
  import { doing, isMe, lifters, nameOf } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import Gear from '../parts/Gear.svelte';
  let { list }: { list: Exercise[] } = $props();
  const needs = $derived.by(() => {
    const each = lifters().map(p => ({ p, gear: data.catalogue.equipment.filter((g: any) => list.some(ex => doing(ex, p).equipment.includes(g.id))) }));
    const same = each.every(x => x.gear.length === each[0].gear.length && x.gear.every((g: any) => each[0].gear.includes(g)));
    return (same ? each.slice(0, 1) : each).map(x => ({ ...x, words: same ? (x.gear.length ? "You'll need" : 'No equipment needed') : isMe(x.p) ? (x.gear.length ? "You'll need" : 'You need no equipment') : x.gear.length ? `${nameOf(x.p)} will need` : `${nameOf(x.p)} needs no equipment` }));
  });
  const missing = $derived(data.plan?.offer?.kind === 'equipment_removed' ? [] : data.catalogue.equipment.filter((g: any) => list.some(ex => ex.slot.missing.includes(g.id))));
</script>

{#each needs as { p, gear, words } (p)}<div class="need"><p class="b">{words}</p>
  {#if gear.length}<ul class="gear-list">{#each gear as g (g.id)}<li><Gear id={g.id} />{g.short_name}</li>{/each}</ul>{/if}</div>{/each}
{#if missing.length}<p class="note">You haven't said you have: {missing.map((g: any) => g.short_name.toLowerCase()).join(', ')}. Swap those exercises, or change your equipment under Your plan.</p>{/if}
