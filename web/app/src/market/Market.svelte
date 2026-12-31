<script lang="ts">
  // The market list: a walk past the stalls. What is ticked goes to the basket at the end.
  import { tick, untrack } from 'svelte';
  import { foodOf, library } from '../core/food.svelte';
  import { addThing, BIG, groupsOf, inCupboard, isBig, longDay, look, shopFor, shopping, shortDay, STALLS, stays, storeWords, untickAll, untickWeekly, type Shown } from '../core/market.svelte';
  import { data, save, sub, today } from '../core/store.svelte';
  import { ask } from '../core/ui.svelte';
  import { wide } from '../core/wide.svelte';
  import { listWords, plural, reducedMotion } from '../core/words';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import Rings from '../parts/Rings.svelte';
  import Item from './Item.svelte';
  import { openBasics, openKeep, openStock, plainName } from './keeping.svelte';
  import Which from './Which.svelte';
  const list = $derived(library() ? shopping() : undefined), big = $derived(isBig(shopFor()) ? BIG[shopFor() as keyof typeof BIG] : null), rows = $derived(list?.rows || []), weekly = $derived(rows.filter(r => r.row.weekly));
  const shown = (some: Shown[]) => some.filter(r => !r.done || stays(r)), got = $derived(rows.filter(r => r.done)), basket = $derived(got.filter(r => !stays(r)));
  const stalls = $derived(STALLS.map(([category, title, colour, short]) => { const all = rows.filter(r => r.category === category); return { category, title, colour, short, all, left: shown(all) }; }).filter(s => s.all.length));
  const about = $derived.by(() => {
    if (!list) return '';
    if (!big) return list.id === 'next' ? `For next week, ${longDay(list.from)} to ${longDay(list.to)}.` : list.from === list.to ? 'For today. Next week has its own list.' : `For today to Sunday ${longDay(list.to)}.`;
    return `For your meals ${list.started ? 'until' : 'from today to'} ${longDay(list.to)}. Buy what keeps once${weekly.length ? `, and the ${plural(weekly.length, 'weekly thing')} ${big.times}` : ''}.${list.started ? '' : list.ranOut ? ` Your last ${big.name} shop ran out on ${shortDay(list.ranOut)}, so buy those again.` : ` The ${big.weeks} start when you tick the first thing that keeps.`}`;
  });

  // What they said they have, in a few words.
  const have = $derived((data.market?.home || []).map(h => plainName(foodOf(h.food_id))).filter(Boolean));
  const haveWords = $derived(have.length ? have.length > 3 ? `${have.slice(0, 2).join(', ')} and ${have.length - 2} more` : listWords(have) : 'Say what you have first, and buy only the rest');

  // Folding, for each list on its own.
  const foldKey = (key: string) => key === 'basket' ? key : `${shopFor()}-${key}`, shut = (key: string) => data.choices.folded[foldKey(key)] ?? key === 'basket';
  function fold(key: string, to = !shut(key)) { data.choices.folded[foldKey(key)] = to; save(); }
  function go(key: string) {
    const to = stalls.find(s => s.colour === key)?.left.length ? key : 'basket'; // a finished stall is all in the basket
    if (shut(to)) fold(to, false);
    tick().then(() => document.getElementById(`stall-${to}`)?.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' }));
  }

  // When rows above go to the basket, or the list changes on another phone, what you are looking at stays where it is.
  const drawn = $derived([...stalls.flatMap(s => shut(s.colour) ? s.colour : s.left.map(r => r.key)), ...(shut('basket') ? [] : basket.map(r => r.key))].join()), which = $derived(shopFor());
  let spots: [Element, number][] = [], before = '';
  $effect.pre(() => {
    drawn;
    spots = before === which ? [...document.querySelectorAll('#main-content :is(.shop-item, .stall-h)')].map((el): [Element, number] => [el, el.getBoundingClientRect().top]).filter(([, top]) => top >= 0 && top < innerHeight) : [];
    before = which;
  });
  $effect(() => {
    drawn;
    const spot = spots.find(([el]) => el.isConnected), moved = spot ? spot[0].getBoundingClientRect().top - spot[1] : 0;
    if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: 'instant' });
  });

  // In a shared kitchen the other phone's ticks show here within seconds.
  const old = $derived(!!data.market && data.market.today !== today());
  $effect(() => { old; untrack(look); });
  $effect(() => {
    const often = setInterval(() => { if (data.market?.shared && !document.hidden) look(); }, 7000), back = () => { if (!document.hidden) look(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(often); document.removeEventListener('visibilitychange', back); };
  });

  let typed = $state(''), stall = $state<string | null>(null);
  const category = $derived(stall ?? (big ? 'Dry Goods & Oils' : 'Greens & Veg'));
  function add(event: SubmitEvent) { event.preventDefault(); if (addThing(typed, category)) typed = ''; }
  const empty = () => ask({ title: 'Untick everything?', body: `Everything in your basket goes back on this list${got.some(r => !r.food) ? ', and what you added and ticked yourself comes off it' : ''}.${data.market?.shared && data.partner ? ` ${data.partner.name} sees that too.` : ''}`, yes: 'Untick everything', no: 'Keep the ticks', onYes: untickAll });
</script>

{#snippet head(key: string, title: string, count: string)}<h2 class="stall-h"><button type="button" onclick={() => fold(key)} aria-expanded={!shut(key)}><span class="grow">{title}</span><span class="sm b">{count}</span><Icon name="down" look="end" /></button></h2>{/snippet}

{#if !data.market || !library()}<div class="page-in"><div class="empty"><p>{sub.online ? 'Getting your market list.' : 'Go online once to get your market list. After that, it is here without a connection.'}</p></div></div>
{:else}
  <div class="zone lime"><div class="shop-top">{#if !big && !wide.current}<Which />{/if}{#if list}<p class="shop-about">{data.market.shared && data.partner ? `Shared with ${data.partner.name}. ` : ''}{about}</p>{/if}</div>
    {#if stalls.length}<ol class="stall-way" aria-label="Your way round the market">{#each stalls as s (s.colour)}{const n = $derived(s.all.filter(r => r.done).length)}
      <li class={[s.colour, { done: n === s.all.length }]}><button type="button" onclick={() => go(s.colour)} aria-label="{s.short}, {n} of {s.all.length} bought"><span class="w-stop"><Rings parts={[[n / s.all.length, 'var(--on-g)']]} size={56} wide={5} track="var(--d18)" /><b class="fig tab">{#if n === s.all.length}<Icon name="check" heavy={3.2} />{:else}{s.all.length - n}{/if}</b></span><span class="sm b">{s.short}</span></button></li>{/each}</ol>
      <p class="sm b shop-count" role="status">{got.length} of {rows.length} in your basket</p>{/if}</div>
  <div class="page-in">
    {#if list}
      {#if data.market.home}<div class="shop-home"><GoRow name="What you have at home" about={haveWords} icon="pot" colour="var(--lime)" go={openStock} /></div>{/if}
      {#if !rows.length}<div class="empty"><p>{list.atHome.length && !list.covered.length ? 'Nothing to buy. You have enough at home.' : list.covered.length ? 'Nothing to buy. Your bigger shop covers it all.' : 'Nothing to buy. There are no meals planned for these days.'}</p></div>{/if}
      <div class="stalls">{#each stalls.filter(s => s.left.length) as s (s.colour)}{const left = $derived(s.left.filter(r => !r.done).length)}
        <section class={['stall', s.colour, { shut: shut(s.colour) }]} id="stall-{s.colour}">{@render head(s.colour, s.title, left ? `${left} to buy` : 'All done')}
          {#if !shut(s.colour)}<div class="stall-in">
            {#if s.category === 'Basics'}<p class="keep-note">For your planned meals, and anything you buy regularly.</p>
            {:else if storeWords(s.all)}<p class="keep-note">{storeWords(s.all)}</p>{/if}
            {#each groupsOf(which, s.all, s.left) as [title, some] (title)}{#if title}<h3 class="type-h">{title}{#if some.some(inCupboard)}<span class="sm muted">{some.every(inCupboard) ? 'Keep these in the cupboard' : 'Keep these in the cupboard, unless it says something else'}</span>{/if}</h3>{/if}{#each some as item (item.key)}<Item {item} list={which} />{/each}{/each}</div>{/if}</section>{/each}</div>
      {#if basket.length}<section class={['basket', { shut: shut('basket') }]} id="stall-basket">{@render head('basket', 'In your basket', String(basket.length))}
        {#if !shut('basket')}<div class="stall-in">{#each basket as item (item.key)}<Item {item} list={which} />{/each}</div>
          {#if big && weekly.some(r => r.bought)}<button type="button" onclick={untickWeekly} class="btn quiet">Untick the weekly things</button>{/if}<button type="button" onclick={empty} class="btn quiet">Untick everything</button>{/if}</section>{/if}
    {:else}<div class="empty"><p>{sub.online ? 'Getting this list.' : "This list isn't on your phone yet. Go online once to get it."}</p></div>{/if}
    <div class="shop-end">
      {#if list?.covered.length}<section class="shop-more"><h3>Already in from your {listWords(list.by.map(b => BIG[b].name))} shop</h3><p class="muted">{listWords(list.covered.map(id => foodOf(id)?.name || '').filter(Boolean))}</p>
        {#if list.short}<p class="note">Your meals or portions changed, so you need more of some of these. They are on the {BIG[list.short].name} list. Change how often you shop in your food settings to see it.</p>{/if}</section>{/if}
      {#if list?.atHome.length}<section class="shop-more"><h3>Enough at home</h3><p class="muted">{listWords(list.atHome.map(id => plainName(foodOf(id))).filter(Boolean))}</p></section>{/if}
      {#if list}<form onsubmit={add} class="shop-add"><h3>Add something else</h3>
        <div class="input-row"><input type="text" bind:value={typed} aria-label="Item to add" placeholder="Pawpaw, for example" maxlength="60" required class="input" /><button type="submit" class="btn">Add</button></div>
        <select value={category} onchange={event => { stall = event.currentTarget.value; }} aria-label="Stall" class="input">{#each STALLS as [key, title] (key)}<option value={key}>{title}</option>{/each}</select></form>{/if}
      <button type="button" onclick={openBasics} class="btn quiet">Kitchen basics</button><button type="button" onclick={() => openKeep()} class="btn quiet">How long your food lasts</button></div>
  </div>
{/if}
