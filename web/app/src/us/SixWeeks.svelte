<script lang="ts">
  // The last six weeks, a row for each. It starts with the first week that has something in it.
  import { addDays, dayWords, today, weekOf } from '../core/store.svelte';
  import type { Week } from '../core/progress.svelte';
  import { plural } from '../core/words';
  let { week }: { week: Week } = $props();
  const monday = $derived(weekOf(today())[0]);
  const all = $derived([5, 4, 3, 2, 1, 0].map(n => weekOf(addDays(monday, -7 * n)).map(day => ({ day, lift: week.workoutDays.includes(day), walk: week.walks.includes(day) }))));
  type Row = (typeof all)[number];
  const some = (list: Row) => list.some(d => d.lift || d.walk), rows = $derived(all.slice(Math.max(0, all.findIndex(some))));
  const words = (list: Row) => `${plural(list.filter(d => d.lift).length, 'workout')} and ${plural(list.filter(d => d.walk).length, 'walk')}`, small = (day: string) => dayWords(day, { day: 'numeric', month: 'short' });
</script>

{#if all.slice(0, 5).some(some)}
  <section class="slab six">
    <div><h2>Last {['', '', 'two', 'three', 'four', 'five', 'six'][rows.length]} weeks</h2><p class="sm muted">{words(rows.flat())}</p></div>
    <div class="six-w">
      <div class="six-r six-h" aria-hidden="true"><span></span>{#each ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as d, i (i)}<span>{d}</span>{/each}</div>
      {#each rows as row, i (row[0].day)}{const name = $derived(i === rows.length - 1 ? 'This week' : small(row[0].day))}
        <div class="six-r" role="img" aria-label="{i === rows.length - 1 ? name : `Week of ${name}`}: {words(row)}"><span class="six-d">{name}</span>{#each row as d (d.day)}<i class={{ lift: d.lift, walk: d.walk, now: d.day === today(), next: d.day > today() }}></i>{/each}</div>{/each}
    </div>
    <ul class="six-key" aria-hidden="true"><li><i class="lift"></i>Workout</li><li><i class="walk"></i>Walk</li><li><i class="lift walk"></i>Both</li></ul>
  </section>
{/if}
