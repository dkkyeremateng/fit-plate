<script lang="ts">
  // One kitchen for two: one plan, one pot, and a portion each.
  import { change, changing, planWeek, ready } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { refresh } from '../core/sync.svelte';
  import { ask } from '../core/ui.svelte';
  import { plural } from '../core/words';
  const name = $derived(data.partner.name), kitchen = $derived(ready() ? data.meals!.kitchen : null);
  const askThem = () => change('PUT', '/v1/kitchen/ask', undefined, `${name} will see it on their Meals page`);
  const takeBack = () => change('DELETE', '/v1/kitchen/ask', undefined, 'Taken back');
  const join = () => ask({ title: `Share a kitchen with ${name}?`, body: `${name}'s planned meals become the plan for both of you, and the ones planned for you go. The market list with your ticks goes too, and you both use ${name}'s. Meals and foods that either of you added are there for both. What you both logged stays.`, yes: 'Share a kitchen', no: 'Not now', onYes: async () => { if (await change('POST', '/v1/kitchen/join', undefined, 'You share a kitchen now')) fit(); } });
  // The plan was made for one of you, so some of it may not suit the one who joined.
  function fit() {
    const weeks = data.meals!.weeks.filter(w => w.misfits), n = weeks.reduce((sum, w) => sum + w.misfits, 0);
    if (n) ask({ title: `${plural(n, 'meal')} ${n === 1 ? "doesn't" : "don't"} suit you`, body: `They were planned for ${name}. The app can swap in others that suit you both, this week and next.`, yes: n === 1 ? 'Change it' : 'Change them', no: 'Leave them', async onYes() { for (const w of weeks) if (!await planWeek(w.monday, 'fix', 'Meals changed')) return; } });
  }
  const leave = () => ask({ title: 'Go back to your own kitchens?', body: 'You each keep a copy of the planned meals, the market list, and the meals and foods either of you added, and change your own from then on.', yes: 'Own kitchens', no: 'Keep sharing', onYes: async () => { if (await change('POST', '/v1/kitchen/leave', undefined, 'You each have your own meals now')) refresh(true); } });
</script>

{#if kitchen}<section class="slab"><h3>Your kitchen</h3>
  {#if kitchen.shared}<p>You and {name} plan and cook from one set of meals, each with your own portion, and shop from one list.</p><button type="button" onclick={leave} disabled={changing.busy} class="btn quiet">Go back to own kitchens</button>
  {:else}
    <p class="muted">If you eat together, you can share one set of meals. Whatever either of you swaps changes for both, and you shop from one list.</p>
    <p class="sm muted">You would both see the planned meals, the market list, and the meals and foods you add, with their photos. Also how much of each side the other gets, and when a meal doesn't suit them. Never each other's calories, targets, health answers or what you logged.</p>
    {#if kitchen.ask === 'partner'}<p class="note info">{name} asked to share a kitchen.</p><div class="pair"><button type="button" onclick={takeBack} disabled={changing.busy} class="btn quiet">No, thanks</button><button type="button" onclick={join} disabled={changing.busy} class="btn">Share a kitchen</button></div>
    {:else if kitchen.ask === 'me'}<p class="note info">You asked {name}. They can say yes in their own app.</p><button type="button" onclick={takeBack} disabled={changing.busy} class="btn quiet">Take it back</button>
    {:else}<button type="button" onclick={askThem} disabled={changing.busy} class="btn">Ask to share a kitchen</button>{/if}{/if}
</section>{/if}
