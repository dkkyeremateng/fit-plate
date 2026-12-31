<script lang="ts">
  // A figure with everything around it: which kind, how a rep goes, and pause.
  import { hasDemo } from './clocks.svelte';
  import Figure from './Figure.svelte';
  import Pause from './Pause.svelte';
  import Phases from './Phases.svelte';
  import Variants from './Variants.svelte';
  let { id }: { id: string } = $props();
</script>

{#if hasDemo(id)}
  <Variants {id} />
  <Figure {id} />
  <div class="stage-foot"><Phases {id} /><Pause {id} /></div>
{/if}
