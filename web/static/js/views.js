// The Workout tab: today's workout, the warm-up and cool-down, follow along, and logging by hand.
import { state, sub, justDone, today } from './store.js';
import { act, button, choice, esc, plural, switchRow } from './ui.js';
import { CHECK, GEAR_ART, PLAY, PAUSE, plateArt } from './art.js';
import { demoFigure, demoHTML, phaseBars, thumb, variantName } from './demos.js';
import { breaks, coolMinutes, extraWords, fitToday, minutes, pairsSave, restAfter, stretches, twoSided, warmMinutes } from './pace.js';
import { canSpeak, mmss } from './sound.js';
import { guide, guideNow, plates, setWords, settling, share, spec, warm, warmClock, weightNow } from './follow.js';
import { allRows, after, canPair, canSwap, canTrainTogether, current, doneToday, easySet, exercises, feltOf, hasLeft, isDone, isMe, isShared, known, lifterFor, lifters, nameOf, names, newBest, nextRow, oneAtATime, other, pairOf, pairs, partnerOf, platesFor, setsOf, sharing, shortToday, targetOf, timed, together, topOf, underWay, upNext, view, workout } from './session.js';
import { clock, rest } from './timers.js';
import { offerHTML, planRowHTML } from './plan.js';
import { noteHTML } from './choices.js';
import { musclesRowHTML, weekDays } from './muscles.js';

/* ---- Words ---- */
export const avatar = p => `<span class="avatar ${isMe(p) ? 'A' : 'B'} small" aria-hidden="true">${nameOf(p)[0].toUpperCase()}</span>`;
const unitWords = ex => timed(ex) ? 'seconds' : `reps${ex.per_side ? ` each ${ex.per_side}` : ''}`;
export const specLabel = ex => `${ex.sets} × ${ex.rep_min === ex.rep_max ? ex.rep_min : `${ex.rep_min}–${ex.rep_max}`} ${unitWords(ex)}`;
// [{ weight, reps }] -> "10 kg × 12, 12, 11"
export function setsLabel(ex, sets) {
  const s = timed(ex) ? ' s' : '';
  if (ex.is_bodyweight) return sets.map(x => x.reps + s).join(', ');
  if (sets.every(x => x.weight === sets[0].weight)) return `${sets[0].weight} kg × ${sets.map(x => x.reps).join(', ')}`;
  return sets.map(x => `${x.weight} kg × ${x.reps}`).join(', ');
}
export const fromAPI = sets => sets.map(s => ({ weight: s.weight_kg ?? 0, reps: s.reps }));
export const amount = (ex, x, byWeight = !ex.is_bodyweight) => byWeight ? `${x.weight_kg} kg` : timed(ex) ? `${x.reps} seconds` : `${x.reps} reps`;

/* ---- Pieces ---- */
const gearIcon = key => `<svg viewBox="0 0 80 80" width="44" height="44" class="gear" aria-hidden="true"><rect width="80" height="80" rx="20" fill="${(GEAR_ART[key] || GEAR_ART.none)[0]}"/>${(GEAR_ART[key] || GEAR_ART.none)[1]}</svg>`;
export { gearIcon };
function needHTML(list) {
  const need = state.catalogue.equipment.filter(g => list.some(ex => ex.equipment.includes(g.id)));
  const missing = state.plan?.offer?.kind === 'equipment_removed' ? [] : state.catalogue.equipment.filter(g => list.some(ex => ex.slot.missing.includes(g.id)));
  return `
    <div class="stack" style="gap:10px"><p class="b">${need.length ? "You'll need" : 'No equipment needed'}</p>
      ${need.length ? `<ul class="gear-list">${need.map(g => `<li>${gearIcon(g.id)}${g.short_name}</li>`).join('')}</ul>` : ''}</div>
    ${missing.length ? `<p class="note">You haven't said you have: ${missing.map(g => g.short_name.toLowerCase()).join(', ')}. Swap those exercises once you start, or change your equipment in your account.</p>` : ''}`;
}
function plateHint(ex, p, weight) {
  const end = platesFor(ex, p, weight);
  return end ? `
    <div data-plates class="split" style="justify-content:flex-start">${plateArt(end)}
      <p class="sm"><b>${end.join(' + ')} kg on each end</b><br><span class="muted">${ex.one_dumbbell ? 'One dumbbell' : 'Both dumbbells the same'}</span></p></div>` : '';
}
function shareHint(ex) {
  const style = sharing(ex);
  if (!style || style === 'turns') return '';
  const first = lifterFor(ex), next = other(first);
  const text = style === 'each'
    ? `${ex.equipment.includes('dumbbells') ? 'Take one dumbbell each. ' : ''}${ex.equipment.includes('chair') ? 'With one chair, take turns set by set.' : 'Lift at the same time.'}`
    : hasLeft(ex, next) ? `${nameOf(first)} does all ${setsOf(ex, first).length} sets, then you change the plates for ${nameOf(next)}.` : `${nameOf(next)} has finished. Now it's ${nameOf(first)}'s turn.`;
  return `<p data-share class="note info b">${text}</p>`;
}
const FEELS = [['easy', 'Easy'], ['good', 'Good'], ['hard', 'Hard']];
const feelHTML = (ex, words = 'How did that feel?') => `
  <div class="stack" style="gap:8px"><p class="b" style="padding-left:4px">${words}</p>
    ${lifters().map(p => `<div class="feel">${together() ? avatar(p) : ''}${choice(`How that felt${together() ? ` for ${nameOf(p)}` : ''}`, FEELS, feltOf(ex, p), v => act('feel', ex.id, p, v))}</div>`).join('')}</div>`;

// Asked once a pair is over, about each of the two.
const feelsHTML = ex => { const two = pairOf(ex); return !two ? feelHTML(ex) : two.every(isDone) ? two.map(e => feelHTML(e, `${esc(e.name)}, how did it feel?`)).join('') : ''; };

function weekHTML() {
  const now = today(), days = weekDays();
  const goal = state.plan && state.plan.source !== 'standard' ? state.plan.workouts_a_week : 0;
  const trained = new Set([...state.history.list, ...justDone()].map(w => w.performed_on)), n = days.filter(d => trained.has(d)).length;
  return `
    <section class="stack" style="gap:10px"><div class="split base"><h3>This week</h3><p class="sm muted">${goal && n <= goal ? `Trained on ${n} of ${goal} days` : n ? `Trained on ${plural(n, 'day')}` : 'No workout yet'}</p></div>
      <ul class="week-dots">${days.map((d, i) => `<li class="${d === now ? 'today' : ''}"><span class="disc ${trained.has(d) ? 'on' : ''}"></span>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}<span class="sr">${trained.has(d) ? 'trained' : 'no workout'}</span></li>`).join('')}</ul>${musclesRowHTML()}</section>`;
}
// Who trains and how you share the dumbbells.
// Nobody can ask your partner on this phone, so after a break they start lighter by themselves.
const lighterHTML = () => state.training[workout().mode]?.people.filter(p => p.starts_lighter).map(p => `<p class="note info">${esc(p.name)} has had a break, so they start a bit lighter. You can still change the weight.</p>`).join('') || '';
function setupHTML(list) {
  if (!state.partner) return '';
  const them = esc(state.partner.name), both = state.choices.together && canTrainTogether();
  return `
    <section class="slab"><h3>Who is training?</h3>
      ${canTrainTogether() ? choice('Who is training', [[false, 'Solo'], [true, 'Together']], both, v => act('setTogether', v)) : `<p class="muted">Just you. To log for ${them} on this phone, they need to allow it on their account.</p>`}
      ${both && !together() ? `<p class="note">Go online once to get ${them}'s weights.</p>` : ''}
      ${together() ? `${lighterHTML()}
        ${choice('Dumbbells', [['shared', 'Share one pair'], ['separate', 'A pair each']], state.choices.sharing, v => act('setSharing', v))}
        ${isShared() && state.gear.plates ? '<p class="sm muted">Lifts with one dumbbell: take one each. Lifts with two: one of you finishes, then you change the plates once.</p>' : ''}
        ${state.me.follow_along ? '' : isShared()
          ? list.some(ex => sharing(ex) === 'turns') ? choice('Work time', [[40, '40 s turns'], [45, '45 s turns']], state.choices.turnSec, v => act('setTurnSec', v)) : ''
          : choice('Timer', [['rest', 'Rest timer'], ['interval', '40 s on, 20 s off']], state.choices.timer, v => act('setTimer', v))}` : ''}
    </section>`;
}
// The workouts are made for whoever starts them, so some of it can be too hard for the other person.
function tooHardHTML(list) {
  const hard = list.filter(ex => ex.slot.too_hard?.length && ex.id === ex.slot.was);
  if (!hard.length) return '';
  const them = names(hard[0].slot.too_hard);
  return `
    <section class="slab"><div><h3>Harder than ${them} is used to</h3><p class="muted" style="margin-top:4px">Swap ${hard.length > 1 ? 'these' : 'this'} for something easier today, or start as it is.</p></div>
      <div class="rule">${hard.map(ex => `<div class="split" style="min-height:52px"><span class="b">${esc(ex.name)}</span>${canSwap(ex) ? `<button type="button" ${act('openSwap', ex.id)} aria-label="Swap ${esc(ex.name)}" class="link">Swap</button>` : ''}</div>`).join('')}</div></section>`;
}
// At the heaviest weight, or the most reps, the next step is a harder exercise. One at a time, and only if they want it.
function harderHTML(list) {
  const ex = list.find(e => e.slot.harder && e.id === e.slot.was && !list.some(x => x.id === e.slot.harder) && state.choices.kept[e.id] !== topOf(e));
  if (!ex) return '';
  const next = esc(known(ex.slot.harder).name), reps = targetOf(ex, state.me.id).target.target_reps;
  return `
    <section class="slab"><div><h3>Ready for something harder?</h3><p class="muted" style="margin-top:4px">${ex.is_bodyweight ? `You've reached ${amount(ex, { reps })} on` : "You're at your heaviest weight for"} ${esc(ex.name)}. ${next} is the next step up.</p></div>
      <div class="split" style="justify-content:flex-start;gap:12px">${thumb(ex.slot.harder)}<button type="button" ${act('watchHarder', ex.id)} class="link">Watch the demo</button></div>
      <div class="pair">${button('Not now', act('keepExercise', ex.id), 'quiet')}${button('Try it', act('tryHarder', ex.id))}</div></section>`;
}
// Something about the whole app that needs a tap.
function alertsHTML() {
  if (sub.signedOut) return `<div class="note stack" style="gap:12px"><p class="b">Sign in again to sync. Your sets are safe on this phone.</p>${button('Sign in', act('openSignIn'))}</div>`;
  if (sub.full) return `<p class="note b">This phone's storage is full, so new sets may not be kept. Stay online until this goes away.</p>`;
  const refused = Object.entries(state.outbox).find(([, x]) => x.refused);
  if (refused) return `<div class="note stack" style="gap:12px"><p><b>One workout couldn't be saved to your account.</b> ${esc(refused[1].refused)}</p><div class="pair">${button('Try again', act('retrySend', refused[0]), 'light')}${button('Remove it', act('dropSend', refused[0]), 'light')}</div></div>`;
  const offer = state.training.solo.break_offer;
  if (offer && !underWay() && !doneToday()) return `
    <div class="note stack" style="gap:12px"><p><b>Welcome back.</b> It has been ${plural(offer.days_away, 'day')}. Start ${offer.percent_lighter}% lighter for now?</p>
      <div class="pair">${button('Keep my weights', act('answerBreak', false), 'light')}${button('Start lighter', act('answerBreak', true))}</div></div>`;
  return underWay() ? '' : offerHTML();
}

/* ---- Lists ---- */
// Shows that tapping a row plays the exercise.
export const watchMark = `<span class="watch-mark">${PLAY}<span class="sr">Watch the demo</span></span>`;
function rowHTML(ex, now) {
  const rows = lifters().flatMap(p => setsOf(ex, p)), done = rows.filter(r => r.done).length, all = done === rows.length;
  return `
    <button type="button" ${act(underWay() ? 'openExercise' : 'watchExercise', ex.id)} ${now ? 'aria-current="true"' : ''} class="ex-row">
      ${thumb(ex.id)}<span class="grow"><span class="b">${esc(ex.name)}</span><br><span class="sm muted">${specLabel(ex)}</span></span>
      ${underWay() ? `<span class="state tab">${all ? `<span class="sr">Done</span>${CHECK}` : done ? `${done} of ${rows.length}` : ''}</span>` : watchMark}</button>`;
}
// Two that go back to back share a label.
function rowsHTML(list, row, wrap = x => x) {
  const twos = pairs();
  return list.map(ex => {
    const two = twos.find(t => t.some(e => e.id === ex.id));
    return !two ? wrap(row(ex)) : two[0].id === ex.id ? wrap(`<div class="two"><p class="sm b">Back to back</p>${two.map(row).join('')}</div>`) : '';
  }).join('');
}
const progress = () => { const rows = allRows(); return [rows.filter(r => r.done).length, rows.length]; };
function listHTML() {
  const [done, all] = progress(), now = current()?.id;
  return `
    <section class="slab list"><div class="list-h stack" style="gap:9px;padding-bottom:12px">
      <div class="split base"><h3>${esc(workout().name)}</h3><p class="sm b tab" style="flex:none">${done} of ${all} sets</p></div>
      <div class="meter"><i style="width:${done / all * 100}%"></i></div></div>
      <div class="rule">${rowsHTML(exercises(), ex => rowHTML(ex, ex.id === now))}</div></section>`;
}
function finishHTML() {
  const [done, all] = progress();
  return done ? `<button type="button" data-finish ${act('finishWorkout')} class="btn big ${done === all ? 'gold' : ''}">Finish workout</button>` : '';
}
// The other two ways out of a workout.
const againHTML = () => `<div class="pair">${button('Start again', act('restartWorkout'), 'quiet-page')}${button('Leave workout', act('leaveWorkout'), 'quiet-page')}</div>`;

/* ---- The open exercise ---- */
const stepper = (label, value, less, more, what) => `
  <div class="step"><p class="sm b">${label}</p><div class="step-ctl">
    <button type="button" ${less} aria-label="Less ${what}">−</button><span class="v fig tab ${String(value).length > 5 ? 'long' : ''}">${value}</span><button type="button" ${more} aria-label="More ${what}">+</button></div></div>`;
function setListHTML(ex, p) {
  const rows = setsOf(ex, p), active = nextRow(ex, p), best = newBest(ex, p);
  return rows.map((row, i) => {
    const value = setsLabel(ex, [row]);
    if (row.done) return `<button type="button" ${act('undoSet', ex.id, i, p)} aria-label="Set ${i + 1} done, ${value}. Tap to change it" class="set-row done"><span class="set-n">${CHECK}</span><span class="b tab">${value}</span>${row === best ? '<span class="tag">New best</span>' : '<span class="sm muted">Change</span>'}</button>`;
    if (i !== active) return `<div class="set-row muted"><span class="set-n">${i + 1}</span><span class="tab">${value}</span></div>`;
    const step = (label, field, what) => stepper(label, row[field], act('adjustSet', ex.id, i, field, -1, p), act('adjustSet', ex.id, i, field, 1, p), what);
    return `
      <div data-active-set="${p}" class="active-set"><div class="${ex.is_bodyweight ? '' : 'pair'}">
        ${ex.is_bodyweight ? '' : step('Weight, kg', 'weight', 'weight')}${step(timed(ex) ? 'Seconds' : ex.per_side ? `Reps per ${ex.per_side}` : 'Reps', 'reps', timed(ex) ? 'time' : 'reps')}</div>
        ${i === 0 || rows[i - 1].weight !== row.weight ? plateHint(ex, p, row.weight) : ''}</div>`;
  }).join('');
}
function targetNote(ex, p) {
  if (!isMe(p) || setsOf(ex, p).some(r => r.done)) return '';
  const { easier_offer: easier, increase, target_reps, sets } = targetOf(ex, p).target;
  if (easier) return `
    <div class="note stack" style="gap:12px">
      <p class="b">${easier.after_one_workout ? 'Last time was hard and you fell short of the target.' : 'You fell short of the target two workouts running.'} Try ${amount(ex, easier.to)} for now?</p>
      <div class="pair">${button(`Keep ${ex.is_bodyweight ? amount(ex, { reps: target_reps }) : `${sets[0].weight_kg} kg`}`, act('answerEasier', ex.id, false), 'light')}${button(`Use ${amount(ex, easier.to)}`, act('answerEasier', ex.id, true))}</div></div>`;
  if (!increase) return '';
  const byWeight = increase.from.some(x => x.weight_kg !== increase.to.weight_kg);
  return `
    <div class="note good split" style="padding-block:2px"><p>Up from ${amount(ex, { weight_kg: Math.min(...increase.from.map(x => x.weight_kg)), reps: Math.min(...increase.from.map(x => x.reps)) }, byWeight)}</p>
      <button type="button" ${act('undoIncrease', ex.id)} aria-label="Undo the increase for ${esc(ex.name)}" class="link">Undo</button></div>`;
}
function panelHTML(ex, p) {
  const last = targetOf(ex, p).target.last_time, easy = easySet(ex, p);
  return `
    <section class="stack" style="gap:8px">
      <div class="split" style="min-height:34px">${together() ? `<h3 class="person">${avatar(p)}${nameOf(p)}</h3>` : '<h3>Your sets</h3>'}
        <p class="sm muted" style="text-align:right">${last ? `Last time: ${setsLabel(ex, fromAPI(last.sets))}` : isMe(p) || state.partner?.shares?.workouts ? 'First time' : ''}</p></div>
      ${targetNote(ex, p)}${easy ? `<p class="note info"><b>Easy set first:</b> ${easy.reps} reps at ${easy.weight_kg} kg. It isn't counted.</p>` : ''}
      <div>${setListHTML(ex, p)}</div></section>`;
}
// The person waiting shows as one line. Tap it to hand over the turn.
function waitingHTML(ex, p) {
  const i = nextRow(ex, p);
  return `<button type="button" ${act('giveTurn', p)} class="slab-link waiting"><span class="person b">${avatar(p)}${nameOf(p)}</span><span class="sm muted" style="text-align:right">${i < 0 ? 'All sets done' : `Set ${i + 1} next: ${setsLabel(ex, [setsOf(ex, p)[i]])}`}</span></button>`;
}
function clockHTML(ex) {
  if (!together() || isDone(ex) || (isShared() ? sharing(ex) !== 'turns' : state.choices.timer !== 'interval')) return '';
  const p = workout().turn, up = after(ex, p), next = setsOf(ex, up).find(r => !r.done);
  let title = 'Both lifting', words = '40 s work, 20 s rest';
  if (isShared()) {
    title = clock.phase === 'work' ? `${nameOf(p)} lifting` : clock.passed ? `${nameOf(p)}, get ready` : `Log your set, ${nameOf(p)}`;
    words = up === p || ex.is_bodyweight || !next ? `${state.choices.turnSec} s work, ${breaks().swap} s swap` : `${nameOf(up)} next: load ${next.weight} kg`;
    const mine = setsOf(ex, p).find(r => !r.done);
    if (clock.phase === 'swap' && clock.passed && !ex.is_bodyweight && mine) words = `Load ${mine.weight} kg`;
  }
  return `
    <div class="hero on-dark stack clock">
      <div class="split"><div class="grow"><p class="b" style="font-size:1.0625rem">${title}</p><p class="sm muted">${words}</p></div>
        <div style="text-align:right"><p id="clock-sec" class="fig tab" style="font-size:2.25rem">${mmss(clock.sec)}</p><p class="sm b" style="color:var(--plantain)">${{ work: 'Work', swap: 'Swap weights', rest: 'Rest' }[clock.phase]}</p></div></div>
      <div class="dock-btns"><button type="button" ${act('toggleClock')} class="btn gold">${clock.on ? 'Pause' : 'Start'}</button><button type="button" ${act('resetClock')} class="chip dark">Reset</button>${isShared() ? `<button type="button" ${act('giveTurn', other(p))} class="chip dark">Swap turn</button>` : ''}</div></div>`;
}
// Back and forward through a list of exercises.
export function stepArrows(list, at, go, id) {
  const arrow = (to, word, d) => `<button type="button" id="${id}-${word.toLowerCase()}" ${list[to] ? go(to) : 'disabled'} aria-label="${word} exercise${list[to] ? `, ${esc(list[to].name)}` : ''}"><svg fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
  return `<div class="step-ex">${arrow(at - 1, 'Previous', 'M15 5l-7 7 7 7')}${arrow(at + 1, 'Next', 'M9 5l7 7-7 7')}</div>`;
}
function openHTML(ex) {
  const list = exercises(), at = list.findIndex(e => e.id === ex.id), hidden = state.choices.hiddenDemos[ex.id], planned = ex.slot.planned_id;
  const waiting = oneAtATime(ex) ? other(lifterFor(ex)) : null, mate = partnerOf(ex);
  return `
    <section data-exercise class="stage"><div class="stage-head" ${hidden ? 'style="padding-bottom:20px"' : ''}>
      <div class="split"><p class="sm b">Exercise ${at + 1} of ${list.length}</p>${stepArrows(list, at, to => act('openExercise', list[to].id), 'step')}</div>
      <h2>${esc(ex.name)}</h2><p>${specLabel(ex)}, ${restAfter(ex)} s rest${mate ? ` after both. Back to back with ${esc(mate.name)}` : ''}${planned === ex.id ? '' : `. Swapped in for ${esc(known(planned).name)}`}</p>
      <div class="chips">${isDone(ex) ? '' : `<button type="button" ${act('startGuide')} class="chip stage-chip">Follow along</button>`}
        ${canSwap(ex) ? `<button type="button" ${act('openSwap', ex.id)} class="chip stage-chip">Swap exercise</button>` : ''}
        <button type="button" ${act('hideDemo', ex.id)} class="chip stage-chip">${hidden ? 'Show demo' : 'Hide demo'}</button></div></div>
      ${hidden ? '' : demoHTML(ex.id)}</section>
    <section class="slab" style="gap:18px">${noteHTML(ex.id)}<p class="muted">${esc(ex.tip)}</p>${shareHint(ex)}${clockHTML(ex)}
      <div class="stack people-sets" style="--gap:18px">${lifters().filter(p => p !== waiting).map(p => panelHTML(ex, p)).join('')}</div>
      ${waiting ? waitingHTML(ex, waiting) : ''}</section>`;
}

/* ---- Follow along ---- */
function warmHTML() {
  const { cool, steps, i } = warm, now = steps[i], word = cool ? 'Cool-down' : 'Warm-up';
  const list = steps.filter(m => m.turn !== 2), on = now.at ?? i; // both sides of a stretch share a row
  return `
    <div class="cols">
      <section data-warm class="stage ${now.turn === 2 ? 'flip' : ''}" data-demo="${now.move}"><div class="stage-head"><p class="sm b">${word} ${on + 1} of ${list.length}${now.turn ? `, ${now.turn === 2 ? 'other' : 'first'} ${now.per_side}` : ''}</p><h2>${esc(now.name)}</h2><p>${esc(now.tip)}</p></div>${demoFigure(now.move)}<div class="stage-foot" style="min-height:20px"></div></section>
      <div class="stack"><section class="slab list"><h3 class="list-h">${word}</h3><ul>${list.map((m, n) => `<li class="warm-row ${n === on ? 'now' : n < on ? 'done' : ''}" ${n === on ? 'aria-current="step"' : ''}><span class="n">${n < on ? CHECK : n + 1}</span><span class="grow">${esc(m.name)}</span><span class="sm muted tab">${m.seconds} s${m.per_side ? ` each ${m.per_side}` : ''}</span></li>`).join('')}</ul>
        ${cool ? '<p class="note info" style="margin:12px">Breathe slowly. Go as far as a gentle pull, and ease off if it hurts.</p>' : ''}</section>
      ${cool ? '' : againHTML()}</div></div>`;
}
function warmDockHTML() {
  const { cool, steps, i } = warm, word = cool ? 'cool-down' : 'warm-up', next = steps[i + 1];
  const words = !cool ? next ? 'Next move' : 'Start lifting' : !next ? 'Finish' : next.turn === 2 ? `Other ${next.per_side}` : 'Next stretch';
  return `
    <div class="rest-ctl"><p id="warm-left" role="timer" aria-label="Time left" class="fig tab warm-left">${warmClock()}</p><p class="sm b grow mist">${warm.paused ? 'Paused' : warm.ready ? 'Get ready' : cool ? 'Hold' : ''}</p><button type="button" ${act('pauseWarmUp')} aria-label="${warm.paused ? 'Carry on' : 'Pause'} the ${word}">${warm.paused ? PLAY : PAUSE}</button></div>
    <div class="dock-btns">${button(`Skip ${word}`, act('endWarmUp'), 'big light')}${button(words, act('nextWarmUp'), 'big gold')}</div>`;
}
// On the page after a workout, for as long as its cool-down hasn't been done.
function coolHTML(done) {
  const list = stretches(done);
  return !list.length || state.choices.cooled === done.id ? '' : `
    <section class="slab"><div><h2>Cool down</h2><p class="muted" style="margin-top:4px">${plural(list.length, 'stretch', 'stretches')} for the muscles you just trained, about ${coolMinutes(done)} min.</p></div>
      ${button('Start cool-down', act('startCoolDown'), 'quiet')}</section>`;
}
const endCard = `<section class="hero on-dark stack"><div><h2 class="xl">That's every set</h2>`;
function guideHTML() {
  if (guide.stage === 'end') return `
    <div class="cols">${endCard}<p class="muted" style="margin-top:4px">It saves by itself${state.me.cool_down && stretches().length ? ', then the cool-down starts' : ''}. Answering below is optional and starts the wait again.</p></div></section>
      <div class="stack side-sticky">${exercises().map(e => `<section class="slab"><h3>${esc(e.name)}</h3>${feelHTML(e)}</section>`).join('')}${againHTML()}</div></div>`;
  const { stage, who, easy, last } = guide, list = exercises(), ex = list.find(e => e.id === guide.exId), now = guideNow(), resting = stage === 'break';
  const lastEx = last && list.find(e => e.id === last.exId), words = spec();
  const side = !resting && twoSided(ex) ? guide.side ? `, other ${ex.per_side}` : `, first ${ex.per_side}` : '';
  const load = resting && guide.change && settling() ? who.map(x => `<div>${who.length > 1 ? `<p class="sm b">${nameOf(x.p)}</p>` : ''}${plates(x) ? plateHint(ex, x.p, weightNow(x)) : ''}</div>`).join('') : '';
  return `
    <div class="cols"><div class="stack">
      <section class="stage led ${guide.side ? 'flip' : ''}" data-guide data-demo="${ex.id}">
        <div class="stage-head"><div class="grow stack" style="gap:6px"><p class="sm b">${resting && last ? 'Next: exercise' : 'Exercise'} ${list.indexOf(ex) + 1} of ${list.length}, ${setWords()}</p>
          <h2>${esc(variantName(ex.id) || ex.name)}</h2><p>${together() && !words.includes(nameOf(who[0].p)) ? `<b>${names(who.map(x => x.p))}:</b> ` : ''}${words}${side}</p></div>
          <div class="led-count"><p id="guide-big" role="timer" class="fig tab">${now.big}</p><p id="guide-small" class="sm b">${now.small}</p>${stage === 'lift' ? '' : `<button type="button" ${act('openBreaks')} class="link" aria-label="Change the countdown times">Change</button>`}</div></div>
        ${load ? `<div class="load-now">${load}</div>` : ''}${demoFigure(ex.id)}
        <div class="stage-foot">${phaseBars(ex.id)}${canSpeak ? `<button type="button" ${act('toggleVoice')} aria-pressed="${state.me.voice}" class="chip stage-chip">Voice ${state.me.voice ? 'on' : 'off'}</button>` : ''}</div></section>
      <section class="slab">${easy ? '<p class="note info">A light set to warm up. It isn\'t counted.</p>' : ''}
        ${resting && lastEx && !last.easy ? last.who.map(({ p, i }) => {
          const row = setsOf(lastEx, p)[i];
          return row?.done ? `<div class="split fix"><p class="grow"><b>${together() ? `${nameOf(p)}'s last set` : 'Last set'}:</b> ${setsLabel(lastEx, [row])}${lastEx.is_bodyweight && !timed(lastEx) ? ' reps' : ''}<br><span class="sm muted">Change it if you did fewer or more.</span></p><button type="button" ${act('fixLast', p, -1)} aria-label="Fewer">−</button><button type="button" ${act('fixLast', p, 1)} aria-label="More">+</button></div>` : '';
        }).join('') : ''}
        ${resting && lastEx && !last.easy && isDone(lastEx) ? feelsHTML(lastEx) : ''}${resting ? shareHint(ex) : ''}${noteHTML(ex.id)}<p class="muted">${esc(ex.tip)}</p></section></div>
      <div class="stack side-sticky">${listHTML()}${finishHTML()}${againHTML()}</div></div>`;
}

/* ---- The tab ---- */
function doneHTML(done) {
  const sets = done.exercises.reduce((n, e) => n + e.sets.length, 0), next = exercises(), bests = done.new_bests.length;
  const slots = state.training.solo.workouts.find(w => w.label === done.label).exercises.flatMap(s => [s, ...s.alternatives]);
  // What went up because of this workout. The API works it out, so it shows once the workout has synced.
  const ups = state.done ? [] : done.exercises.map(e => [known(e.exercise_id), slots.find(s => s.exercise_id === e.exercise_id)?.targets[0].target]).filter(([, t]) => t?.increase && t.last_time?.workout_id === done.id);
  return `
    <section class="hero on-dark stack"><div><h2 class="xl">Done for today</h2><p class="muted" style="margin-top:4px">${esc(done.name)}, ${plural(sets, 'set')}${bests ? ` and ${plural(bests, 'new best')}` : ''}.</p></div>
      ${ups.length ? `<div><h3>Going up next time you do this workout</h3><ul style="margin-top:6px">${ups.map(([ex, { increase: { from, to } }]) => `<li class="split up"><span>${esc(ex.name)}</span><span class="fig">${amount(ex, to, from.some(x => x.weight_kg !== to.weight_kg))}</span></li>`).join('')}</ul></div>` : ''}
      ${state.done ? `<p class="sm mist">${sub.online && !sub.signedOut ? 'Working out your next weights.' : 'Saved on this phone. Your next weights are worked out when it syncs.'}</p>` : ''}</section>
    ${coolHTML(done)}
    <section class="slab"><div><p class="sm b muted">Next workout</p><h2 style="margin-top:2px">${esc(workout().name)}</h2>
        <p class="muted" style="margin-top:4px">About ${minutes()} min. A rest day first helps you recover, and it will be here when you're ready.</p></div>
      <div class="thumbs">${next.map(ex => thumb(ex.id)).join('')}</div>${needHTML(next)}${button('Change exercises', act('changeWorkouts'), 'quiet')}${button('Train again today', act('startAnother'), 'quiet')}</section>`;
}
// For a day with little time: do less of this workout, just this once.
function timeHTML(lengths) {
  if (!lengths.length) return '';
  const short = workout().way ? shortToday() : 0;
  return `<div class="time-today"><p class="b">Time today</p>${choice('Time today', [[0, 'All of it'], ...lengths.map(n => [n, `${n} min`])], short, v => act('setShort', v))}
    ${short ? '<p class="sm">The main exercises stay. What you skip today keeps its weights for next time.</p>' : ''}</div>`;
}
// Shown when this workout has two that go together, or when it is already on.
function pairSwitch() {
  const on = !!state.me.pair_exercises, some = canPair().length;
  return !some && !on ? '' : switchRow('Pair exercises', some ? `Two back to back, then rest. About ${Math.max(1, pairsSave())} min shorter, but it feels harder` : 'Nothing in this workout fits together today', on, act('toggleMe', 'pair_exercises'));
}
function readyHTML() {
  const lengths = fitToday(), all = workout().slots.length;
  const list = exercises(), other = state.training[workout().mode].workouts.find(w => w.label !== workout().label);
  return `
    <div class="cols"><section class="stage" data-demo="${list[0].id}"><div class="stage-head">
        <div class="split"><p class="b">Today's workout</p><button type="button" ${act('switchWorkout', other.label)} aria-label="Do ${esc(other.name)} instead" class="chip stage-chip">Switch</button></div>
        <h2 class="today">${esc(workout().name)}</h2><p>${list.length < all ? `${list.length} of ${plural(all, 'exercise')}` : plural(list.length, 'exercise')}, about ${minutes()} min${together() ? ' together' : ''}${extraWords()}</p></div>
      ${demoFigure(list[0].id)}
      <div class="stage-foot ready">${timeHTML(lengths)}${button('Start workout', act('startWorkout'), 'big')}
        ${switchRow(`${warmMinutes()}-minute warm-up first`, '', state.me.warm_up, act('toggleMe', 'warm_up'))}
        ${stretches().length ? switchRow(`${coolMinutes()}-minute cool-down after`, 'Stretches for the muscles you trained', !!state.me.cool_down, act('toggleMe', 'cool_down')) : ''}
        ${switchRow('Follow along, hands-free', 'Counts your reps, times your rests and moves on by itself', state.me.follow_along, act('toggleMe', 'follow_along'))}
        ${pairSwitch()}
        <button type="button" ${act('openBreaks')} class="opt"><span class="grow"><span class="b">Countdown times</span><br><span class="sm">${breaks().rest === null ? 'Each exercise has its own rest' : `${breaks().rest} s rest after each set`}</span></span><span class="link">Change</span></button></div></section>
      <div class="stack">${weekHTML()}${setupHTML(list)}${tooHardHTML(list)}${harderHTML(list)}<section class="slab">${needHTML(list)}</section>${planRowHTML()}</div></div>
    <section class="stack" style="gap:10px"><div class="split"><h2>What you'll do</h2><button type="button" ${act('changeWorkouts')} class="link">Change exercises</button></div><div class="cards">${rowsHTML(list, ex => rowHTML(ex), html => `<div class="slab list small">${html}</div>`)}</div></section>`;
}
function liftHTML() {
  const now = current(), started = allRows().some(r => r.done);
  const who = together() ? `Together, ${isShared() ? 'sharing one pair' : 'a pair each'}` : 'Training solo';
  const setup = !state.partner ? '' : started ? `<p class="sm muted" style="padding-left:4px">${who}</p>` : view.setup ? setupHTML(exercises())
    : `<button type="button" ${act('openSetup')} class="slab-link"><span class="b">${who}</span><span class="b" style="color:var(--blue)">Change</span></button>`;
  return `
    <div class="cols"><div class="stack">${now ? openHTML(now) : `${endCard}<p class="muted" style="margin-top:4px">Save it to add this workout to your history.</p></div>${finishHTML()}</section>`}</div>
      <div class="stack side-sticky">${listHTML()}${now ? finishHTML() : ''}${againHTML()}${setup}</div></div>`;
}
export function workoutHTML() {
  if (!state.training.solo || !state.catalogue || !state.gear) return `<section class="slab"><p>${sub.online ? 'Getting your workouts.' : 'Go online once to get your workouts. After that, they work without a connection.'}</p>${sub.online ? '' : button('Try again', act('tryAgain'), 'soft')}</section>`;
  const done = doneToday(), top = alertsHTML();
  if (warm?.cool) return top + warmHTML();
  if (!underWay()) return top + (done && !view.again ? `<div class="cols"><div class="stack">${doneHTML(done)}</div><div class="stack">${weekHTML()}</div></div>` : readyHTML());
  return top + (warm ? warmHTML() : guide ? guideHTML() : liftHTML());
}

/* ---- The bar at the bottom ---- It always offers the next step: set done, start the next set, next exercise, finish. */
export function dockHTML(here) {
  if (warm && here) return warmDockHTML();
  if (guide && here) {
    const { stage, paused } = guide, plain = stage === 'lift' && !paused;
    const [left, right] = paused ? [['guideByHand', 'Do it by hand'], ['pauseGuide', 'Carry on']] : stage === 'end' ? [['guideByHand', 'Fix a set'], ['guideNext', 'Save now']]
      : stage === 'lift' ? [['guideByHand', 'Do it by hand'], ['guideNext', 'End this set']] : [['guideLonger', '15 s more'], ['guideNext', 'Start now']];
    return `
      <div class="rest-ctl"><p id="guide-word" class="fig grow guide-word">${guideNow().word}</p>${stage === 'end' ? '' : `<button type="button" ${act('pauseGuide')} aria-label="${paused ? 'Carry on' : 'Pause'}">${paused ? PLAY : PAUSE}</button>`}</div>
      <div class="rest-track"><div id="guide-bar" style="width:${share()}%"></div></div>
      <div class="dock-btns">${button(left[1], act(left[0]), 'big light')}${button(right[1], act(right[0]), `big ${plain ? 'light' : 'gold'}`)}</div>`;
  }
  const ex = here && underWay() ? current() : null;
  if (!ex) return !here && (rest.on || warm || guide) ? `<div class="dock-btns">${button('Back to workout', act('openTab', 'workout'), 'light')}</div>` : '';
  const people = (oneAtATime(ex) ? [lifterFor(ex)] : lifters()).filter(p => hasLeft(ex, p)), up = upNext(ex), one = people.length === 1;
  const big = people.map(p => {
    const i = nextRow(ex, p), resting = rest.on && rest.who.has(p), row = setsOf(ex, p)[i];
    return `<button type="button" ${resting ? act('startSet', p) : act('logSet', ex.id, i, p)} class="btn big ${resting ? 'light' : 'gold'}">${together() ? avatar(p) : ''}<span>${together() ? `<span class="sr">${nameOf(p)}: </span>` : ''}${resting ? `Start set ${i + 1}` : `Set ${i + 1} done`}<small>${setsLabel(ex, [row])}${ex.is_bodyweight && !timed(ex) ? ' reps' : ''}</small></span></button>`;
  });
  if (!people.length) big.push(up ? `<button type="button" ${act('nextExercise', up.id)} class="btn big gold"><span>Next exercise<small>${esc(up.name)}</small></span></button>` : button('Finish workout', act('finishWorkout'), 'big gold'));
  const line = one ? `${together() ? `${nameOf(people[0])}, set` : 'Set'} ${nextRow(ex, people[0]) + 1} of ${setsOf(ex, people[0]).length}` : 'Tap when done';
  return `${people.length && !rest.on ? `<div class="split"><p class="sm b">${line}</p><button type="button" ${act('showSet')} class="link">Change ${ex.is_bodyweight ? timed(ex) ? 'time' : 'reps' : 'weight or reps'}</button></div>` : ''}${people.length ? '' : feelsHTML(ex)}<div class="dock-btns">${big.join('')}</div>`;
}
