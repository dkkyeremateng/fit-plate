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

<form onsubmit={go} class="slab"><p>This deletes everything in your account, here and on the server. It can't be undone.</p>
  <ul class="says"><li>Your workouts, plan and equipment</li><li>Your weight, waist measurements, walks and recovery</li><li>Your meals, their pictures and your food settings</li></ul>
  <p class="muted">{data.partner ? `${data.partner.name} keeps their own workouts and meals. ` : ''}Meals and foods of yours that were added for everyone stay, without your name.</p>
  <input type="email" autocomplete="username" value={data.me?.email} class="hidden" readonly />
  <Secret label="Your password" auto="current-password" bind:value={password} />
  <p role="alert" class="err">{wrong}</p><button type="submit" disabled={busy} class="btn danger">Delete my account</button></form>
