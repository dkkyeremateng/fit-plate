<script lang="ts">
  // What you own. It is a sheet of its own, and the first step of a new account.
  import { tick } from 'svelte';
  import { data } from '../core/store.svelte';
  import { dropPlate, gear, toggleItem, type Kind } from '../core/gear.svelte';
  import Choice from '../parts/Choice.svelte';
  import Gear from '../parts/Gear.svelte';
  import Icon from '../parts/Icon.svelte';
  const KINDS: [Kind, string][] = [['plates', 'Bars with plates'], ['fixed', 'Set weights'], ['any', 'Not sure']];
  const typed = () => { gear.error = ''; };
  let boxes = $state<HTMLInputElement[]>([]);
  async function add() { gear.plates.push({ kg: '', n: '' }); await tick(); boxes[gear.plates.length - 1]?.focus(); }
  async function drop(i: number) { dropPlate(i); await tick(); boxes[0]?.focus(); }
</script>

<section class="slab" oninput={typed}>
  <p class="sm muted">Workouts, weights and swaps only use what you have. Tick nothing to train with body weight.</p>
  <div class="rule">{#each data.catalogue.equipment as e (e.id)}{const on = $derived(gear.items.includes(e.id))}<button type="button" role="checkbox" aria-checked={on} onclick={() => toggleItem(e.id)} class="opt"><Gear id={e.id} /><span class="grow b">{e.name}</span><span class="tick">{#if on}<Icon name="check" heavy={3.2} />{/if}</span></button>{/each}</div>
  {#if gear.items.includes('dumbbells')}
    <div class="stack" style="gap:10px"><p class="b">Your dumbbells</p><Choice label="Your dumbbells" options={KINDS} value={gear.kind} pick={v => { gear.kind = v; gear.error = ''; }} />
      {#if gear.kind === 'any'}<p class="sm muted">Weights go up in steps of 0.5 kg.</p>
      {:else if gear.kind === 'fixed'}<label class="field-l">Weights of one dumbbell, in kg<input bind:value={gear.fixed} inputmode="decimal" placeholder="5, 7.5, 10" autocomplete="off" class="input" /></label>
      {:else}
        <div class="pair"><label class="field-l">One bar with collars, kg<input bind:value={gear.bar} type="number" inputmode="decimal" step="any" min="0" class="input" /></label><label class="field-l">Most plates on one end<input bind:value={gear.ends} type="number" inputmode="numeric" min="1" max="8" class="input" /></label></div>
        <p class="sm muted">Count the plates for both dumbbells together.</p>
        <div class="stack" style="gap:8px"><div class="past-set plate sm muted" aria-hidden="true"><span>Plate, kg</span><span>How many</span></div>
          {#each gear.plates as p, i (p)}<div class="past-set plate"><input bind:this={boxes[i]} bind:value={p.kg} type="number" inputmode="decimal" step="any" min="0" aria-label="Plate size {i + 1}, kg" class="input" /><input bind:value={p.n} type="number" inputmode="numeric" min="1" aria-label="How many plates of size {i + 1}" class="input" /><button type="button" onclick={() => drop(i)} aria-label="Remove plate size {i + 1}">×</button></div>{/each}</div>
        <button type="button" onclick={add} class="btn quiet">Add a plate size</button>
      {/if}</div>
  {/if}
  {#if gear.items.includes('kettlebell')}<label class="field-l">Kettlebell weights, in kg<input bind:value={gear.bells} inputmode="decimal" placeholder="8, 12, 16" autocomplete="off" class="input" /></label>{/if}
  <p id="gear-error" role="alert" class="err">{gear.error}</p>
</section>
