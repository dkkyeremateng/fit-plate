<script lang="ts">
  import { onDestroy } from 'svelte';
  import { data, sub } from '../core/store.svelte';
  import { sawNews } from '../core/partner.svelte';
  import LinkCard from './LinkCard.svelte';
  import PartnerLine from './PartnerLine.svelte';
  import Person from './Person.svelte';
  import Together from './Together.svelte';
  import { whose } from './whose.svelte';
  onDestroy(() => { if (whose() !== 'me') sawNews(); }); // what is new keeps its mark while you look at it
</script>

{#if !sub.online}<p class="note info">Weights and walks are saved on this phone and sent later. You can change past workouts when you're online again.</p>{/if}
{#if whose() === 'us'}<Together />
{:else}
  {#if !data.partner}<div class="us-top"><LinkCard /></div>{:else if whose() === 'me'}<PartnerLine />{/if}
  {#key whose()}<Person mine={whose() === 'me'} />{/key}
{/if}
