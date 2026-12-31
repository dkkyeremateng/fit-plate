<script lang="ts">
  import CheckIn from './CheckIn.svelte';
  import EachMuscle from './EachMuscle.svelte';
  import Food from './Food.svelte';
  import Hero from './Hero.svelte';
  import LastDays from './LastDays.svelte';
  import Sessions from './Sessions.svelte';
</script>

<div class="rec-view"><Hero />
  <div class="rec-mid"><CheckIn /><Sessions /></div>
  <div class="rec-side"><EachMuscle /><LastDays /><Food /></div>
</div>
