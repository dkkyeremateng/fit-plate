<script lang="ts">
  // A password box that can show what was typed.
  let { label, auto, value = $bindable(''), least }: { label: string; auto: 'current-password' | 'new-password'; value: string; least?: number } = $props();
  let show = $state(false);
</script>

<div class="secret"><label class="field-l">{label}<input type={show ? 'text' : 'password'} autocomplete={auto} minlength={least} maxlength="200" autocapitalize="off" spellcheck="false" required bind:value class="input" /></label><button type="button" onclick={() => { show = !show; }} aria-pressed={show} class="link">{show ? 'Hide password' : 'Show password'}</button></div>
