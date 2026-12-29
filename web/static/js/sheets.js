// Swapping an exercise, and the countdown times.
import { call, why } from './api.js';
import { state, sub, save } from './store.js';
import { changeMe, sync } from './sync.js';
import { act, actions, button, choice, closeSheet, esc, fillSheet, openSheet, toast } from './ui.js';
import { BREAKS, breaks } from './pace.js';
import { thumb } from './demos.js';
import { hush } from './sound.js';
import { guide } from './follow.js';
import { changed, current, exercise, exercises, isShared, known, pairs, together, topOf, underWay, workout } from './session.js';
import { app } from './hub.js';

/* ---- Swap ---- */
let swapping = null; // { id, always }
function swapHTML() {
  const ex = exercise(swapping.id), taken = workout().slots.map(s => s.use);
  const options = ex.slot.options.filter(o => o.exercise_id === ex.slot.planned_id || !taken.includes(o.exercise_id)).filter(o => o.exercise_id !== ex.id);
  return `
    ${choice('How long', [[false, 'This workout'], [true, 'Every time']], swapping.always, v => act('swapAlways', v), 'page')}
    ${swapping.always && !sub.online ? '<p class="note">Changing it every time needs a connection.</p>' : ''}
    <div class="stack" style="gap:8px">${options.map(o => `<button type="button" ${act('swapTo', o.exercise_id)} class="pick">${thumb(o.exercise_id)}<span class="grow"><span class="b">${esc(known(o.exercise_id).name)}</span><br><span class="sm muted">${esc(o.reason)}</span></span></button>`).join('')}</div>
    <p class="sm muted">${together() ? 'This changes the exercise for both of you. ' : ''}If something hurts, stop. A swap is not a treatment for an injury.</p>`;
}
actions.openSwap = id => {
  swapping = { id, always: false };
  openSheet('swap', { title: 'Swap exercise', close: 'Cancel', pop: true, body: swapHTML() });
};
actions.swapAlways = always => { swapping.always = always; fillSheet('swap', swapHTML()); };
actions.swapTo = async use => {
  const ex = exercise(swapping.id), { slot } = ex;
  if (swapping.always) {
    try {
      await call('PUT', `/v1/training/swaps/${workout().label}/${slot.planned_id}`, { use });
      state.stale = true;
    } catch (error) { return toast(why(error)); }
  }
  slot.use = use;
  if (underWay()) workout().open = use;
  changed();
  closeSheet('swap');
  app.render();
  toast(`Swapped to ${known(use).name}`);
  if (state.stale) sync();
};
// A harder exercise for good. Without a connection, only for this workout.
actions.tryHarder = id => {
  swapping = { id, always: sub.online };
  return actions.swapTo(exercise(id).slot.harder);
};
// Asked again only once they have a heavier weight and reach that too.
actions.keepExercise = id => {
  state.choices.kept[id] = topOf(exercise(id));
  save();
  app.render();
};

/* ---- Countdown times ---- */
function breaksHTML() {
  const own = breaks(), rests = exercises().map(e => e.rest_sec), least = Math.min(...rests), most = Math.max(...rests);
  const keys = !state.me.follow_along ? ['rest', ...(isShared() ? ['swap'] : []), ...(pairs().length ? ['pair'] : [])]
    : Object.keys(BREAKS).filter(key => key === 'swap' ? isShared() : key === 'warm_up' ? state.me.warm_up || state.me.cool_down : key === 'pair' ? pairs().length : key !== 'plates' || state.gear.plates);
  return `
    <div class="breaks">${keys.map(key => {
      const { name, note, min, max } = BREAKS[key], sec = own[key];
      const words = key !== 'rest' ? note : sec === null ? `${least === most ? least : `${least} to ${most}`} s, set by each exercise` : 'The same for every exercise';
      return `<div class="break-row"><p><span class="b">${name}</span>${words ? `<br><span class="sm muted">${words}</span>` : ''}</p>
        <div class="step-ctl" role="group" aria-label="${name}"><button type="button" ${sec !== null && sec <= min ? 'disabled' : ''} ${act('changeBreak', key, -1)} aria-label="Shorter">−</button><span class="v fig tab ${sec === null ? 'long' : ''}" aria-live="polite">${sec === null ? 'Usual' : `${sec} s`}</span><button type="button" ${sec !== null && sec >= max ? 'disabled' : ''} ${act('changeBreak', key, 1)} aria-label="Longer">+</button></div></div>`;
    }).join('')}</div>
    ${Object.values(state.me.countdowns).some(sec => sec !== null) ? button('Go back to the usual times', act('resetBreaks'), 'light') : ''}`;
}
actions.openBreaks = () => openSheet('breaks', { title: 'Countdown times', close: 'Done', pop: true, body: breaksHTML() });
const breaksChanged = patch => {
  changeMe({ countdowns: patch });
  app.render();
  fillSheet('breaks', breaksHTML());
};
// Steps of 5 seconds up to a minute, then 15. The rest starts from the one the exercise in hand uses.
actions.changeBreak = (key, dir) => {
  const { min, max, step } = BREAKS[key], now = breaks()[key] ?? ((guide?.from && exercise(guide.from)) || current() || exercises()[0]).rest_sec;
  const by = step || ((dir > 0 ? now >= 60 : now > 60) ? 15 : 5);
  breaksChanged({ [key]: Math.max(min, Math.min(max, now + dir * by)) });
};
actions.resetBreaks = () => breaksChanged(Object.fromEntries(Object.keys(BREAKS).map(key => [key, null])));
actions.toggleMe = key => { changeMe({ [key]: !state.me[key] }); app.render(); };
actions.toggleVoice = () => { hush(); actions.toggleMe('voice'); };
actions.hideDemo = id => { state.choices.hiddenDemos[id] = !state.choices.hiddenDemos[id]; save(); app.render(); };
