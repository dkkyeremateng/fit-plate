<script lang="ts">
  // Settings: you, your training and food, other people, this phone and your account.
  import { openName, openPrivacy, setZone, signOut, zone } from '../core/account.svelte';
  import { drawer, drawOn } from '../core/drawings.svelte';
  import { looker, lookOn } from '../core/estimates.svelte';
  import { openGear } from '../core/gear.svelte';
  import { openInvites } from '../core/invites.svelte';
  import { toCheck } from '../core/review.svelte';
  import { openPartner, unchosen } from '../core/partner.svelte';
  import { openPlan } from '../core/plan.svelte';
  import { installed, myReminders, openReminders, trouble } from '../core/reminders.svelte';
  import { underWay } from '../core/session.svelte';
  import { data, sub } from '../core/store.svelte';
  import { unsentWords } from '../core/sync.svelte';
  import { setLook, theme } from '../core/theme.svelte';
  import { openSheet } from '../core/ui.svelte';
  import { getUpdate, lookForUpdate, update, version } from '../core/update.svelte';
  import { upper } from '../core/words';
  import { clockWords, ready } from '../core/meals.svelte';
  import { openFood } from '../meals/food.svelte';
  import { openReview } from '../meals/review.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Choice from '../parts/Choice.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import { openRoutine } from '../train/Options.svelte';
  const me = $derived(data.me!), unsent = $derived(unsentWords());
  const at = (time: string) => { const [h, m] = time.split(':').map(Number); return clockWords(h * 60 + m); };
  const reminded = $derived.by(() => {
    const mine = trouble() ? null : myReminders(), on = [mine?.this_device && `workouts ${at(mine.time)}`, mine?.kitchen_here && `kitchen ${at(mine.kitchen_time)}`].filter(Boolean).join(', ');
    return on ? on[0].toUpperCase() + on.slice(1) : 'For workout days and the kitchen';
  });
</script>

<section class="slab"><div class="acc-me"><Avatar name={me.name} size="" /><p class="grow"><span class="b">{me.name}</span><br /><span class="sm muted">{me.email}</span></p><button type="button" onclick={openName} aria-label="Edit your name" class="link">Edit</button></div>
  {#if unsent}<p class="note">{unsent} on this phone still to sync.</p>{:else if !sub.online}<p class="note info">No connection. Nothing is waiting to be sent.</p>{/if}
  {#if !window.isSecureContext}<p class="note">This address isn't secure (https), so FitPlate can't open without a connection or keep your screen on. Your sets are still saved on this phone while the page is open.</p>{/if}</section>
{#if zone && zone !== me.timezone}<section class="slab"><h3>Your days</h3><p class="muted">Your days follow {me.timezone}. This phone is on {zone}.</p><button type="button" onclick={setZone} class="btn quiet">Use this phone's time zone</button></section>{/if}
<section class="slab"><h3>Training and food</h3>
  <div class="go-rows">{#if ready()}<GoRow name="Your food" about="Calories, meal times, cooking and shopping, foods to avoid and fasting" icon="meals" colour="var(--tang)" go={() => openFood()} />{/if}
    {#if drawer() || looker()}<GoRow name="Meal pictures" about={upper([drawOn() && 'drawings', lookOn() && 'figures and recipes'].filter(Boolean).join(', ')) || 'Drawings, figures and recipes are off'} icon="camera" colour="var(--berry-soft)" go={() => openSheet('drawings', { title: 'Meal pictures', pop: true })} />{/if}
    <GoRow name="Your plan" about="Goal, days, time, lifting experience and exercises" icon="flag" go={() => openPlan()} />
    <GoRow name="Your equipment" about="What your workouts can use" icon="train" colour="var(--lime)" go={openGear} />
    {#if data.training && !underWay()}<GoRow name="Workout options" about={me.follow_along ? 'Hands-free, warm-up, cool-down and countdowns' : 'By hand, warm-up, cool-down and rest times'} icon="clock" go={openRoutine} />{/if}
    <GoRow name="Reminders" about={reminded} icon="bell" colour="var(--tang-soft)" go={openReminders} /></div></section>
<section class="slab"><h3>People</h3>
  <div class="go-rows"><GoRow name="Partner and sharing" about={!data.partner ? 'Train and keep a streak together' : unchosen() ? `Choose what ${data.partner.name} can see` : `Linked with ${data.partner.name}`} icon="heart" colour="var(--berry-soft)" go={openPartner} />
    {#if me.can_invite}<GoRow name="Invite friends" about="Send someone a link to make their own account" icon="send" colour="var(--sky)" go={openInvites} />{/if}
    {#if me.can_review}<GoRow name="Meals and foods to check" about={toCheck() ? `${toCheck()} waiting for an answer` : 'What people ask to add for everyone'} icon="check" colour="var(--tang)" go={openReview} />{/if}</div></section>
<section class="slab"><h3>This phone</h3>
  <div class="stack" style="gap:8px"><div><p class="b">Light or dark</p><p class="sm muted">Dark is easier on your eyes in the evening.</p></div>
    <Choice label="Light or dark" options={[['auto', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']]} value={theme.look} pick={setLook} look="page" /></div>
  <div class="go-rows">{#if !installed}<GoRow name="Put it on your phone" about="Open it like any other app" icon="plus" colour="var(--lime)" go={() => openSheet('install', { title: 'Put FitPlate on your phone', pop: true })} />{/if}
    {#if update.at === 'ready' || update.at === 'getting'}<GoRow stays name="Update FitPlate" about={update.at === 'getting' ? 'Getting the new version…' : 'There is a new version. It takes a few seconds'} icon="get" colour="var(--lime)" go={() => { if (update.at === 'ready') getUpdate(); }} />
    {:else}<GoRow stays name="Check for updates" about={update.at === 'looking' ? 'Checking…' : `${update.at === 'latest' ? 'You have the latest version,' : 'You have version'} ${version}`} icon="get" colour="var(--lime)" go={() => lookForUpdate(true)} />{/if}</div></section>
<section class="slab"><h3>Your account</h3>
  <div class="go-rows"><GoRow name="Change your password" about="This signs out your other devices" icon="lock" go={() => openSheet('password', { title: 'Change your password', close: 'Cancel', pop: true })} />
    <GoRow name="What FitPlate keeps" about="And who can see it" icon="book" colour="var(--tang-soft)" go={openPrivacy} /></div>
  <button type="button" onclick={() => signOut(false)} class="btn quiet">Sign out</button><button type="button" onclick={() => signOut(true)} class="btn quiet">Sign out on every device</button>
  <button type="button" onclick={() => openSheet('remove', { title: 'Delete your account', close: 'Cancel', pop: true })} class="link danger-link">Delete your account</button></section>
<p class="sm muted">Exercise pictures changed from the <a href="https://github.com/laurentwu/open-exercises-dataset" target="_blank" rel="noreferrer">Open Exercises Dataset</a> by Laurent Wu, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
<p class="sm muted">Food values from Vincent, A. et al. 2020. <a href="https://openknowledge.fao.org/handle/20.500.14283/ca7779b" target="_blank" rel="noreferrer">FAO/INFOODS Food Composition Table for Western Africa (2019)</a>. Rome, FAO.</p>
