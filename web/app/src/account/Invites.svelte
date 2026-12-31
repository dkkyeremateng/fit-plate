<script lang="ts">
  import { cancelLink, copyLink, inviting, linkOf, linkWords, makeLink, nameOf, sendLink, works } from '../core/invites.svelte';
  import Choice from '../parts/Choice.svelte';
  const list = $derived(inviting.list || []), canSend = 'share' in navigator, links = $derived([...list.filter(works), ...list.filter(x => !works(x))]);
</script>

<form onsubmit={event => { event.preventDefault(); makeLink(); }} class="slab"><p>A link works for 7 days. Everyone who joins chooses their own name and password. You can't see each other's workouts unless you link as partners.</p>
  <div class="stack" style="gap:8px"><p class="b">How many people can join?</p><Choice label="How many people can join?" options={[1, 5, 10, 20].map((n): [number, string] => [n, `${n}`])} value={inviting.places} pick={n => { inviting.places = n; }} /></div>
  {#if inviting.places > 1}<p class="note">Anyone who gets this link can join until it is full, so only post it where you know everyone. You see how many joined, but not who.</p>{/if}
  <label class="field-l">Who is it for? Only you see this<input bind:value={inviting.label} maxlength="40" autocomplete="off" placeholder="Optional" class="input" /></label>
  <p role="alert" class="err">{inviting.trouble}</p><button type="submit" disabled={inviting.busy} class="btn">Make a link</button></form>
{#if links.length}<section class="slab"><h3>Your links</h3><div class="rule">{#each links as x (x.id)}
  <div class="stack" style="gap:8px;padding-block:12px"><div class="split"><p class="grow"><span class="b">{nameOf(x)}</span><br /><span class="sm muted">{linkWords(x)}</span></p>{#if works(x)}<button type="button" onclick={() => cancelLink(x.id)} aria-label="Cancel the link for {nameOf(x)}" class="link">Cancel</button>{/if}</div>
    {#if works(x) && linkOf(x.id)}<div class={canSend ? 'pair' : 'stack'}>{#if canSend}<button type="button" onclick={() => sendLink(x)} class="btn">Send link</button>{/if}<button type="button" onclick={() => copyLink(x.id)} class="btn quiet">Copy link</button></div>
    {:else if works(x)}<p class="sm muted">The link is only on the phone it was made on. Cancel it and make a new one if you lost it.</p>{/if}</div>{/each}</div></section>{/if}
