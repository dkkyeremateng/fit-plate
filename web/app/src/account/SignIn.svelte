<script lang="ts">
  import { signIn } from '../core/account.svelte';
  import { data } from '../core/store.svelte';
  import Secret from '../parts/Secret.svelte';
  let email = $state(data.me?.email || ''), password = $state(''), wrong = $state(''), busy = $state(false);
  async function go(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    wrong = '';
    wrong = await signIn(email, password);
    busy = false;
  }
</script>

<form onsubmit={go} class="slab">
  <label class="field-l">Email<input type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required maxlength="254" bind:value={email} class="input" /></label>
  <Secret label="Password" auto="current-password" bind:value={password} />
  <p role="alert" class="err">{wrong}</p>
  <button type="submit" disabled={busy} class="btn big">Sign in</button></form>
<p class="sm muted">{data.me ? '' : 'New here? You need an invite link to make an account. '}Forgot your password? Ask the person who invited you to set a new one.</p>
