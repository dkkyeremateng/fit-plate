<script lang="ts">
  // One meal of the chosen day: tap it for the plate and the recipe, or log and swap right here.
  import { toMake } from '../core/cooking.svelte';
  import { mealOf } from '../core/food.svelte';
  import { canSwap, kcalWords, logged, logTitle, logWords, planned, shared, timeWords } from '../core/meals.svelte';
  import { isOut, outWords, partnerHas } from '../core/out.svelte';
  import { data, today } from '../core/store.svelte';
  import { lower, upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import { openOut } from '../sheets/Out.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import { openBlock } from './picked.svelte';
  let { day, time }: { day: string; time: { id: string; name: string; me: boolean; partner: boolean } } = $props();
  const plan = $derived(planned(day, time.id)), meal = $derived(mealOf(plan?.meal_id)), log = $derived(time.me ? logged(day, time.id) : undefined), out = $derived(time.me && isOut(day, time.id)), theirs = $derived(mealOf(partnerHas(day, time.id))?.short_name);
  const who = $derived(!time.me ? `, just ${data.partner?.name}` : out ? '' : shared() && (!time.partner || plan?.partner_out) ? ', just you' : '');
  const line = $derived(log?.skipped ? 'You skipped this' : log ? [log.planned || !plan?.meal_id || log.meal_id === plan.meal_id ? 'Logged' : 'You had this instead', lower(logWords(log))].filter(Boolean).join(', ') : out ? upper([outWords(day, time.id), theirs && `${data.partner?.name} has ${theirs}`].filter(Boolean).join('. ')) : meal ? upper([kcalWords(plan?.plate, meal), toMake(meal, day, time.id)].filter(Boolean).join(', ')) : '');
</script>

<li class={['mrow', { done: !!log }]}>
  <button type="button" onclick={() => openBlock({ kind: 'meal', day, time: time.id }, time.name)} class="mrow-main">{#if log}<LogPic {log} />{:else if out}<OutPic />{:else}<Dish id={meal?.id} />{/if}<span class="grow"><span class="at">{time.name}{who}{timeWords(log)}</span><b>{log ? logTitle(log) : out ? 'Eating out' : meal?.short_name || 'Nothing planned'}</b>{#if line}<span class="sm">{line}</span>{/if}</span></button>
  <span class="mrow-do">{#if log}<button type="button" onclick={() => openLog(day, time.id)} aria-label="Edit your {lower(time.name)} log" class={['tock big', { skip: log.skipped }]}><Icon name={log.skipped ? 'minus' : 'check'} heavy={3.2} /></button>{:else}
    {#if canSwap(day)}<button type="button" onclick={() => out ? openOut(day, time.id) : openPicker(day, time.id)} aria-label="{out ? 'Change' : 'Swap'} {lower(time.name)}" class="chip round"><Icon name="swap" /></button>{/if}
    {#if time.me && day <= today()}<button type="button" onclick={() => openLog(day, time.id)} aria-label="Log {lower(time.name)}" class="chip strong">Log</button>{/if}{/if}</span>
</li>
