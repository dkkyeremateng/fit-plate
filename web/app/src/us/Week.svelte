<script lang="ts">
  import { data, today, weekOf } from '../core/store.svelte';
  import { walkedToday } from '../core/partner.svelte';
  import { DAY_NAMES, inWeek, toggleWalk, walkTogether, type Week } from '../core/progress.svelte';
  import { plural } from '../core/words';
  import Icon from '../parts/Icon.svelte';
  let { week, mine }: { week: Week; mine: boolean } = $props();
</script>

<section class="slab">
  <div class="split base"><h2>This week</h2><p class="sm muted">{inWeek(week.workoutDays)} of {plural(week.goals.workouts, 'workout')}, {inWeek(week.walks)} of {plural(week.goals.walks, 'walk')}</p></div>
  <div class="wk">{#each weekOf(today()) as day, i (day)}
    {const lift = $derived(week.workoutDays.includes(day))}{const walk = $derived(week.walks.includes(day))}
    <div class={{ today: day === today() }}><span class="sm">{DAY_NAMES[i].slice(0, 3)}</span>
      <div role="img" aria-label="{DAY_NAMES[i]}: {lift ? '' : 'no '}workout" class="wk-cell {lift ? 'lift' : 'off'}"><Icon name="train" /></div>
      {#if mine}<button type="button" onclick={() => toggleWalk(day)} aria-label="Walk on {DAY_NAMES[i]}" aria-pressed={walk} disabled={day > today()} class="wk-cell {walk ? 'walk' : ''}"><Icon name="walk" /></button>
      {:else}<div role="img" aria-label="{DAY_NAMES[i]}: {walk ? '' : 'no '}walk" class="wk-cell {walk ? 'walk' : 'off'}"><Icon name="walk" /></div>{/if}</div>{/each}</div>
  {#if mine}
    {#if data.partner?.can_log_for_them}{#if walkedToday()}<p class="note good">You marked a walk with {data.partner.name} today.</p>{:else}<button type="button" onclick={walkTogether} class="btn quiet">I walked with {data.partner.name} today</button>{/if}{/if}
    <p class="sm muted">Tap a day to mark a walk. Finished workouts show by themselves.</p>{/if}
</section>
