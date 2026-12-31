<script lang="ts">
  // What isn't known is left out.
  let { plate }: { plate: { protein_g: number | null; carbs_g: number | null; fat_g?: number | null } } = $props();
  const parts = $derived(([['Protein', plate.protein_g, 4, 'var(--mark)'], ['Carbs', plate.carbs_g, 4, 'var(--tang-line)'], ['Fat', plate.fat_g, 9, 'var(--leaf)']] as [string, number | null | undefined, number, string][]).filter((x): x is [string, number, number, string] => (x[1] ?? null) !== null));
</script>

<div class="macros">
  <div class="macro-bar" aria-hidden="true">{#each parts as [name, g, each, colour] (name)}<i style:flex="{Math.max(1, g * each)} 1 0" style:background={colour}></i>{/each}</div>
  <ul class="legend">{#each parts as [name, g, , colour] (name)}<li><b class="fig tab">{g} g</b><span class="sm"><span class="key" style:background={colour}></span>{name}</span></li>{/each}</ul>
</div>
