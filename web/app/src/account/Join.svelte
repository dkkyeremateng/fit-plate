<script lang="ts">
  // Making an account from a link someone sent.
  import { join, joining, leaveJoin, openPrivacy, readLink } from '../core/account.svelte';
  import { why } from '../core/api';
  import Icon from '../parts/Icon.svelte';
  import Secret from '../parts/Secret.svelte';
  const who = $state({ name: '', email: '', password: '', adult: false, agrees: false });
  let wrong = $state(''), busy = $state(false);
  async function go(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    wrong = '';
    wrong = await join($state.snapshot(who));
    busy = false;
  }
</script>

{#if joining.trouble}
  <section class="slab"><p role="alert">{joining.trouble.status === 0 ? 'No connection. You need to be online to make an account.' : why(joining.trouble)}</p>{#if joining.trouble.later}<button type="button" onclick={readLink} class="btn">Try again</button>{/if}</section>
{:else if !joining.from}<p role="status">Checking your link.</p>
{:else}
  <p>FitPlate makes workouts that fit your equipment and your time, shows you each move, and raises the weights as you get stronger.</p>
  <form onsubmit={go} class="slab">
    <label class="field-l">Your first name<input autocomplete="given-name" required maxlength="40" bind:value={who.name} class="input" /></label>
    <label class="field-l">Email<input type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required maxlength="254" bind:value={who.email} class="input" /></label>
    <Secret label="Password, at least 10 characters" auto="new-password" least={10} bind:value={who.password} />
    <div class="rule"><label class="opt"><input type="checkbox" required bind:checked={who.adult} /><span class="tick"><Icon name="check" heavy={3.2} /></span><span class="b">I'm 18 or over</span></label>
      <label class="opt"><input type="checkbox" required bind:checked={who.agrees} /><span class="tick"><Icon name="check" heavy={3.2} /></span><span class="b">I agree to FitPlate keeping my details, workouts and weights</span></label></div>
    <button type="button" onclick={openPrivacy} class="link start">What FitPlate keeps, and who can see it</button>
    <p role="alert" class="err">{wrong}</p>
    <button type="submit" disabled={busy} class="btn big">Make my account</button></form>
{/if}
<button type="button" onclick={leaveJoin} class="btn quiet">I already have an account</button>
