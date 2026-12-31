<script lang="ts">
  // What someone had that wasn't one of their meals of the day.
  import { extrasOn, logTitle, logWords } from '../core/meals.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import { editLog } from '../sheets/Log.svelte';
  let { day }: { day: string } = $props();
</script>

{#each extrasOn(day) as log (log.id)}<li class="mrow done"><button type="button" onclick={() => editLog(log)} class="mrow-main"><LogPic {log} /><span class="grow"><span class="at">{log.time_name}</span><b>{logTitle(log)}</b>{#if logWords(log)}<span class="sm">{logWords(log)}</span>{/if}</span></button><span class="tock"><Icon name="check" heavy={3.2} /></span></li>{/each}
