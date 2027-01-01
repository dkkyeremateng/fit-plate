<script lang="ts">
  // What is on the plate, for a meal that isn't built as half veg and two quarters: in the words they have for it, or food by food.
  import type { Snippet } from 'svelte';
  import type { Meal, PartId, Side } from '../core/food.svelte';
  import type { Dished } from '../core/types';
  import { listWords, lower, upper } from '../core/words';
  import FoodPic from '../parts/FoodPic.svelte';
  import Pie from './Pie.svelte';
  import { served, type Served } from './served';
  let { meal, plates, sides, title, portion }: { meal: Meal; plates: { who: string; plate: Dished }[]; sides: Side[]; title: string; portion: Snippet<[string, Dished, string]> } = $props();
  const ours = $derived(plates.length > 1), all = $derived(served(meal, sides));
  const SHARE = ['', 'A quarter', 'Half', 'Three quarters', 'All'], COLOUR: Record<PartId, string> = { veg: 'var(--leaf)', protein: 'var(--deep)', starch: 'var(--tang)' };
  const HAS: Record<PartId, string[]> = { veg: ['Veg', 'Fruit'], protein: ['Protein', 'Milk and yoghurt', 'Nuts and seeds'], starch: ['Starch'] };
  // Someone who gets another starch than the meal has doesn't see the words for that one.
  const said = $derived((meal.plate || []).filter(p => p.part !== 'starch' || plates.every(x => (x.plate.side || '') === meal.side)).sort((a, b) => (b.quarters || 0) - (a.quarters || 0)));
  const from = (i: number) => said.slice(0, i).reduce((sum, p) => sum + (p.quarters || 0), 0);
  // What someone has in the place of the starch, like avocado, isn't in those words either.
  const swapped = $derived(said.length ? sides.filter(s => s.id !== meal.side).map(s => s.takes[0]!.food) : []), isSwap = (food: Served) => swapped.includes(food.food) && sides.some(s => s.name === food.name);
  const foodsOf = (part: PartId) => all.parts.filter(p => HAS[part].includes(p.name)).flatMap(p => p.foods).filter(f => !isSwap(f));
  const nameOf = (part: PartId) => part === 'veg' && !all.parts.some(p => p.name === 'Veg') && all.parts.some(p => p.name === 'Fruit') ? 'fruit' : part;
  const worded = (name: string) => said.some(s => HAS[s.part].includes(name)), rest = $derived(all.parts.map(p => worded(p.name) ? { name: 'In place of the starch', foods: p.foods.filter(isSwap) } : p).filter(p => p.foods.length));
  const shares = (food: Served) => {
    const has = plates.map(p => ({ who: p.who, much: food.much(p.plate) })).filter(x => x.much);
    return !ours ? has.map(x => upper(x.much)) : has.length > 1 && has.every(x => x.much === has[0]!.much) ? [`Each of you: ${has[0]!.much}`] : has.map(x => `${x.who}: ${x.much}`);
  };
</script>

{#if said.length}<dl class="parts">{#each said as p, i (p.part)}{const foods = $derived(foodsOf(p.part))}
  <div class="part">{#if p.quarters}<Pie from={from(i)} share={p.quarters} colour={COLOUR[p.part]} />{:else if foods[0]}<FoodPic id={foods[0].food} />{:else}<span></span>{/if}
    <div><dt class="b">{p.quarters ? `${SHARE[p.quarters]} ${nameOf(p.part)}` : upper(nameOf(p.part))}{ours ? ', both of you' : ''}</dt><dd>{p.words}
      {#if p.part === 'starch' && foods.length === 1}<div class={{ pair: ours }}>{#each plates as x (x.who)}{@render portion(x.who, x.plate, upper(foods[0]!.much(x.plate)))}{/each}</div>
      {:else if p.part !== 'veg'}{#each foods as food, n (n)}{#each shares(food) as line, k (k)}<p class="sm muted">{foods.length > 1 ? `${food.name}: ${lower(line)}` : line}</p>{/each}{/each}{/if}</dd></div></div>{/each}</dl>{/if}
{#if rest.length}<div class="served">{#if !said.length}<h3>{title}</h3>{/if}
  <dl>{#each rest as part (part.name)}<div><dt class="sm muted">{part.name}</dt>
    {#each part.foods as food, n (n)}<dd class="food-row"><FoodPic id={food.food} /><div class="grow"><p class="b">{food.name}</p>{#each shares(food) as line, k (k)}<p class="sm">{line}</p>{/each}</div></dd>{/each}</div>{/each}</dl>
  {#if !said.length && all.also.length}<p class="muted">Also in it: {listWords(all.also)}.</p>{/if}</div>{/if}
