<script lang="ts">
  // How often they cook and shop, and if they have a freezer. In a shared kitchen that is one answer for both.
  import { cooking, flipFewer, flipFreezer, lowerDay, rhythmName } from '../core/cooking.svelte';
  import { change, changing, SHOPS, shopsFor } from '../core/market.svelte';
  import { send, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Radio from '../parts/Radio.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import { openCooking } from '../sheets/Cooking.svelte';
  // A bigger shop needs a plan for all of its weeks, so the meals change along.
  async function every(id: string) { if (await change('PATCH', '', { shop_for: id }, 'Saved. Your meals and market list follow')) send('GET', '/v1/meals').catch(() => { data.stale = true; }); }
  const next = $derived(cooking().next), has = $derived(!!data.market?.has_freezer);
</script>

{#if shared()}<p class="muted">What you choose here is for you and {data.partner?.name} both.</p>{/if}
<GoRow name="How often you cook" about="{rhythmName()}{next ? `. Next: ${lowerDay(next)}` : ''}" icon="pot" colour="var(--tang)" go={openCooking} />
{#if data.market}
  <div><p class="b">How often do you shop?</p>
    <div role="radiogroup" aria-label="How often do you shop" class="rule">{#each SHOPS as [id, name, about] (id)}<Radio {name} {about} on={shopsFor() === id} pick={() => { if (!changing.busy && shopsFor() !== id) every(id); }} />{/each}</div></div>
  <SwitchRow name="We have a freezer" about="Buy fish and meat for longer, and freeze some" on={has} toggle={flipFreezer} disabled={changing.busy} />
  <SwitchRow name="Fewer different foods" about="Your meals share more of the same foods, so the market list is shorter. Some meals come back more often" on={!!data.market.fewer_foods} toggle={() => flipFewer(shared() ? `, for you and ${data.partner?.name} both` : '')} disabled={changing.busy} />
{/if}
