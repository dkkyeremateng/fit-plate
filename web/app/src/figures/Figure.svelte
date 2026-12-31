<script lang="ts">
  // The moving figure of an exercise: a picture once it is on the phone, a drawing until then.
  import { untrack } from 'svelte';
  import { reducedMotion } from '../core/words';
  import { clockOf, drawn, frameNow, isLed, join, moveOf, type Frame, type Player } from './clocks.svelte';
  import { LOW } from './moves';
  import { drawPicture, hasPicture, isFlat, sheetOf, sizeOf, wantSheet } from './pictures.svelte';
  let { id, still = false }: { id: string; still?: boolean } = $props();

  const move = $derived(moveOf(id)), shape = $derived(drawn(move));
  const low = $derived(hasPicture(move) ? isFlat(move) : shape?.box === LOW.box);
  const label = $derived(shape && `${shape.name}${shape.once ? '' : `: ${shape.phases.map((p: any) => `${p[0].toLowerCase()} ${p[1]} seconds`).join(', ')}`}`);

  // In the middle of a set that is being led the drawing stays. The picture takes over at the next break.
  let picture = $state(untrack(() => !!sheetOf(moveOf(id)))), was = untrack(() => moveOf(id));
  $effect.pre(() => {
    const ready = !!sheetOf(move), same = was === move;
    was = move;
    if (ready !== untrack(() => picture) && !(ready && same && isLed(id))) picture = ready;
  });

  function run(node: HTMLElement) {
    const name = untrack(() => move), clock = clockOf(id);
    if ((reducedMotion || still) && clock.fresh) clock.sec = drawn(name).phases[0][1] - 0.001; // the end position is the most useful still
    const canvas = node.querySelector('canvas'), paths = [...node.querySelectorAll('[data-part]')];
    const draw = (frame: Frame) => { if (canvas) drawPicture(canvas, name, frame); else frame.parts.forEach(([, d], i) => paths[i]?.setAttribute('d', d)); };
    draw(frameNow(id));
    if (!canvas) wantSheet(name, true);
    const player: Player = { id, visible: false, draw }, leave = join(player);
    const seen = new IntersectionObserver(([entry]) => { player.visible = entry.isIntersecting; leave.wake(); });
    seen.observe(node);
    return () => { seen.disconnect(); leave(); };
  }
</script>

{#if shape}
  {#key `${id} ${move} ${picture}`}
    <div class={['stage-fig', { low }]} role="img" aria-label={label} {@attach run}>
      {#if picture}
        <canvas {...sizeOf(move)}></canvas>
      {:else}
        <svg viewBox={shape.box} preserveAspectRatio="xMidYMax meet" aria-hidden="true">{@html shape.props || ''}{#each untrack(() => frameNow(id)).parts as [fill, d], i (i)}<path data-part {fill} {d} />{/each}</svg>
      {/if}
    </div>
  {/key}
{/if}
