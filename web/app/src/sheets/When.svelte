<script lang="ts" module>
  // When you train: only today, or every day. The reminder goes with it.
  import { adviceToday, restToday } from '../core/advice.svelte';
  import { offToday } from '../core/days.svelte';
  import { clock, minuteNow, setMeals, settings } from '../core/meals.svelte';
  import { keep, restingToday } from '../core/recovery.svelte';
  import { myReminders, reminderMoved } from '../core/reminders.svelte';
  import { closeSheet, openSheet, toast } from '../core/ui.svelte';
  import { betterWords, canKeep, liftAt, suggestedAt, workoutAt } from '../today/day.svelte';

  type Often = 'today' | 'always';
  const d = $state<{ time: string; often: Often; wrong: string; busy: boolean }>({ time: '', often: 'today', wrong: '', busy: false });
  const box = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  // later: from a day to come, where only the usual time can change.
  export function openWhen(later = false) {
    Object.assign(d, { time: box(later ? workoutAt() : suggestedAt() ?? liftAt()), often: later ? 'always' : 'today', wrong: '', busy: false });
    openSheet('when', { title: 'When you train', pop: true });
  }
  export function trainAt(minute: number) {
    keep({ train_at: minute, ...(restingToday() && { rest_day: false }) });
    toast(`Today you train at ${clock(minute)}`);
  }
  async function saveIt(event: SubmitEvent) {
    event.preventDefault();
    if (d.busy) return;
    const [h, m] = d.time.split(':').map(Number), minute = h * 60 + m;
    if (!d.time) { d.wrong = 'Choose a time'; return; }
    if (d.often === 'today') {
      if (minute < minuteNow()) { d.wrong = 'That time has gone by. Choose a later one, or start now'; return; }
      trainAt(minute);
    } else {
      d.busy = true;
      const ok = await setMeals({ hours: { ...settings().hours, workout: minute } }, `You usually train at ${clock(minute)} now`);
      d.busy = false;
      if (!ok) return;
      reminderMoved(minute);
      if (minute >= minuteNow() && !restingToday() && !offToday()) keep({ train_at: minute }); // today too
    }
    closeSheet('when');
  }
</script>

<script lang="ts">
  import Choice from '../parts/Choice.svelte';
  import { ready } from '../core/meals.svelte';
  import { doneToday } from '../core/session.svelte';
  import { today } from '../core/store.svelte';
  import { viewed } from '../today/day.svelte';
  const here = $derived(viewed() === today()), at = $derived(here ? suggestedAt() : null), better = $derived(here && betterWords()), rings = $derived(!!myReminders()?.this_device);
  // One tap for the time that suits it and for the usual one.
  const quick = $derived(at === null ? [] : [[box(at), `${clock(at)}, suits you better`], ...(canKeep() ? [[box(workoutAt()), `${clock(workoutAt())}, as usual`]] : [])] as [string, string][]);
</script>

<form onsubmit={saveIt} novalidate class="slab">
  {#if better}<p>{adviceToday()?.brief}{at === null ? '' : ` ${clock(at)} is the first time that is an hour away from your meals.`}</p>{/if}
  {#if quick.length > 1}<div class="chips">{#each quick as [time, words] (time)}<button type="button" onclick={() => { d.time = time; d.wrong = ''; }} aria-pressed={d.time === time} class="chip kind">{words}</button>{/each}</div>{/if}
  <label class="field-l">Time<input type="time" required bind:value={d.time} class="input" /></label>
  {#if here && ready()}<Choice label="How often" options={[['today', 'Only today'], ['always', 'Every day']]} value={d.often} pick={(x: Often) => { d.often = x; d.wrong = ''; }} />{/if}
  <p class="sm muted">{d.often === 'today' ? `Your usual time stays ${clock(workoutAt())}.` : 'This is your usual time from now on.'}{rings ? ' Your reminder moves with it.' : ''}</p>
  <p role="alert" class="err">{d.wrong}</p>
  <button type="submit" disabled={d.busy} class="btn">Save</button>
  {#if here && !restingToday() && !offToday() && !doneToday()}<button type="button" onclick={() => { closeSheet('when'); restToday(); }} class="btn quiet">Make today a rest day</button>{/if}
</form>
