<script lang="ts">
  import { library } from '../core/food.svelte';
  import { changing, clock, clockWords, myTimes, settings } from '../core/meals.svelte';
  import Radio from '../parts/Radio.svelte';
  import Stepper from '../parts/Stepper.svelte';
  import Blocked from './Blocked.svelte';
  import { fastBlocked, fastChanged, fastOf, food, moveFast, pickFast, useFast } from './food.svelte';
  const f = $derived(food.now!), rule = $derived(fastOf(f.fast)), wrong = $derived(fastBlocked()), changed = $derived(fastChanged()), alone = $derived(f.step < 0);
</script>

{#if !alone}<h3>Fasting</h3>{/if}
<p class="muted">Eat only between certain hours each day. This is optional and works with most eating plans.</p>
<div role="radiogroup" aria-label="Fasting" class="rule"><Radio name="No fasting" on={!f.fast} pick={() => pickFast(0)} />{#each library()!.fasts as x (x.hours)}<Radio name="Fast {x.hours} hours" about={x.about} on={f.fast === x.hours} pick={() => pickFast(x.hours)} />{/each}</div>
{#if wrong}<Blocked by={wrong} />
{:else if rule}
  <div class="active-set"><Stepper label="Start eating at" value={clock(f.from)} step={dir => moveFast(dir * 30)} less="Start earlier" more="Start later" /></div>
  <p>Eat between <b>{clockWords(f.from)}</b> and <b>{clockWords(f.from + rule.eating_hours * 60)}</b>, and fast for the other {f.fast} hours.</p>
  <p class="muted">Your daily calories stay the same.{myTimes().length > rule.meals_that_fit ? ` ${rule.meals_that_fit} meals or snacks usually fit these hours, and you have ${myTimes().length}.` : ''} Fasting works about as well as eating less in other ways, so use it only if it suits you.</p>
  {#if rule.strict}<p class="note"><b>This is a strict fast.</b> Get used to 16 hours first. It's easy to eat too little in 4 hours, so plan two full meals.</p>{/if}
  {#if settings().weight_goal === 'gain' && f.fast > 12}<p>You want to gain weight. Short eating hours can make it harder to eat enough.</p>{/if}
  <p class="note">Have your blood pressure and blood sugar checked before you start. Drink water during your fast. Stop and eat if you feel faint, dizzy, shaky, weak or confused, and train during your eating hours if lifting makes you lightheaded.</p>
{/if}
{#if alone && changed && !wrong}<button type="button" onclick={() => useFast()} disabled={changing.busy} class="btn">{f.fast ? 'Use these hours' : 'Stop fasting'}</button>{:else if alone && f.fast && !wrong}<p class="note good">These are your eating hours now.</p>{/if}
