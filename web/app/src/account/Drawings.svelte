<script lang="ts">
  import { drawer, drawOn, sentWords, setDrawing } from '../core/drawings.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
</script>

{#if drawer()}<section class="slab"><SwitchRow name="Turn my meal pictures into drawings" about="They look like the other meals in the app. Your photo is kept, and each meal lets you choose which one shows." on={drawOn()} toggle={() => setDrawing(!drawOn())} />
  <p class="muted">{sentWords()}</p>
  <p class="muted">A meal you log again uses the drawing it has, and a meal that is already in the app uses ours. Those send nothing. You can have 10 new drawings a day. They take about a minute, also when the app is closed.</p></section>
<p class="sm muted">When you turn this off, the drawings you have stay, and no more pictures are sent. Deleting a picture deletes its drawing too.</p>{/if}
