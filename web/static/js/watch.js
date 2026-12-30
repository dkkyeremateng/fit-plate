// Watching how an exercise is done, before a workout starts or while looking at new workouts.
import { $, act, actions, button, esc, fillSheet, openSheet, reducedMotion } from './ui.js';
import { demoClock, demoHTML, mountDemos } from './demos.js';
import { restOf } from './pace.js';
import { specLabel, stepArrows } from './views.js';
import { canSwap } from './session.js';
import { choicesHTML, stopWriting } from './choices.js';
import { app } from './hub.js';

let list = [], at = 0, canChange = false;
let before = null; // how its demo was, because the page behind shows the same one

const html = () => {
  const ex = list[at];
  return `
    <section class="stage"><div class="stage-head">${list.length > 1 ? `<div class="split"><p class="sm b">Exercise ${at + 1} of ${list.length}</p>${stepArrows(list, at, to => act('watchStep', to), 'watch')}</div>` : ''}
      <p>${specLabel(ex)}, ${restOf(ex)} s rest</p></div>${demoHTML(ex.id)}</section>
    <section class="slab"><p>${esc(ex.tip)}</p>${canChange && canSwap(ex) ? button('Swap exercise', act('openSwap', ex.id)) : ''}${choicesHTML(ex, redrawWatch)}</section>`;
};
function begin() {
  const clock = demoClock(list[at].id);
  before = { ...clock };
  Object.assign(clock, { sec: 0, variant: 0, paused: reducedMotion, fresh: true });
}
const leave = () => { stopWriting(); Object.assign(demoClock(list[at].id), before); };

// `swap` is for the exercises of the next workout, which can still be changed.
export function watch(exercises, id, { swap = false } = {}) {
  list = exercises;
  canChange = swap;
  at = list.findIndex(ex => ex.id === id);
  begin();
  openSheet('watch', { title: list[at].name, pop: true, body: html(), onClose() {
    leave();
    list = [];
    $('watch-body').innerHTML = '';
    app.render();
  } });
  mountDemos();
}
export function redrawWatch() {
  if (!list.length) return;
  fillSheet('watch', html());
  mountDemos();
}
actions.watchStep = to => {
  leave();
  at = to;
  begin();
  $('watch-title').textContent = list[at].name;
  redrawWatch();
};
