<script lang="ts">
  import { DAY_NAMES } from '../core/progress.svelte';
  import { myReminders, remind, remindDay, reminders, remindTest, remindTime, trouble } from '../core/reminders.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  const mine = $derived(myReminders()), no = $derived(mine ? trouble() : ''), on = $derived(!!mine?.this_device && !no);
</script>

<section class="slab"><h3>Reminders</h3>
  {#if !mine}<p class="muted">{reminders.offline ? 'Connect to the internet to see your reminders.' : 'Getting your reminders…'}</p>
  {:else if no}<p class="muted">{no}</p>
  {:else}<SwitchRow name="Remind me on workout days" about={on ? '' : 'A notification on this phone, on the days you choose'} {on} toggle={() => remind(!on)} />{/if}
  {#if on}
    <div role="group" aria-label="Days to remind you" class="seg week-days">{#each DAY_NAMES as name, i (name)}<button type="button" onclick={() => remindDay(i + 1)} aria-label={name} aria-pressed={mine.days.includes(i + 1)}>{name.slice(0, 3)}</button>{/each}</div>
    <label class="field-l">Time<input type="time" required value={mine.time} onchange={event => remindTime(event.currentTarget.value)} class="input" /></label>
    <p class="sm muted">You won't get one on a day you've already trained. Only you see these.</p>
    <button type="button" onclick={remindTest} class="btn quiet">Send one now to try it</button>
  {/if}</section>
