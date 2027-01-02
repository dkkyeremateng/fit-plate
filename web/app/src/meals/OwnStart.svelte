<script lang="ts">
  // A new meal: four ways to start one.
  import { looker, lookOn, lookUnasked } from '../core/estimates.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import { goBlank, goPhoto, goPick, goReady } from './own.svelte';
</script>

<div class="go-rows">
  {#if looker() && (lookOn() || lookUnasked())}<GoRow name="From a picture" about="You get a name, the ingredients and the steps to check" icon="camera" colour="var(--tang)" go={goPhoto} />{/if}
  <GoRow name="Something ready to eat or drink" about="A bottle of malt or a meat pie. No ingredients or steps" icon="market" colour="var(--sky)" go={goReady} />
  <GoRow name="Change one of our meals" about="You get a copy to change. The meal itself stays as it is" icon="swap" colour="var(--lime)" go={goPick} />
  <GoRow name="Type it in" about="The name, the ingredients and the steps" icon="book" colour="var(--lime-soft)" go={goBlank} /></div>
