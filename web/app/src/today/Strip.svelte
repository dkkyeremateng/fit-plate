<script lang="ts">
  import { today, weekOf } from '../core/store.svelte';
  import { DAY_NAMES, walkedOn } from '../core/progress.svelte';
  import Rings from '../parts/Rings.svelte';
  import { trainedOn } from '../train/week.svelte';
  import { seeDay, viewed } from './day.svelte';
</script>

<div class="strip" role="group" aria-label="This week">{#each weekOf(today()) as day, i (day)}
  {const lift = $derived(trainedOn().includes(day))}{const walk = $derived(walkedOn(day))}
  <button type="button" onclick={() => seeDay(day)} aria-pressed={day === viewed()} aria-label="{DAY_NAMES[i]}{lift ? ', trained' : ''}{walk ? ', walked' : ''}" class={{ today: day === today(), ahead: day > today() }}><span class="wd">{DAY_NAMES[i].slice(0, 3)}</span><span class="disc"><Rings parts={[[+lift, 'var(--sky)']]} size={40} wide={4} /><b>{+day.slice(8)}</b></span><i class={{ lift, walk }}></i></button>{/each}</div>
