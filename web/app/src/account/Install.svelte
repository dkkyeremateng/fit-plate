<script lang="ts">
  import { iphone } from '../core/reminders.svelte';
  const steps = iphone ? ['Open this page in Safari and tap Share.', 'Tap Add to Home Screen.', 'Open FitPlate from there. It may ask you to sign in once more.'] : ['Open this page in Chrome and tap the menu at the top.', 'Tap Install app, or Add to Home screen.', 'Open FitPlate from there.'];
</script>

<section class="slab"><p>It then opens like any other app, full screen, and works without a connection.</p><ol class="how">{#each steps as step (step)}<li>{step}</li>{/each}</ol>
  <p class="sm muted">Reminders on workout days are under Your account{iphone ? '. On iPhone they only work from the Home Screen' : ''}.</p></section>
