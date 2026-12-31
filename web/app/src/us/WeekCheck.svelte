<script lang="ts">
  // The weekly check-in: what your weight did, and a small change to your calories if one helps. Nothing changes until you say so.
  import { change, changing, logsOn, loggedCount, myTimes, settings, total } from '../core/meals.svelte';
  import { addDays, data, niceDay, today } from '../core/store.svelte';
  import { noLosing, openFood } from '../meals/food.svelte';
  const c = $derived(data.meals!.check_in), goal = $derived(settings().weight_goal), kg = $derived(Math.abs(c.weekly_kg).toFixed(1));
  const why = $derived.by(() => {
    const by = c.to_kcal - c.from_kcal, slow = Math.abs(c.weekly_kg) < 0.1;
    if (by > 0) return goal === 'gain' ? "That's below your goal, so eat a little more." : goal === 'lose' ? "That's faster than your goal, so eat a little more." : 'You want to stay steady, so eat a little more.';
    if (by < 0) return goal === 'lose' ? 'Check your oil and starch portions first. If those are right, try a small cut.' : goal === 'gain' ? "That's faster than your goal, so try a small cut." : 'You want to stay steady, so try a small cut.';
    return goal === 'lose' && c.weekly_kg > -0.25 ? 'Eating less isn\'t a good idea for you, so try an extra walk instead.' : slow || goal !== 'hold' ? "That's on track." : "That's close enough to steady.";
  });
  // Whole days that came to less than the least the app would ever suggest. It may only be missing food, so the words are careful.
  const little = $derived([1, 2, 3, 4, 5, 6, 7].map(n => addDays(today(), -n)).filter(day => { const list = logsOn(day); return list.length && loggedCount(day) === myTimes().length && list.every(l => l.kcal !== null) && total(list, 'kcal') < settings().kcal_floor; }).length >= 3);
  const answer = (kcal: number) => change('POST', '/v1/meals/check-in', { kcal }, kcal === c.from_kcal ? 'Kept the same' : 'Changed. Your portions follow');
</script>

<section id="check-in" class="slab weight"><h2>Weekly check-in</h2>
  {#if c.see}<p role="alert" class="note">{c.see === 'fast_loss' ? 'You are losing weight faster than is good for you. Eat more, and please see a clinician.' : 'You have lost weight without planning to. Please see a clinician.'}</p>{/if}
  {#if little}<p class="note">You have logged very little this week. If you ate more, that is fine. If eating feels difficult, please talk to someone you trust or a clinician.</p>{/if}
  {#if c.state === 'care'}<p>You said a health condition applies to you, so the app doesn't suggest calories. Ask your clinician or a dietitian.</p>
  {:else if c.state === 'none'}<p>Once you have a calorie target, this compares it with your weight each week and suggests small changes.</p><button type="button" onclick={() => openFood('calories')} class="btn soft">Work out your calories</button>
  {:else if c.state === 'low'}<p>{noLosing(c.why)}</p><button type="button" onclick={() => openFood('calories')} class="btn soft">Change your goal</button>
  {:else if c.state === 'waiting'}<p>Nothing to change now. The next check-in is on {niceDay(c.due_on!)}. Weigh in on 3 days a week until then.</p>
  {:else if c.state === 'data'}<p>{c.recent_days < 3 ? `Weigh in on at least 3 days a week. You have ${c.recent_days} of 3 in the last 7 days.` : 'Keep weighing in. It takes about three weeks of weights to see where yours is going.'}</p>
  {:else}<div><h3>{+kg < 0.1 ? 'Your weight is holding steady' : `You are ${c.weekly_kg < 0 ? 'losing' : 'gaining'} about ${kg} kg a week`}</h3><p>{why}</p></div>
    <div class={{ pair: c.to_kcal !== c.from_kcal }}><button type="button" onclick={() => answer(c.from_kcal)} disabled={changing.busy} class={['btn', { quiet: c.to_kcal !== c.from_kcal }]}>{settings().hide_kcal ? 'Keep it the same' : `Keep ${c.from_kcal} kcal`}</button>{#if c.to_kcal !== c.from_kcal}<button type="button" onclick={() => answer(c.to_kcal)} disabled={changing.busy} class="btn">{settings().hide_kcal ? 'Make the change' : `Change to ${c.to_kcal}`}</button>{/if}</div>{/if}
</section>
