<script lang="ts">
  // What you should know about the connection, over any page.
  import { openSignIn } from '../core/account.svelte';
  import { data, sub } from '../core/store.svelte';
  import { unsentWords } from '../core/sync.svelte';
  import { dropHeld, held, tryHeld } from '../core/held.svelte';
  import { dropSend, retrySend } from '../core/workout.svelte';
  const refused = $derived(Object.entries(data.outbox).filter(([, x]) => x.refused)), unsent = $derived(unsentWords()), kept = $derived(held());
</script>

{#if sub.signedOut}<div role="status" class="net refused"><p><b>You've been signed out.</b> {unsent ? `${unsent} saved on this phone. Sign in again to send ${/^1 [\w ]+$/.test(unsent) && !unsent.includes(' and ') ? 'it' : 'them'}.` : 'Sign in again to sync. Your sets are safe on this phone.'}</p><div class="pair"><button type="button" onclick={openSignIn} class="btn">Sign in</button></div></div>
{:else if !sub.online}<p role="status" class="net offline"><b>No connection.</b> {unsent ? `${unsent} saved on this phone, to send later.` : 'Carry on. What you do is saved on this phone.'}</p>
{:else if sub.trouble}<p role="status" class="net offline"><b>Something went wrong on our side.</b> {unsent ? `${unsent} saved on this phone. ` : ''}FitPlate tries again by itself.</p>{/if}
{#if sub.full}<p role="alert" class="net offline"><b>This phone's storage is full.</b> Keep the app open until everything has synced.</p>{/if}
{#each refused as [id, x] (id)}<div role="alert" class="net refused"><p><b>One workout couldn't be sent.</b> {x.refused} It is safe on this phone.</p><div class="pair"><button type="button" onclick={() => retrySend(id)} class="btn">Try again</button><button type="button" onclick={() => dropSend(id)} class="btn quiet">Remove it</button></div></div>{/each}
{#if kept[0]}{const x = $derived(kept[0])}<div role="alert" class="net refused"><p><b>{x.what} couldn't be sent.</b> {x.why} It is safe on this phone.{kept.length > 1 ? ` ${kept.length - 1} more after this.` : ''}</p><div class="pair"><button type="button" onclick={() => tryHeld(x.key)} class="btn">Try again</button><button type="button" onclick={() => dropHeld(x)} class="btn quiet">Remove it</button></div></div>{/if}
