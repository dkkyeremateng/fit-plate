<script lang="ts">
  import { data, justDone } from '../core/store.svelte';
  import { openPartner } from '../core/partner.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Latest from './Latest.svelte';
  import PartnerLine from './PartnerLine.svelte';
  import Streak from './Streak.svelte';
  const mine = $derived(justDone()[0] || data.history.list[0]), theirs = $derived(data.theirs?.workouts?.list[0]);
  const both = $derived(mine?.with_partner && theirs?.id === mine.id ? theirs : null);
</script>

<div class="us-top"><Streak /><PartnerLine trained={false} /></div>
<div class="us-cols both"><Latest mine last={mine} {both} />{#if !both}<Latest mine={false} last={theirs} />{/if}
  <section class="slab"><div class="go-rows"><GoRow name="Partner and sharing" about={data.sharing ? '' : `You haven't chosen what ${data.partner.name} can see`} icon="heart" colour="var(--berry-soft)" go={openPartner} /></div></section></div>
