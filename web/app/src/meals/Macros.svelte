<script lang="ts">
  import type { Plate } from '../core/types';
  let { plate }: { plate: Plate } = $props();
  const parts = $derived([['Protein', plate.protein_g, 4, 'var(--mark)'], ['Carbs', plate.carbs_g, 4, 'var(--tang-line)'], ['Fat', plate.fat_g, 9, 'var(--leaf)']] as [string, number, number, string][]);
</script>

<div class="macros">
  <div class="macro-bar" aria-hidden="true">{#each parts as [name, g, each, colour] (name)}<i style:flex="{Math.max(1, g * each)} 1 0" style:background={colour}></i>{/each}</div>
  <ul class="legend">{#each parts as [name, g, , colour] (name)}<li><b class="fig tab">{g} g</b><span class="sm"><span class="key" style:background={colour}></span>{name}</span></li>{/each}</ul>
</div>
