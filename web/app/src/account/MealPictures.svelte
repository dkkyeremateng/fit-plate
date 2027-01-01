<script lang="ts">
  import { drawer, drawOn, sentWords, setDrawing } from '../core/drawings.svelte';
  import { looker, lookOn, lookWords, setLooking } from '../core/estimates.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
</script>

{#if drawer()}<section class="slab"><SwitchRow name="Turn my meal pictures into drawings" about="They look like the other meals in the app. Your photo is kept, and each meal lets you choose which one shows." on={drawOn()} toggle={() => setDrawing(!drawOn())} />
  <p class="muted">{sentWords()}</p>
  <p class="muted">A meal you log again uses the drawing it has, and a meal that is already in the app uses ours. Those send nothing. You can have 10 new drawings a day. They take about a minute, also when the app is closed.</p></section>
<p class="sm muted">If you turn this off, the drawings you have stay, and no new pictures are sent for one. Deleting a picture deletes its drawing too.</p>{/if}
{#if looker()}<section class="slab"><SwitchRow name="Suggest names, figures and recipes from my pictures" about="You tap for it each time, and check what comes back before you save it." on={lookOn()} toggle={() => setLooking(!lookOn())} />
  <p class="muted">{lookWords()}</p>
  <p class="muted">You can ask 20 times a day, and for a name 40 times. An estimate is often too low, so check the amounts. No cook has checked the recipes.</p></section>{/if}
