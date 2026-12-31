<script lang="ts">
  import { recoveryOn, setSore, SORE, type Muscle } from '../core/recovery.svelte';
  import Choice from '../parts/Choice.svelte';
  let { muscle }: { muscle: Muscle } = $props();
</script>

<div class="rec-sore"><span class="b">Sore?</span><Choice label="How sore, {muscle.name.toLowerCase()}" options={SORE} value={recoveryOn()?.sore[muscle.id] ?? muscle.sore} pick={n => setSore(muscle.id, n)} /></div>
