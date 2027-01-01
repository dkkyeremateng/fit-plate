<script lang="ts">
  // The question before the first picture is sent anywhere.
  import { sentWords, setDrawing } from '../core/drawings.svelte';
  let { yes = () => {} }: { yes?: () => void } = $props();
</script>

<div class="note info stack" style="gap:10px" role="group" aria-label="Meal drawings"><p class="b">Turn your meal pictures into drawings?</p>
  <p>They then look like the other meals in the app. You keep your photo, and can go back to it.</p>
  <p class="sm">{sentWords()}</p>
  <div class="pair"><button type="button" onclick={() => { setDrawing(true); yes(); }} class="btn">Yes, draw them</button><button type="button" onclick={() => setDrawing(false)} class="btn quiet">No, keep photos</button></div></div>
