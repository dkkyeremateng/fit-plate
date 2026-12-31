<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openMuscles = () => openSheet('muscles', { title: 'Muscles worked', close: 'Done', pop: true });
</script>

<script lang="ts">
  import { half, muscleWeek, planDays } from '../core/muscles';
  import { plural } from '../core/words';
  const list = $derived(muscleWeek()), most = $derived(Math.max(1, ...list.flatMap(m => [m.done, m.plan]))), wide = (n: number) => `${n / most * 100}%`;
</script>

<section class="slab"><ul class="muscle-key sm" aria-hidden="true"><li><i class="done"></i>Done this week</li><li><i></i>Your plan, {plural(planDays(), 'workout')} a week</li></ul>
  <ul class="muscles">{#each list as m (m.id)}<li><p class="split base"><span class="b">{m.name}</span><span class="sm muted tab">{m.done >= m.plan ? half(m.done) : `${half(m.done)} of ${m.plan}`} {m.done >= m.plan && m.done <= 1 ? 'set' : 'sets'}</span></p>
    <div class="bars" aria-hidden="true"><i style:width={wide(m.plan)}></i><i class="done" style:width={wide(m.done)}></i></div></li>{/each}</ul></section>
<p class="sm muted">A set counts as one for the main muscles it works, and as half for the ones that help. About 4 sets a week is a good minimum for each muscle.</p>
