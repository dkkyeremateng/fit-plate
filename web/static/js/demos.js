// Plays the moving figures: pictures once they are on the phone, drawings until then. Clocks live outside the page, so logging a set never restarts one.
import { MOVES, DEMO_VARIANTS, INK, LOW, FLOOR_Y, partsAt, mix, n1 } from './moves.js';
import { PLAY, PAUSE } from './art.js';
import { drawPicture, hasPicture, isFlat, onPicture, pictureCanvas, sceneOf, sheetOf, stillOf, wantSheet, wantStill } from './pictures.js';
import { act, actions, esc, reducedMotion } from './ui.js';

const clocks = {};
export const demoClock = id => clocks[id] ||= { sec: 0, variant: 0, paused: reducedMotion, fresh: true };
export const demoMove = id => (DEMO_VARIANTS[id] || [id])[demoClock(id).variant];
export const hasDemo = id => !!MOVES[demoMove(id)];
// An exercise the figures don't know yet still works. It is paced at four seconds a rep.
export const phasesOf = id => MOVES[demoMove(id)]?.phases || [['Go', 2, 0, 1], ['Back', 2, 1, 0]];
export const variantName = id => DEMO_VARIANTS[id] && MOVES[demoMove(id)].name;

let lead = () => null; // where the figure should be while a workout is being led, or null
export const leadWith = fn => { lead = fn; };

const length = move => move.phases.reduce((sum, p) => sum + p[1], 0);
function frameAt(id, sec) {
  const move = MOVES[id];
  const all = length(move);
  let left = move.once ? Math.min(sec, all - 0.001) : sec % all, i = 0;
  while (left >= move.phases[i][1]) left -= move.phases[i++][1];
  const [, len, t0, t1, side = 0] = move.phases[i], progress = left / len;
  const t = mix(t0, t1, (1 - Math.cos(Math.PI * progress)) / 2);
  return { phase: i, progress, from: t0, to: t1, side, parts: partsAt(move, t, side) };
}
const shapes = parts => parts.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('');

export function phaseBars(id) {
  if (!hasDemo(id)) return '';
  const frame = frameAt(demoMove(id), demoClock(id).sec);
  return `<div class="phases" aria-hidden="true">${phasesOf(id).map(([label, sec], i) => `
    <div style="flex:${Math.max(sec, 1.5)} 1 0;min-width:0"><div class="phase-bar"><i data-fill style="transform:scaleX(${i < frame.phase ? 1 : i === frame.phase ? frame.progress : 0})"></i></div>
      <p data-label class="${i === frame.phase ? 'on' : ''}">${label} ${sec}s</p></div>`).join('')}</div>`;
}

export function demoFigure(id) {
  const move = MOVES[demoMove(id)], clock = demoClock(id);
  if (!move) return '';
  if (reducedMotion && clock.fresh) clock.sec = move.phases[0][1] - 0.001; // the end position is the most useful still
  const low = move.box === LOW.box, name = demoMove(id);
  // Both kinds take the same room, so nothing jumps when the picture arrives.
  const size = `stage-fig ${(hasPicture(name) ? isFlat(name) : low) ? 'low' : ''}`;
  const label = `role="img" aria-label="${esc(move.name)}${move.once ? '' : `: ${move.phases.map(p => `${p[0].toLowerCase()} ${p[1]} seconds`).join(', ')}`}"`;
  if (sheetOf(name)) return `
    <div data-figure class="${size} picture" ${label}>
      <svg viewBox="${sceneOf(name)}" aria-hidden="true"><path d="M-900 ${FLOOR_Y}H1200V500H-900Z" fill="${INK.floor}"/></svg>
      ${pictureCanvas(name)}
    </div>`;
  const path = move.track ? 'M' + Array.from({ length: 13 }, (_, i) => move.track(move.pose(i / 12, 0)).map(n1).join(' ')).join('L') : move.guide;
  return `
    <svg data-figure viewBox="${move.box}" class="${size}" ${label}>
      <path d="M-900 ${FLOOR_Y}H1200V500H-900Z" fill="${INK.floor}"/>
      ${move.props || ''}<g data-rig>${shapes(frameAt(demoMove(id), clock.sec).parts)}</g>
      ${path ? `<path d="${path}" fill="none" stroke="${INK.guide}" stroke-width="1.8" stroke-dasharray="1 4" stroke-linecap="round"/>` : ''}
    </svg>`;
}

export function demoHTML(id) {
  if (!hasDemo(id)) return '';
  const clock = demoClock(id), variants = DEMO_VARIANTS[id];
  return `
    <div data-demo="${id}">
      ${variants ? `<div class="variants">${variants.map((v, i) => `<button type="button" ${act('demoVariant', id, i)} aria-pressed="${i === clock.variant}">${MOVES[v].name}</button>`).join('')}</div>` : ''}
      ${demoFigure(id)}
      <div class="stage-foot">${phaseBars(id)}<button type="button" ${act('demoPause', id)} aria-label="${clock.paused ? 'Play' : 'Pause'} the demo" class="round">${clock.paused ? PLAY : PAUSE}</button></div>
    </div>`;
}

// A still of the hardest point of a move, for lists.
export function thumb(id) {
  const name = (DEMO_VARIANTS[id] || [id])[0], move = MOVES[name];
  if (!move) return '<span class="thumb"></span>';
  wantStill(name);
  return `<span class="thumb" data-thumb="${name}">${stillOf(name) ? stillHTML(name) : drawnThumb(move)}</span>`;
}
const stillHTML = name => `<img src="${stillOf(name).src}" alt="">`;
const drawnThumb = move => `<svg viewBox="${move.box === LOW.box ? '24 22 192 192' : '46 -6 150 150'}" aria-hidden="true"><path d="M-200 ${FLOOR_Y}H440V260H-200Z" fill="${INK.floor}"/>${move.props || ''}${shapes(partsAt(move, 1))}</svg>`;

let mounted = [], raf = 0, last = 0;
const seen = new IntersectionObserver(entries => {
  for (const e of entries) { const demo = mounted.find(d => d.el === e.target); if (demo) demo.visible = e.isIntersecting; }
  play();
});
// Call after the page has been redrawn.
export function mountDemos() {
  seen.disconnect();
  const before = new Set(mounted.filter(d => d.visible).map(d => d.id));
  mounted = [...document.querySelectorAll('[data-demo]')].filter(el => el.querySelector('[data-rig]')).map(el => ({
    el, id: el.dataset.demo, visible: before.has(el.dataset.demo), phase: -1,
    canvas: el.querySelector('canvas[data-rig]'), paths: [...el.querySelector('[data-rig]').children], fills: [...el.querySelectorAll('[data-fill]')], labels: [...el.querySelectorAll('[data-label]')]
  }));
  for (const d of mounted) {
    seen.observe(d.el);
    if (d.canvas) drawPicture(d.canvas, frameAt(demoMove(d.id), demoClock(d.id).sec));
    else wantSheet(demoMove(d.id), true);
  }
}
// Gets the pictures of a whole workout ahead of time, so they are there when it is done offline.
export const wantDemos = ids => ids.flatMap(id => DEMO_VARIANTS[id] || [id]).forEach(move => wantSheet(move));
onPicture((move, kind) => {
  if (kind === 'still') return document.querySelectorAll(`[data-thumb="${move}"]`).forEach(el => { el.innerHTML = stillHTML(move); });
  // In the middle of a set the drawing stays. The picture is there from the next page on.
  const here = mounted.filter(d => demoMove(d.id) === move && !d.canvas && !lead(d.id));
  here.forEach(d => { d.el.querySelector('[data-figure]').outerHTML = demoFigure(d.id); });
  if (here.length) mountDemos();
});
function play() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(step);
}
function step(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), live = mounted.filter(d => d.visible && !demoClock(d.id).paused);
  last = now;
  for (const id of new Set(live.map(d => d.id))) demoClock(id).sec = lead(id) ?? demoClock(id).sec + dt; // once, even if it is on screen twice
  for (const d of live) {
    const clock = demoClock(d.id);
    const frame = frameAt(demoMove(d.id), clock.sec);
    if (d.canvas) drawPicture(d.canvas, frame);
    else frame.parts.forEach(([, path], i) => d.paths[i].setAttribute('d', path));
    d.fills.forEach((f, i) => { f.style.transform = `scaleX(${i < frame.phase ? 1 : i === frame.phase ? frame.progress : 0})`; });
    if (d.phase !== frame.phase) d.labels.forEach((l, i) => l.classList.toggle('on', i === frame.phase));
    d.phase = frame.phase;
  }
  const moving = live.some(({ id }) => { const move = MOVES[demoMove(id)]; return !move.once || demoClock(id).sec < length(move); });
  raf = moving ? requestAnimationFrame(step) : 0; // nothing on screen is moving, so save the battery
}

actions.demoPause = (id, el) => {
  const clock = demoClock(id);
  clock.paused = !clock.paused;
  clock.fresh = false;
  el.innerHTML = clock.paused ? PLAY : PAUSE;
  el.setAttribute('aria-label', `${clock.paused ? 'Play' : 'Pause'} the demo`);
  play();
};
