<script lang="ts">
  import { savePassword } from '../core/account.svelte';
  import { data } from '../core/store.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import Secret from '../parts/Secret.svelte';
  let now = $state(''), next = $state(''), wrong = $state(''), busy = $state(false);
  async function go(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    wrong = await savePassword(now, next);
    busy = false;
    if (!wrong) closeSheet('password');
  }
</script>

<form onsubmit={go} class="slab"><input type="email" autocomplete="username" value={data.me!.email} class="hidden" readonly />
  <p class="muted">You stay signed in here. Your other devices are signed out.</p>
  <Secret label="Password now" auto="current-password" bind:value={now} /><Secret label="New password, at least 10 characters" auto="new-password" least={10} bind:value={next} />
  <p role="alert" class="err">{wrong}</p><button type="submit" disabled={busy} class="btn">Change password</button></form>
