<script lang="ts">
  // The photo of a meal someone logged, or a drawing of it.
  import { call } from '../core/api';
  import { hasArt } from '../core/food.svelte';
  import { allLogs, setPicture } from '../core/meals.svelte';
  import { addDays, data } from '../core/store.svelte';
  import type { MealLog } from '../core/types';
  import DrawChoice from './DrawChoice.svelte';
  let { log }: { log: MealLog } = $props();
  // The newest two weeks are looked at by core/sync. An older one only while it is open.
  const old = $derived(log.drawing?.state === 'waiting' && !allLogs().some(l => l.id === log.id));
  $effect(() => {
    if (!old) return;
    const { id, date } = log, timer = setInterval(async () => {
      try { const found = (await call('GET', `/v1/meals/logs?before=${addDays(date, 1)}`)).logs.find((l: MealLog) => l.id === id); if (found) setPicture(id, found); } catch (error) { console.warn('The drawing shows later', error); }
    }, 10e3);
    return () => clearInterval(timer);
  });
</script>

{#if !data.mealPics[log.id] && !data.mealLogs[log.id]}<DrawChoice of={log} path="/v1/meals/logs/{log.id}" inApp={hasArt(log.meal_id)} took={answer => setPicture(log.id, answer)} />{/if}
