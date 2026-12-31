<script lang="ts">
  // One thing to buy: a big button to tick it, and a small one for how long it lasts.
  import { amountWords, bulkWords, dropThing, hintOf, tick, type ListID, type Shown } from '../core/market.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openKeep } from './keeping.svelte';
  let { item, list }: { item: Shown; list: ListID } = $props();
  const amount = $derived(amountWords(item)), bulk = $derived(bulkWords(item, list)), hint = $derived(hintOf(item));
</script>

<div class="shop-item"><button type="button" onclick={() => tick(item)} aria-pressed={item.done} class="shop-row"><span class="tick">{#if item.done}<Icon name="check" heavy={3.2} />{/if}</span>
  <span class="item"><span class="b name">{item.name}</span>{#if amount}{' '}<span class="qty">{amount}{#if bulk}<br />{bulk}{/if}</span>{/if}{#if hint}{' '}<span class="hint">{hint}</span>{/if}</span>
  {#if item.food}<FoodPic id={item.id} />{/if}</button>
  {#if item.food}<button type="button" onclick={() => openKeep(item.id)} aria-label="How long this lasts: {item.name}" class="keep-btn"><Icon name="more" heavy={3.6} /></button>
  {:else}<button type="button" onclick={() => dropThing(item)} aria-label="Take {item.name} off the list" class="keep-btn"><Icon name="cross" /></button>{/if}</div>
