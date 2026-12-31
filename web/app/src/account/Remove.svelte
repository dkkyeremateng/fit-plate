<script lang="ts">
  import { deleteAccount } from '../core/account.svelte';
  import { data } from '../core/store.svelte';
  import Secret from '../parts/Secret.svelte';
  let password = $state(''), wrong = $state(''), busy = $state(false);
  async function go(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    wrong = await deleteAccount(password);
    busy = false;
  }
</script>

<form onsubmit={go} class="slab"><p>This deletes your workouts, weights, recovery, plan and settings, here and on the server. It can't be undone.{data.partner ? ` ${data.partner.name} keeps their own workouts.` : ''}</p>
  <input type="email" autocomplete="username" value={data.me?.email} class="hidden" readonly />
  <Secret label="Your password" auto="current-password" bind:value={password} />
  <p role="alert" class="err">{wrong}</p><button type="submit" disabled={busy} class="btn danger">Delete my account</button></form>
