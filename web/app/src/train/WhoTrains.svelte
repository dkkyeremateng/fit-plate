<script lang="ts">
  // Who trains, and how you share the dumbbells.
  import { data } from '../core/store.svelte';
  import { canTrainTogether, exercises, isShared, oneWithout, sharing, together, workout } from '../core/session.svelte';
  import { setTimer, setTurnSec, setUp } from '../core/workout.svelte';
  import Choice from '../parts/Choice.svelte';
  const them = $derived(data.partner?.name), both = $derived(data.choices.together && canTrainTogether());
  const mine = $derived(!!data.training.shared?.people[0].bodyweight_only); // you are the one without equipment
  // Nobody can ask your partner on this phone, so after a break they start lighter by themselves.
  const lighter = $derived((data.training[workout().mode]?.people || []).filter((p: any) => p.starts_lighter));
</script>

{#if data.partner}
  <section class="slab"><h3>Who is training?</h3>
    {#if canTrainTogether()}<Choice label="Who is training" options={[[false, 'Solo'], [true, 'Together']]} value={both} pick={v => setUp({ together: v })} />
    {:else}<p class="muted">Just you. To log for {them} on this phone, they need to allow it on their account.</p>{/if}
    {#if both && !together()}<p class="note">Go online once to get {them}'s weights.</p>{/if}
    {#if together()}
      {#each lighter as p (p.user_id)}<p class="note info">{p.name} has had a break, so they start a bit lighter. You can still change the weight.</p>{/each}
      {#if oneWithout()}<p class="note info">{mine ? `You train with body weight only and ${them} uses equipment` : `${them} trains with body weight only and you use equipment`}, so you each get your own version of an exercise. {mine ? 'To change that, open Your plan' : `${them} can change that under Your plan, on their own phone`}.</p>
      {:else}<Choice label="Dumbbells" options={[['shared', 'Share one pair'], ['separate', 'A pair each']]} value={data.choices.sharing} pick={v => setUp({ sharing: v })} />{/if}
      {#if isShared() && data.gear.plates}<p class="sm muted">Lifts with one dumbbell: take one each. Lifts with two: one of you finishes, then you change the plates once.</p>{/if}
      {#if !data.me!.follow_along}
        {#if !isShared()}<Choice label="Timer" options={[['rest', 'Rest timer'], ['interval', '40 s on, 20 s off']]} value={data.choices.timer} pick={setTimer} />
        {:else if exercises().some(ex => sharing(ex) === 'turns')}<Choice label="Work time" options={[[40, '40 s turns'], [45, '45 s turns']]} value={data.choices.turnSec} pick={setTurnSec} />{/if}
      {/if}
    {/if}
  </section>
{/if}
