<script lang="ts" generics="T extends string | number | boolean">
  // Every either/or choice in the app.
  let { label, options, value, pick, look = '' }: { label: string; options: [T, string][]; value: T | null | undefined; pick: (value: T) => void; look?: string } = $props();
</script>

<div role="group" aria-label={label} class="seg {look}">
  {#each options as [id, words] (id)}<button type="button" onclick={() => pick(id)} aria-pressed={id === value}>{words}</button>{/each}
</div>
