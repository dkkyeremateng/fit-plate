<script lang="ts">
  import type { Advice } from '../core/advice.svelte';
  import { openTab } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  let { advice }: { advice: Advice } = $props();
</script>

<button type="button" onclick={() => openTab('recovery')} class="advice"><Icon name="recovery" /><span class="grow"><b>{advice.title}</b><br /><span class="sm">{advice.brief}</span></span><Icon name="right" look="end" /></button>
