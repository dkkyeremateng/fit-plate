<script lang="ts">
  // The first steps of a new account.
  import { signOut } from '../core/account.svelte';
  import { backChanged } from '../core/back';
  import { makePlan, plan } from '../core/plan.svelte';
  import { beginGear, finishSetup, setupAt, setupBack, setupGear, setupReady, TITLES } from '../core/setup.svelte';
  import { sub } from '../core/store.svelte';
  import { refresh } from '../core/sync.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { IconName } from '../parts/icons';
  import GearForm from '../sheets/GearForm.svelte';
  import NewWorkouts from '../sheets/NewWorkouts.svelte';
  import Questions from '../sheets/Questions.svelte';
  const ICONS: IconName[] = ['train', 'clock', 'flag'], at = $derived(setupAt()), ready = $derived(!!setupReady());
  $effect.pre(() => { if (ready) beginGear(); });
  $effect(() => { at; backChanged(); return backChanged; }); // Back goes one step back, not out
  const next = $derived(([['Continue', setupGear], ['Make my workouts', () => makePlan('usual')], ['Use these workouts', finishSetup]] as [string, () => void][])[at]);
</script>

{#if !ready}
  {#if sub.online && !sub.trouble}<p role="status">Getting things ready.</p>{:else}<div class="empty"><p>{sub.trouble ? 'Something went wrong on our side. Nothing is lost.' : 'You need a connection to set up your account.'}</p><button type="button" onclick={() => refresh(true)} class="btn">Try again</button></div>{/if}
{:else}
  <ol class="set-path" role="progressbar" aria-label="Setup" aria-valuemin="0" aria-valuemax={TITLES.length} aria-valuenow={at + 1}>{#each ICONS as icon, i (icon)}<li class={i < at ? 'done' : i === at ? 'now' : ''}><Icon name={i < at ? 'check' : icon} heavy={i < at ? 3.2 : undefined} /></li>{/each}</ol>
  <div id="setup-body" class="stack">
    {#if at === 0}<p>Three short steps to your first workouts. You can change every answer later.</p><GearForm />
    {:else if at === 1}<Questions />
    {:else}<p>Do them in turn, on the days that suit you. The weights start light and go up as you get stronger. Times don't include the warm-up.</p><NewWorkouts /><button type="button" onclick={() => makePlan('another')} disabled={plan.busy} class="btn quiet">Try other exercises</button>{/if}
  </div>
  <div class="setup-foot">{#if at}<button type="button" onclick={setupBack} aria-label="Back" class="ring-btn"><Icon name="left" /></button>{/if}<button type="button" onclick={next[1]} disabled={plan.busy} class="btn big lime">{next[0]}</button></div>
{/if}
{#if at === 0}<div class="setup-links"><button type="button" onclick={() => signOut(false)} class="link">Sign out</button></div>{/if}
