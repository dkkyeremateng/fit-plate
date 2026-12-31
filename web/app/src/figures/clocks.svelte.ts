// The time each moving figure is at. It lives outside the page, so logging a set never restarts one.
import { DEMO_VARIANTS, MOVES, mix, partsAt } from './moves';
import { reducedMotion } from '../core/words';
import { wantSheet } from './pictures.svelte';

export interface Frame { phase: number; progress: number; from: number; to: number; side: number; parts: [string, string][] }
type Phase = [name: string, seconds: number, from: number, to: number, side?: number];

class Clock {
  sec = 0;
  fresh = true;
  variant = $state(0);
  paused = $state(reducedMotion);
}
const clocks: Record<string, Clock> = {};
export const clockOf = (id: string) => clocks[id] ||= new Clock();
export const variantsOf = (id: string): string[] | undefined => (DEMO_VARIANTS as any)[id];
export const moveOf = (id: string) => (variantsOf(id) || [id])[clockOf(id).variant];
export const drawn = (move: string): any => (MOVES as any)[move];
export const hasDemo = (id: string) => !!drawn(moveOf(id));
// An exercise the figures don't know yet still works. It is paced at four seconds a rep.
export const phasesOf = (id: string): Phase[] => drawn(moveOf(id))?.phases || [['Go', 2, 0, 1], ['Back', 2, 1, 0]];
export const variantName = (id: string): string | undefined => variantsOf(id) && drawn(moveOf(id)).name;

let lead: (id: string) => number | null = () => null; // where the figure should be while a workout is being led, or null
export const leadWith = (fn: typeof lead) => { lead = fn; };
export const isLed = (id: string) => lead(id) !== null;

const length = (move: any): number => move.phases.reduce((sum: number, p: Phase) => sum + p[1], 0);
export function frameAt(id: string, sec: number): Frame {
  const move = drawn(id), all = length(move);
  let left = move.once ? Math.min(sec, all - 0.001) : sec % all, i = 0;
  while (left >= move.phases[i][1]) left -= move.phases[i++][1];
  const [, len, t0, t1, side = 0] = move.phases[i], progress = left / len;
  const t = mix(t0, t1, (1 - Math.cos(Math.PI * progress)) / 2);
  return { phase: i, progress, from: t0, to: t1, side, parts: partsAt(move, t, side) as [string, string][] };
}
export const frameNow = (id: string) => frameAt(moveOf(id), clockOf(id).sec);

/* ---- Playing ---- One loop for everything on the page that moves. It stops when nothing does, to save the battery. */
export interface Player { id: string; visible: boolean; draw(frame: Frame): void }
const players = new Set<Player>();
let raf = 0, last = 0;
export function play() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(step);
}
function step(now: number) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), live = [...players].filter(p => p.visible && !clockOf(p.id).paused);
  last = now;
  for (const id of new Set(live.map(p => p.id))) clockOf(id).sec = lead(id) ?? clockOf(id).sec + dt; // once, even if it is on screen twice
  for (const p of live) if (hasDemo(p.id)) p.draw(frameNow(p.id));
  const moving = live.some(({ id }) => { const move = drawn(moveOf(id)); return move && (!move.once || clockOf(id).sec < length(move)); });
  raf = moving ? requestAnimationFrame(step) : 0;
}
export function join(player: Player) {
  players.add(player);
  play();
  return Object.assign(() => { players.delete(player); }, { wake: play });
}
// Gets the pictures of a whole workout ahead of time, so they are there when it is done offline.
export const wantDemos = (ids: string[]) => ids.flatMap(id => variantsOf(id) || [id]).forEach(move => wantSheet(move));
