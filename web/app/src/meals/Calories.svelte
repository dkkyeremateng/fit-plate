<script lang="ts">
  import { changing, numbers, setMeals, settings } from '../core/meals.svelte';
  import Choice from '../parts/Choice.svelte';
  import Radio from '../parts/Radio.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import { changedBody, dropCalories, food, openPage, saveByHand, useAnswer, workOut } from './food.svelte';
  import NumInput from '../parts/NumInput.svelte';
  const s = $derived(settings()), f = $derived(food.now!), kg = $derived(f.answer ? Math.abs(f.answer.weekly_kg).toFixed(1) : '');
  let hand = $state<number | null>(null), wrong = $state(''), again = $state(false);
  const ACTIVE: [string, string, string][] = [['low', 'Mostly sitting', 'A desk or a shop, a car or trotro, and little exercise'], ['light', 'Some moving', 'On your feet part of the day, or exercise 1 to 3 days a week'], ['medium', 'Moving a lot', 'On your feet for hours, or exercise 3 to 5 days a week'], ['high', 'Heavy work', 'Farming, building or carrying loads, or hard training most days']];
  const effect = $derived.by(() => {
    if (!f.answer) return '';
    const { kcal, floor_kcal, weekly_kg: rate } = f.answer;
    if (f.body.weight_goal === 'hold') return `Eating ${kcal} should keep your weight about the same.`;
    if (f.body.weight_goal === 'gain') return rate < 0.05 ? 'That is the most this app sets. Ask a dietitian about eating more.' : `Eating ${kcal} should add about ${kg} kg a week at first.`;
    return rate > -0.1 ? `${kcal} is as low as this goes for you, so moving more helps more than eating less.` : `Eating ${kcal} should take off about ${kg} kg a week at first. Weight loss slows as you get lighter.${kcal === floor_kcal ? ' A bigger cut would be too low for you.' : ''}`;
  });
  async function byHand(event: SubmitEvent) {
    event.preventDefault();
    const least = s.kcal_floor;
    wrong = !hand || hand < least || hand > 4500 ? `Enter a target from ${least} to 4500.` : '';
    if (!wrong && await saveByHand(Math.round(hand!))) hand = null;
  }
</script>

{#snippet number(label: string, key: 'birth_year' | 'height_cm' | 'weight_kg', hint: string)}<label class="field-l">{label}<NumInput whole={key !== 'weight_kg'} placeholder={hint} bind:value={f.body[key]} oninput={changedBody} class="input" /></label>{/snippet}

{#if f.step >= 0}<h3>Daily calories</h3>{/if}
{#if s.kcal_target}<p>{numbers() || s.health_condition ? `Your target is ${s.kcal_target} kcal a day${s.kcal_by_hand ? ', set by hand' : ''}.` : 'You have a target, and it is hidden.'} Your portions follow it.</p>
{:else}<p class="muted">Optional. Without a target you get standard portions, for about 2,000 kcal a day.</p>{/if}
{#if s.health_condition === null}<p class="note">Answer the health question first. Then the app can work out a target.</p>{#if f.step < 0}<button type="button" onclick={() => openPage('health')} class="btn quiet">Go to the health question</button>{/if}
{:else if s.health_condition === false && s.kcal_target && !again}<button type="button" onclick={() => { again = true; }} class="btn soft">Work it out again</button>
{:else if s.health_condition === false}
  <p class="b">Sex, for the formula</p>
  <Choice label="Sex" options={[['female', 'Female'], ['male', 'Male']]} value={f.body.sex} pick={v => { f.body.sex = v; changedBody(); }} />
  <div class="three">{@render number('Born in', 'birth_year', '1990')}{@render number('Height, cm', 'height_cm', '165')}{@render number('Weight, kg', 'weight_kg', '70')}</div>
  <div><p class="b">In a normal week</p><p class="sm muted">Count your job, walking, farm work and housework, not only exercise. Between two? Pick the lower one.</p></div>
  <div role="radiogroup" aria-label="How active you are" class="rule">{#each ACTIVE as [id, name, about] (id)}<Radio {name} {about} on={f.body.activity === id} pick={() => { f.body.activity = id; changedBody(); }} />{/each}</div>
  <p class="b">Goal</p>
  <Choice label="Goal" options={[['lose', 'Lose slowly'], ['hold', 'Stay steady'], ['gain', 'Gain slowly']]} value={f.body.weight_goal} pick={v => { f.body.weight_goal = v; changedBody(); }} />
  <p role="alert" class="err">{f.wrong}</p>
  {#if f.why}<p id="food-result" role="alert" class="note">{f.why}</p>
  {:else if f.answer}<div id="food-result" role="status" class="result"><p><span class="fig">{f.answer.kcal}</span> kcal a day</p>
    <p>You use about {f.answer.need_kcal} kcal a day. {effect}</p>
    <p class="sm">This is an estimate. It can be 10% or more out, and it often reads high for Black adults. Your weekly weigh-ins matter more: with 3 a week, the weekly check-in corrects it. It won't suggest less than {f.answer.floor_kcal} kcal.</p>
    <div class="pair"><button type="button" onclick={changedBody} class="btn glass">Not now</button><button type="button" onclick={async () => { await useAnswer(); again = false; }} disabled={changing.busy} class="btn lime">Use {f.answer.kcal} kcal</button></div></div>
  {:else}<button type="button" onclick={workOut} disabled={f.busy} class="btn">Work out my calories</button>{/if}
{/if}
<details class="plain"><summary>{s.health_condition ? 'Your clinician gave you a target?' : 'Set it by hand'}</summary>
  <form onsubmit={byHand} novalidate class="stack" style="gap:8px;padding-top:8px"><div class="input-row"><NumInput whole aria-label="Calories a day" placeholder="Calories a day" bind:value={hand} class="input" /><button type="submit" disabled={changing.busy} class="btn">Save</button></div><p role="alert" class="err">{wrong}</p></form></details>
{#if s.kcal_target}<button type="button" onclick={dropCalories} disabled={changing.busy} class="link start">Remove my target</button>{/if}
{#if !s.health_condition}<SwitchRow name="Hide calories and grams" about="You keep your portions, without the numbers" on={s.hide_kcal} disabled={changing.busy} toggle={() => setMeals({ hide_kcal: !s.hide_kcal })} />{/if}
