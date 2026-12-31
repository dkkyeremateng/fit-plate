<script lang="ts">
  // How often they cook, with the page to change it.
  import { cooking, lowerDay, rhythmName } from '../core/cooking.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import { openCooking } from '../sheets/Cooking.svelte';
  const next = $derived(cooking().next);
</script>

<GoRow name="How often you cook" about="{rhythmName()}{next ? `. Next: ${lowerDay(next)}` : ''}" icon="pot" colour="var(--tang)" go={openCooking} />
