<script lang="ts">
  // What is on the picture of a meal, and how much. They change the amounts, and the figures of the log follow.
  import { correct, estimate, findNames, hasValues, LABEL, looker, lookOn, lookUnasked, saidOf, totals, type Look, type Totals } from '../core/estimates.svelte';
  import { lower } from '../core/words';
  import Icon from './Icon.svelte';
  import LookAsk from './LookAsk.svelte';
  import NameIdeas from './NameIdeas.svelte';
  import NumInput from './NumInput.svelte';
  // picture: the one they chose, or the one that was saved. add: takes a new one. filled: gets the figures. named: gets a name for it, when they typed none.
  let { look, name, has, picture, add, filled, named }: { look: Look; name: string; has: boolean; picture: () => Promise<Blob | null>; add: (event: Event & { currentTarget: HTMLInputElement }) => Promise<void>; filled: (figures: Totals) => void; named: (name: string) => void } = $props();
  let asking = $state(false), picker = $state<HTMLInputElement>(), box = $state<HTMLElement>();
  const sum = $derived(totals(look)), packed = $derived(!!look.foods?.every(f => f.label));
  // Without one food we know, there is nothing to fill in.
  const fill = () => filled(totals(look) || { kcal: null, protein: null, carbs: null, fat: null });
  function go() {
    look.wrong = '';
    if (lookUnasked()) { asking = true; return; }
    if (has) run(); else picker?.click();
  }
  async function run() {
    const mine = look, photo = await picture().catch(() => null); // another picture, or a meal they had before, gets a new one
    if (mine !== look) return;
    if (!photo) { look.wrong = "The picture couldn't be read. Add it again."; return; }
    // Without a name the amounts come out a lot worse, so that comes first. One that is clear goes straight on. They choose between more.
    if (!name.trim()) {
      const ok = await findNames(mine.naming, photo);
      if (mine !== look) return;
      if (!ok) { box?.closest('form')?.querySelector<HTMLElement>('[data-field="name"]')?.focus(); return; }
      if (!name.trim()) { if (mine.naming.names.length > 1) return; call(mine.naming.names[0]); }
    }
    if (await estimate(mine, name, photo) && mine === look) fill();
  }
  function call(x: string) { look.naming.given = x; named(x); }
  function choose(x: string) { call(x); run(); }
  async function chosen(event: Event & { currentTarget: HTMLInputElement }) { await add(event); if (has) run(); }
  async function again() { const mine = look; if (saidOf(mine) && await correct(mine, name) && mine === look) fill(); }
  const enter = (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); again(); } };
  function drop(i: number) { look.foods!.splice(i, 1); fill(); if (!look.foods!.length) look.foods = null; }
</script>

{#if looker() && (lookOn() || lookUnasked())}<div bind:this={box} class="stack est" style="gap:12px">
  <input bind:this={picker} type="file" accept="image/*" onchange={chosen} hidden aria-label="Picture to estimate from" />
  {#if asking && lookUnasked()}<LookAsk yes={() => { asking = false; go(); }} />
  {:else if look.busy === 'look'}<p role="status" class="note info">{#if look.naming.given && look.naming.given === name}It looks like <b>{name}</b>. Working out the figures takes about 10 seconds.{:else}Looking at your picture. This takes about 10 seconds.{/if}</p>
  {:else if !look.foods}<NameIdeas naming={look.naming} {name} pick={choose} words={look.naming.names.length > 1 ? 'Choose one, and the figures follow.' : 'Change the name if that is wrong.'} />
    {#if !look.naming.busy && (name.trim() || look.naming.names.length < 2)}<button type="button" onclick={go} class="btn soft"><Icon name="camera" />{has ? 'Estimate from the picture' : 'Estimate from a picture'}</button>{#if !name.trim() && !look.naming.wrong}<p class="sm muted">Without a name above, the app looks for one first.</p>{/if}{/if}
  {:else}
    {#if name.trim() && name.trim() !== look.made}<div class="stack" style="gap:8px"><p class="note">These figures were made for <b>{look.made}</b>.</p><button type="button" onclick={run} disabled={!!look.busy} class="btn soft"><Icon name="camera" />Estimate again with the new name</button></div>
    {:else if look.naming.given === look.made}<p class="sm muted">The name came from your picture. If it's wrong, change it above and estimate again.</p>{/if}
    <div><p class="b">What is in your picture</p><p class="sm muted">{packed ? 'Check how much you had. For a big pack it is one portion.' : 'Check each amount. They often come out too low, rice most of all.'}</p></div>
    <ul class="rule">{#each look.foods as f, i (f)}{const counts = $derived(hasValues(f)), unit = $derived(f.label?.unit === 'ml' ? 'ml' : 'grams')}
      <li class="own-row"><span class="own-what"><span class="b">{f.name}</span>{#if f.label}<br /><span class="sm muted">{LABEL[f.label.from]}</span>{:else if !counts || f.left_out.length}<br /><span class="sm muted">{counts ? `Not counted: ${f.left_out.join(', ')}` : "Not counted, we don't have its food values"}</span>{/if}</span>
        <span class="own-much in"><NumInput whole bind:value={f.now} oninput={() => queueMicrotask(fill)} disabled={!!look.busy} aria-label="How much {lower(f.name)}, in {unit}" class="input" /><span class="muted" aria-hidden="true">{unit === 'ml' ? 'ml' : 'g'}</span></span>
        <button type="button" onclick={() => drop(i)} disabled={!!look.busy} aria-label="Take out {lower(f.name)}" class="own-x"><Icon name="cross" /></button></li>{/each}</ul>
    <p role="status" class="note info">{#if !sum}We don't know the food values of what is in your picture, so nothing is filled in. Type below what you know.{:else}About <b>{sum.kcal} kcal</b>, with {sum.protein} g of protein, {sum.carbs} g of carbs and {sum.fat} g of fat. {packed ? 'It' : 'It is an estimate, and it'} is filled in below.{/if}</p>
    <div class="stack" style="gap:12px">{#if look.questions.length}<div><p class="b">{look.questions.length === 1 ? 'This answer would help' : 'These answers would help'}</p><p class="sm muted">Answer what you know, or skip it.</p></div>
      {#each look.questions as q, i (i)}<label class="field-l">{q}<input bind:value={look.answers[i]} maxlength="100" autocomplete="off" disabled={!!look.busy} onkeydown={enter} class="input" /></label>{/each}{/if}
      <label class="field-l">{look.questions.length ? 'Is anything else different?' : 'Is something different?'}<input bind:value={look.said} maxlength="300" autocomplete="off" placeholder={packed ? 'I shared it, for example' : 'One and a half eggs, for example'} disabled={!!look.busy} onkeydown={enter} class="input" /></label>
      <button type="button" onclick={again} disabled={!saidOf(look) || !!look.busy} class="btn quiet">{look.busy ? 'Working it out' : 'Work it out again'}</button></div>
  {/if}
  {#if look.wrong}<p role="alert" class="err">{look.wrong}</p>{/if}</div>{/if}
