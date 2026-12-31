<script lang="ts">
  // This week: a ring for the meals you logged, and a mark for a workout or a walk.
  import { loggedCount, myTimes, ready } from '../core/meals.svelte';
  import { today, weekOf } from '../core/store.svelte';
  import { DAY_NAMES, walkedOn } from '../core/progress.svelte';
  import { plural } from '../core/words';
  import Rings from '../parts/Rings.svelte';
  import { trainedOn } from '../train/week.svelte';
  import { seeDay, viewed } from './day.svelte';
  const all = $derived(ready() ? myTimes().length : 0);
</script>

<div class="strip" role="group" aria-label="This week">{#each weekOf(today()) as day, i (day)}
  {const lift = $derived(trainedOn().includes(day))}{const walk = $derived(walkedOn(day))}{const n = $derived(all ? loggedCount(day) : 0)}
  <button type="button" onclick={() => seeDay(day)} aria-pressed={day === viewed()} aria-label="{DAY_NAMES[i]}{n ? `, ${n} of ${plural(all, 'meal')} logged` : ''}{lift ? ', trained' : ''}{walk ? ', walked' : ''}" class={{ today: day === today(), ahead: day > today() }}><span class="wd">{DAY_NAMES[i].slice(0, 3)}</span><span class="disc"><Rings parts={[all ? [n / all, 'var(--tang-line)'] : [+lift, 'var(--sky)']]} size={40} wide={4} /><b>{+day.slice(8)}</b></span><i class={{ lift, walk }}></i></button>{/each}</div>
