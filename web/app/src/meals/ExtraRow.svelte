<script lang="ts">
  // Something they had that wasn't one of their meals of the day.
  import { clock, logTitle, logWords } from '../core/meals.svelte';
  import type { MealLog } from '../core/types';
  import { lower } from '../core/words';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import { editLog } from '../sheets/Log.svelte';
  import { openBlock } from './picked.svelte';
  let { day, log }: { day: string; log: MealLog } = $props();
</script>

<li class="mrow done"><button type="button" onclick={() => openBlock({ kind: 'extra', day, id: log.id }, log.time_name)} class="mrow-main"><LogPic {log} /><span class="grow"><span class="at">{log.time_name}{typeof log.eaten_at === 'number' ? `, ${clock(log.eaten_at)}` : ''}</span><b>{logTitle(log)}</b>{#if logWords(log)}<span class="sm">{logWords(log)}</span>{/if}</span></button>
  <span class="mrow-do"><button type="button" onclick={() => editLog(log)} aria-label="Edit your {lower(logTitle(log))} log" class="tock big"><Icon name="check" heavy={3.2} /></button></span></li>
