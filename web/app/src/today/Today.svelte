<script lang="ts">
  import { adviceToday } from '../core/advice.svelte';
  import { today } from '../core/store.svelte';
  import PartnerLine from '../us/PartnerLine.svelte';
  import AnyTime from './AnyTime.svelte';
  import { seeDay, viewed } from './day.svelte';
  import Strip from './Strip.svelte';
  import Suits from './Suits.svelte';
  import Workout from './Workout.svelte';
  const now = $derived(viewed() === today()), advice = $derived(now && adviceToday());
</script>

<div class="zone forest"><Strip /></div>
<div class="day-view small-day">
  <div class="day-line">{#if advice}<Suits {advice} />{/if}{#key viewed()}<section class="panel-card" data-tone="sky"><Workout /></section>{/key}
    {#if !now}<button type="button" onclick={() => seeDay(today())} class="btn quiet">Back to today</button>{/if}</div>
  <div class="day-side">{#if now}<AnyTime />{/if}<PartnerLine /></div>
</div>
