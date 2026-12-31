<script lang="ts">
  // One of the two of you: this week as two rings.
  import { data } from '../core/store.svelte';
  import { inWeek, type Week } from '../core/progress.svelte';
  import { shortName } from '../core/words';
  import Avatar from '../parts/Avatar.svelte';
  import Icon from '../parts/Icon.svelte';
  import Rings from '../parts/Rings.svelte';
  import { show } from './whose.svelte';
  import { toTop } from '../core/ui.svelte';
  let { mine, week }: { mine: boolean; week: Week | null } = $props();
  const name = $derived(mine ? data.me!.name : data.partner.name), lift = $derived(week ? inWeek(week.workoutDays) : 0), walk = $derived(week ? inWeek(week.walks) : 0);
  const parts = $derived<[number, string][]>(week ? [[lift / week.goals.workouts, mine ? 'var(--lime)' : '#fff'], [walk / week.goals.walks, mine ? 'var(--sky)' : '#FFC9D8']] : [[0, '#fff']]);
</script>

<svelte:element this={data.partner ? 'button' : 'div'} type={data.partner ? 'button' : undefined} role={data.partner ? 'button' : undefined} onclick={data.partner ? () => { show(mine ? 'me' : 'partner'); toTop(); } : undefined} class="half {mine ? 'mine' : 'theirs'}">
  <span class="half-ring"><Rings {parts} size={120} wide={11} track={mine ? 'rgb(255 255 255 / .16)' : 'rgb(255 255 255 / .28)'} /><Avatar {name} theirs={!mine} size="" /></span>
  <b class="half-n">{shortName(name)}</b>
  <span class="half-w">{#if week}<span><Icon name="train" />{lift} of {week.goals.workouts}<span class="sr"> workouts</span></span><span><Icon name="walk" />{walk} of {week.goals.walks}<span class="sr"> walks</span></span>{:else}Not shared{/if}</span>
</svelte:element>
