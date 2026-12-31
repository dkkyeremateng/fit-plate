<script lang="ts">
  // How far the figure is in each part of a rep.
  import { untrack } from 'svelte';
  import { frameNow, hasDemo, join, moveOf, phasesOf, type Frame } from './clocks.svelte';
  let { id }: { id: string } = $props();

  function run(node: HTMLElement) {
    const fills = [...node.querySelectorAll<HTMLElement>('i')], words = [...node.querySelectorAll('p')];
    let phase = -1;
    const draw = (frame: Frame) => {
      fills.forEach((f, i) => { f.style.transform = `scaleX(${i < frame.phase ? 1 : i === frame.phase ? frame.progress : 0})`; });
      if (phase !== frame.phase) words.forEach((w, i) => w.classList.toggle('on', i === frame.phase));
      phase = frame.phase;
    };
    draw(untrack(() => frameNow(id)));
    return join({ id, visible: true, draw });
  }
</script>

{#if hasDemo(id)}
  {#key `${id} ${moveOf(id)}`}
    <div class="phases" aria-hidden="true" {@attach run}>
      {#each phasesOf(id) as [label, sec], i (i)}<div style:flex="{Math.max(sec, 1.5)} 1 0" style:min-width="0"><div class="phase-bar"><i></i></div><p>{label} {sec}s</p></div>{/each}
    </div>
  {/key}
{/if}
