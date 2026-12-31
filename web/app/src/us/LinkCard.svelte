<script lang="ts">
  // Instead of a partner, for someone who has none yet.
  import { data } from '../core/store.svelte';
  import { codeNow, openPartner } from '../core/partner.svelte';
  import { myDays } from '../core/progress.svelte';
  import Icon from '../parts/Icon.svelte';
  import Half from './Half.svelte';
  const code = $derived(codeNow());
</script>

<section class="duo solo">
  <div class="halves"><Half mine week={myDays()} />
    <button type="button" onclick={openPartner} class="half theirs empty-half"><span class="half-ring"><Icon name="plus" /></span><b class="half-n">{data.invite ? 'Waiting' : 'Link a partner'}</b><span class="half-w">{code ? `Your code is ${code}` : data.invite ? 'Your invite is open' : 'Near or far'}</span></button></div>
  <div class="duo-words"><h2>{data.invite ? 'Waiting for your partner' : 'Better with somebody beside you'}</h2>
    <p>{data.invite ? 'They enter the code in their own app. It works once.' : 'Link with a partner to keep a streak together and cheer each other on. You each choose what the other can see.'}</p>
    {#if data.invite}<button type="button" onclick={openPartner} class="btn quiet">See your invite</button>{/if}</div>
</section>
