<script lang="ts" module>
  import { readOlder } from '../core/meals.svelte';
  import { openSheet } from '../core/ui.svelte';
  export function openDiary() { openSheet('diary', { title: 'Meals you logged' }); readOlder(true); }
</script>

<script lang="ts">
  import { everyLog, logTitle, logWords, mealHours, numbers, older, timeWords, total } from '../core/meals.svelte';
  import { niceDay } from '../core/store.svelte';
  import type { MealLog } from '../core/types';
  import { lower } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import { editLog } from './Log.svelte';
  const list = $derived(everyLog()), days = $derived([...new Set(list.map(l => l.date))].sort().reverse());
  const hours = $derived(mealHours()), at = (l: MealLog) => l.eaten_at ?? hours[l.time_id || ''] ?? 1440, on = (day: string) => list.filter(l => l.date === day).sort((a, b) => at(a) - at(b));
</script>

{#each days as day (day)}{const these = $derived(on(day))}{const kcal = $derived(total(these, 'kcal'))}
  <section class="diary-day"><div class="split base"><h3>{niceDay(day)}</h3>{#if numbers() && kcal}<p class="sm muted tab">{kcal} kcal</p>{/if}</div>
    <div class="diary-row">{#each these as log (log.id)}<button type="button" onclick={() => editLog(log)} aria-label="Edit {lower(log.time_name)}: {logTitle(log)}"><LogPic {log} /><span class="sm muted">{log.time_name}{timeWords(log)}</span><span class="b">{logTitle(log)}</span>{#if logWords(log)}<span class="sm muted">{logWords(log)}</span>{/if}</button>{/each}</div></section>
{:else}{#if !older.busy}<div class="empty"><Dish id="plain" /><p>Nothing yet. Meals you log show here, with their pictures.</p></div>{/if}{/each}
{#if older.wrong}<p role="alert" class="note">{older.wrong}</p>{/if}
{#if older.next || older.wrong}<button type="button" onclick={() => readOlder()} disabled={older.busy} class="btn quiet">{older.wrong ? 'Try again' : 'Show older'}</button>{/if}
