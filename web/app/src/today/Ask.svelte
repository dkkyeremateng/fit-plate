<script lang="ts">
  // After stretching: when to train, if the muscles of the workout still rest. The app only suggests, and asks once.
  import { adviceToday, restToday } from '../core/advice.svelte';
  import { clock } from '../core/meals.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openWhen, trainAt } from '../sheets/When.svelte';
  import { canKeep, suggestedAt, workoutAt } from './day.svelte';
  const at = $derived(suggestedAt()), keeps = $derived(canKeep());
</script>

<section class="now-block lilac">
  <div class="now-words"><span class="at"><Icon name="recovery" />For today</span><b class="now-t">When do you want to train?</b><span>{adviceToday()?.brief}</span></div>
  <div class="now-do">{#if at !== null}<button type="button" onclick={() => trainAt(at)} class="btn big">Move it to {clock(at)}</button>{/if}
    <div class={['now-do', { 'duo-do': keeps }]}>{#if keeps}<button type="button" onclick={() => trainAt(workoutAt())} class="btn glass">Keep {clock(workoutAt())}</button>{/if}<button type="button" onclick={() => openWhen()} class="btn glass">{at === null && !keeps ? 'Pick a time' : 'Pick another time'}</button></div>
    <button type="button" onclick={restToday} class="link">Make it a rest day</button></div>
</section>
