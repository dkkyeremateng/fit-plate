<script lang="ts">
  // The two of you this week, and the weeks in a row you both met your goals.
  import { data, today, weekOf } from '../core/store.svelte';
  import { inWeek, myDays, theirDays } from '../core/progress.svelte';
  import { listWords, plural } from '../core/words';
  import Half from './Half.svelte';
  const mine = $derived(myDays()), theirs = $derived(theirDays()), streak = $derived(data.theirs?.progress?.streak); // only when both of you share workouts
  // What is left for you counts what this phone saved a moment ago. The API says it for your partner.
  const left = (goal: number, days: string[]) => Math.max(0, goal - inWeek(days));
  const words = (x: { workouts: number; walks: number }) => listWords([x.workouts && plural(x.workouts, 'workout'), x.walks && plural(x.walks, 'walk')].filter(Boolean) as string[]);
  const you = $derived(mine ? words({ workouts: left(mine.goals.workouts, mine.workoutDays), walks: left(mine.goals.walks, mine.walks) }) : ''), them = $derived(streak ? words(streak.partner_to_go) : '');
  const waits = $derived(streak && streak.starts_on > weekOf(today())[0]); // linked in the middle of a week
  const togo = $derived([you && `You have ${you}`, them && `${data.partner.name} has ${them}`].filter(Boolean).join(', and '));
</script>

<section class={['duo', { fresh: !streak?.weeks }]} aria-label="This week, both of you">
  <div class="halves"><Half mine week={mine} /><Half mine={false} week={theirs} />{#if streak?.weeks}<p class="streak-disc"><b class="fig">{streak.weeks}</b><span>{streak.weeks === 1 ? 'week' : 'weeks'}<br />in a row</span></p>{/if}</div>
  {#if streak}<div class="duo-words"><h2>{streak.weeks ? `${plural(streak.weeks, 'week')} in a row together` : waits ? 'Your streak starts on Monday' : 'Start a streak together'}</h2>
    <p>{togo ? `${togo} to go this week.` : 'You have both met your goals this week.'}{streak.best > streak.weeks ? ` Your best is ${plural(streak.best, 'week')}.` : streak.weeks ? '' : ' It counts the weeks when you both meet your goals.'}</p></div>{/if}
</section>
