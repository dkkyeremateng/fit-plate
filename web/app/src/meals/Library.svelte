<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openLibrary = () => openSheet('library', { title: `All ${library()!.meals.length} meals` });
</script>

<script lang="ts">
  import { plural } from '../core/words';
  // Every meal there is. Under the week on a computer, a page of its own on a phone.
  import { library, type Meal, type Size } from '../core/food.svelte';
  import Find from '../parts/Find.svelte';
  import { bestFirst, found } from './find';
  import MealCard from './MealCard.svelte';
  import { isPicked, openBlock } from './picked.svelte';
  import { plansToShow, suits } from './suits';
  import { isLeftOut, isWanted } from './tastes.svelte';
  let { id = '' }: { id?: string } = $props(); // of its sheet
  let typed = $state('');
  let plan = $state(''); // only the meals for this eating plan
  const plans = $derived(plansToShow().filter(p => p.id !== 'balanced' && library()!.meals.some(m => suits(m, p.id))));
  const list = $derived(found(bestFirst(), typed).filter(m => !plan || suits(m, plan)));
  const GROUPS: [Size, string][] = [['breakfast', 'Breakfast'], ['main', 'Lunch and dinner'], ['snack', 'Snacks']];
  const MORE = 'Planned more often';
  // What they asked for is easy to find again, and to change back.
  const groups = $derived<[string, Meal[]][]>([[MORE, list.filter(m => isWanted(m.id))], ...GROUPS.map(([size, title]): [string, Meal[]] => [title, list.filter(m => m.suits[0] === size && !isLeftOut(m.id))]), ['Left out', list.filter(m => isLeftOut(m.id))]]);
</script>

<section class="library"><div class="lib-top">{#if !id}<h2>All {library()!.meals.length} meals</h2>{/if}<p class="sm muted">Food values are estimates and depend on how you cook.</p><Find label="Find a meal or a food" bind:value={typed} none={!list.length} />
  {#if plans.length}<div class="chips" role="group" aria-label="Only meals for an eating plan">{#each [{ id: '', name: 'All' }, ...plans] as p (p.id)}<button type="button" onclick={() => { plan = p.id; }} aria-pressed={plan === p.id} class="chip kind">{p.name}</button>{/each}</div>{/if}
  {#if plan}<p class="sm muted" role="status">{plural(list.length, 'meal')}. Open one to see if it needs a small portion or another side.</p>{/if}</div>
  {#each groups as [title, these] (title)}{#if these.length}
    <div class="lib-group"><h3>{title}</h3>{#key these[0].id}<div class="dish-row">{#each these as meal (meal.id)}<MealCard {meal} small said={title === MORE} on={isPicked({ kind: 'library', id: meal.id })} go={() => openBlock({ kind: 'library', id: meal.id }, 'From all meals')} />{/each}</div>{/key}</div>{/if}{/each}
</section>
