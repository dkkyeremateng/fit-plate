<script lang="ts">
  import { data, niceDay } from '../core/store.svelte';
  import { acceptInvite, cancelInvite, checkInvite, chosen, codeNow, copyInvite, linking, makeInvite, partnerStep, saveShares, SHARES, toggleShare, unlinkPartner } from '../core/partner.svelte';
  import { shortDay } from '../core/progress.svelte';
  import { listWords } from '../core/words';
  import Kitchen from '../meals/Kitchen.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  const partner = $derived(data.partner), name = $derived(partner?.name || linking.from?.name), code = $derived(codeNow());
  const theirs = $derived(SHARES.filter(([key]) => linking.from?.shares[key] && key !== 'log_for_me').map(x => x[1].toLowerCase()));
  const seen = $derived(partner ? [partner.shares?.workouts && 'workouts and walks', partner.shares?.weight && 'weight', partner.shares?.waist && 'waist measurement', partner.shares?.meals && 'planned meals'].filter(Boolean) as string[] : []);
</script>

{#snippet switches()}<div class="rule">{#each SHARES as [key, title, about] (key)}<SwitchRow name={title} {about} on={!!chosen()[key]} toggle={() => toggleShare(key)} />{/each}</div>
  <p class="sm muted">Your calories, health answer, reminders, notes, hidden exercises and how hard a set felt are never shared. What you logged and your pictures stay private too, unless you mark a meal as had together. You can change this at any time, and your choices don't have to match.</p>{/snippet}
{#snippet trouble()}<p role="alert" class="err">{linking.error}</p>{/snippet}

{#if partner}
  <div class="linked"><span class="faces"><Avatar name={data.me!.name} size="" /><Avatar {name} theirs size="" /></span><div><h3>Linked with {name}</h3><p class="sm">Since {shortDay(partner.linked_on)}</p></div></div>
  <section class="slab"><h3>What {name} can see</h3>{#if !data.sharing}<p class="note">You haven't chosen yet, so {name} can't see anything.</p>{/if}{@render switches()}{@render trouble()}{#if !data.sharing}<button type="button" onclick={saveShares} disabled={linking.busy} class="btn">Save</button>{/if}</section>
  <section class="slab"><h3>What you can see of {name}</h3><p class="muted">{seen.length ? `Their ${listWords(seen)}.` : `Nothing yet. ${name} chooses this in their own app.`}</p></section>
  <Kitchen />
  <button type="button" onclick={unlinkPartner} class="btn danger">Unlink from {name}</button>
{:else if data.invite}
  <section class="slab"><h3>{code ? 'Send this code to your partner' : 'Your invite is open'}</h3>
    {#if code}<p class="code fig tab">{code}</p><p class="muted">They sign in to their own FitPlate and enter it under Your account, Partner and sharing. It works once, until {niceDay(data.invite.expires_at.slice(0, 10))}.</p><button type="button" onclick={copyInvite} class="btn">Copy code</button>
    {:else}<p class="muted">The code is only on the phone it was made on. Cancel it to make a new one.</p>{/if}
    {@render trouble()}<button type="button" onclick={cancelInvite} disabled={linking.busy} class="btn quiet">Cancel invite</button></section>
{:else if linking.step === 'invite'}
  <section class="slab"><h3>What can your partner see?</h3><p class="muted">Nothing is shared until they accept.</p>{@render switches()}{@render trouble()}<button type="button" onclick={makeInvite} disabled={linking.busy} class="btn">Make invite code</button><button type="button" onclick={() => partnerStep('start')} class="btn quiet">Back</button></section>
{:else if linking.step === 'join'}
  <section class="slab"><h3>Link with {name}?</h3><p class="muted">{theirs.length ? `You will see ${name}'s ${listWords(theirs)}.` : `${name} isn't sharing anything yet.`} Choose what {name} can see. Nothing is shared until you link.</p>{@render switches()}{@render trouble()}<button type="button" onclick={acceptInvite} disabled={linking.busy} class="btn">Link with {name}</button><button type="button" onclick={() => partnerStep('start')} class="btn quiet">Not now</button></section>
{:else}
  <section class="slab"><h3>Link with your partner</h3><p class="muted">You each keep your own account and phone, so it works wherever you both are. You can link with one person at a time, and either of you can unlink whenever you like.</p><button type="button" onclick={() => partnerStep('invite')} class="btn">Invite your partner</button></section>
  <form onsubmit={event => { event.preventDefault(); checkInvite(); }} class="slab"><h3>Have a code from your partner?</h3><label class="field-l">Invite code<input bind:value={linking.typed} autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-2345" required class="input b code-in" /></label>{@render trouble()}<button type="submit" disabled={linking.busy} class="btn quiet">Use code</button></form>
{/if}
