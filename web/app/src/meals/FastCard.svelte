<script lang="ts">
  // Your eating hours, and how long until they start or end.
  import { changing, clockWords, eatingHours, leftWords, lowWeight, minuteNow, realFast, setMeals, startLater } from '../core/meals.svelte';
  import { addDays, today } from '../core/store.svelte';
  const eat = $derived(eatingHours(today())), then = $derived(eatingHours(addDays(today(), 1))?.from || 0), now = $derived(minuteNow()), open = $derived(!!eat && now >= eat.from && now < eat.to);
  const left = $derived(eat ? (open ? eat.to : now < eat.from ? eat.from : then + 1440) - now : 0), next = $derived(eat && now < eat.from ? eat.from : then), real = $derived(realFast()), at = (m: number) => `${m / 14.4}%`;
</script>

{#if eat}<section class="fast-card">
  {#if lowWeight()}<p><b>Your weight is low for your height.</b> Fasting isn't a good idea now, so talk to a clinician.</p><button type="button" onclick={() => setMeals({ fast_hours: 0 }, 'Fasting is off')} class="btn">Stop fasting</button>
  {:else}
    <div><p>{open ? `You can eat until ${clockWords(eat.to)}` : `Fasting until ${clockWords(next)}`}</p><p class="fig fast-left tab">{leftWords(Math.max(1, left))} left</p></div>
    <div class="fast-bar" role="img" aria-label="You eat from {clockWords(eat.from)} to {clockWords(eat.to)}"><div class="fb-track"><i style:left={at(eat.from)} style:width={at(eat.to - eat.from)}></i><b style:left={at(now)}></b></div><p class={['fb-ends sm', { near: eat.to - eat.from < 300 }]}><span style:left={at(eat.from)}>{clockWords(eat.from)}</span><span style:left={at(eat.to)}>{clockWords(eat.to)}</span></p></div>
    {#if real}<div class="fast-real"><p>{real.words}</p>{#if real.start}{const start = $derived(real.start)}{#if start.about}<p class="sm">{start.about}</p>{/if}<button type="button" onclick={() => startLater(start)} disabled={changing.busy} class="btn">{start.name}</button>{/if}</div>{/if}
    {#if !open}<p class="sm">Drink water during your fast. Stop and eat if you feel faint, dizzy, shaky, weak, confused or unable to concentrate, or if you have a bad headache. If you don't feel better soon after eating, get medical help. Don't start again until you have spoken to a clinician.</p>{/if}
  {/if}
</section>{/if}
