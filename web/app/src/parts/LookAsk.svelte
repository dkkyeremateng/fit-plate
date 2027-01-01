<script lang="ts">
  // The question before the first picture is looked at.
  import { lookWords, setLooking } from '../core/estimates.svelte';
  import { numbers } from '../core/meals.svelte';
  let { yes, no }: { yes: () => void; no?: () => void } = $props();
</script>

<div class="note info stack" style="gap:10px" role="group" aria-label="Figures and recipes from a picture"><p class="b">Have your pictures looked at?</p>
  <p>It suggests a name, says what is on the plate{numbers() ? ' so the app can estimate the calories' : ''}, and can write a recipe. You check everything before you save it.</p>
  <p class="sm">{lookWords()}</p>
  <div class="pair"><button type="button" onclick={() => { setLooking(true); yes(); }} class="btn">Yes, go ahead</button><button type="button" onclick={() => { setLooking(false); no?.(); }} class="btn quiet">No thanks</button></div></div>
