<script lang="ts">
  import { answer, closeTopSheet, type Question } from '../core/ui.svelte';
  import { holdFocus } from './focus';
  let { question }: { question: Question } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
<div id="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" class="sheet pop" onclick={event => { if (event.target === event.currentTarget) closeTopSheet(); }} {@attach holdFocus('.btn')}><div class="sheet-panel">
  <h2 id="confirm-title">{question.title}</h2><p id="confirm-body" class="muted">{question.body}</p>
  <div class={question.yes ? 'pair' : 'stack'}><button type="button" onclick={() => answer(false)} class="btn {question.yes ? 'quiet' : ''}">{question.no}</button>{#if question.yes}<button type="button" onclick={() => answer(true)} class="btn {question.danger ? 'danger' : ''}">{question.yes}</button>{/if}</div></div></div>
