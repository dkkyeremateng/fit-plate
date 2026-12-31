<script lang="ts">
  import { changing } from '../core/meals.svelte';
  import type { ReasonPage } from './own.svelte';
  import { sendReason } from './review.svelte';
  let { p }: { p: ReasonPage } = $props();
  const from = $derived(p.about.check!.request?.from), WHY = $derived(['We already have this one.', ...(p.about.kind === 'meal' ? ["The amounts don't look right.", 'The steps need more detail.'] : []), "The food values don't look right."]);
</script>

<form onsubmit={event => { event.preventDefault(); sendReason(p); }} novalidate class="own-form">
  <p>{from ? `${from} keeps ${p.about.d.name}, and can change it and ask again.` : `${p.about.d.name} leaves everyone's lists${p.about.kind === 'meal' ? ' and the days to come' : ''}. The person who sent it keeps their own.`}</p>
  <div class="own-part"><label class="field-l">Why? {from || 'The person who sent it'} sees this<textarea id="own-reason" bind:value={p.d.reason} data-field="reason" rows="4" maxlength="300" aria-invalid={p.wrong?.field === 'reason'} class="input"></textarea></label>
    <div class="chips">{#each WHY as words (words)}<button type="button" onclick={() => { p.d.reason = `${p.d.reason.trim()} ${words}`.trim().slice(0, 300); }} class="chip">{words}</button>{/each}</div>
    {#if p.wrong}<p role="alert" class="err">{p.wrong.words}</p>{/if}</div>
  <button type="submit" disabled={changing.busy} class="btn {from ? 'big' : 'danger'}">{from ? 'Send this answer' : 'Take it out for everyone'}</button>
</form>
