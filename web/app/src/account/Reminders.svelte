<script lang="ts">
  import { DAY_NAMES } from '../core/progress.svelte';
  import { kitchenTime, myReminders, remind, remindDay, reminders, remindTest, remindTime, trouble } from '../core/reminders.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  const mine = $derived(myReminders()), no = $derived(mine ? trouble() : ''), train = $derived(!!mine?.this_device && !no), cook = $derived(!!mine?.kitchen_here && !no);
</script>

{#if !mine}<p class="muted">{reminders.offline ? 'Connect to the internet to see your reminders.' : 'Getting your reminders…'}</p>
{:else if no}<p class="muted">{no}</p>
{:else}
  <section class="slab"><SwitchRow name="Remind me on workout days" about={train ? '' : 'A notification on this phone, on the days you choose'} on={train} toggle={() => remind('workouts', !train)} />
    {#if train}
      <div role="group" aria-label="Days to remind you" class="seg week-days">{#each DAY_NAMES as name, i (name)}<button type="button" onclick={() => remindDay(i + 1)} aria-label={name} aria-pressed={mine.days.includes(i + 1)}>{name.slice(0, 3)}</button>{/each}</div>
      <label class="field-l">Time<input type="time" required value={mine.time} onchange={event => remindTime(event.currentTarget.value)} class="input" /></label>
      <p class="sm muted">This is also the time you usually train. Move one and the other moves with it. You won't get one on a day you've already trained.</p>
      <button type="button" onclick={() => remindTest('workouts')} class="btn quiet">Send one now to try it</button>
    {/if}</section>
  <section class="slab"><SwitchRow name="Remind me what the kitchen needs" about={cook ? '' : 'In the evening: what to take out of the freezer, soak or cook for the next day'} on={cook} toggle={() => remind('kitchen', !cook)} />
    {#if cook}
      <label class="field-l">Time in the evening<input type="time" required value={mine.kitchen_time} onchange={event => kitchenTime(event.currentTarget.value)} class="input" /></label>
      <p class="sm muted">It tells you what to take out of the freezer, soak or cook for the next day. When there is nothing to do, you won't get one.</p>
      <button type="button" onclick={() => remindTest('kitchen')} class="btn quiet">Send a kitchen reminder now to try it</button>
    {/if}</section>
  <p class="sm muted">The switches are for this phone. Only you see your reminders.</p>
{/if}
