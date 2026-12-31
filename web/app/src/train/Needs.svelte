<script lang="ts">
  import { data } from '../core/store.svelte';
  import { doing, lifters } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import Gear from '../parts/Gear.svelte';
  let { list }: { list: Exercise[] } = $props();
  const need = $derived(data.catalogue.equipment.filter((g: any) => list.some(ex => lifters().some(p => doing(ex, p).equipment.includes(g.id)))));
  const missing = $derived(data.plan?.offer?.kind === 'equipment_removed' ? [] : data.catalogue.equipment.filter((g: any) => list.some(ex => ex.slot.missing.includes(g.id))));
</script>

<div class="need"><p class="b">{need.length ? "You'll need" : 'No equipment needed'}</p>
  {#if need.length}<ul class="gear-list">{#each need as g (g.id)}<li><Gear id={g.id} />{g.short_name}</li>{/each}</ul>{/if}</div>
{#if missing.length}<p class="note">You haven't said you have: {missing.map((g: any) => g.short_name.toLowerCase()).join(', ')}. Swap those exercises, or change your equipment under Your plan.</p>{/if}
