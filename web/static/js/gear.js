// Your equipment: what you own, and the weights you can load. It opens over your account and over the plan.
import { call, why } from './api.js';
import { state, saveCopies } from './store.js';
import { sync } from './sync.js';
import { $, act, actions, button, choice, closeSheet, esc, openSheet, sheetCount, toast } from './ui.js';
import { gearIcon } from './views.js';
import { offerNow } from './plan.js';
import { app } from './hub.js';

let gear = null; // what is being changed: { items, kind: 'any' | 'fixed' | 'plates', fixed, bells, bar, ends, plates: [{ kg, n }] }
const redraws = [];
export const onGear = fn => redraws.push(fn); // the sheets that show what you have

export function gearRowHTML(more = '') {
  if (!state.gear || !state.catalogue) return '';
  const own = state.catalogue.equipment.filter(e => state.gear.items.includes(e.id));
  return `
    <section class="slab"><div class="split"><h3>Your equipment</h3><button type="button" ${act('openGear')} aria-label="Change your equipment" class="link">Change</button></div>
      ${own.length ? `<ul class="gear-list">${own.map(e => `<li>${gearIcon(e.id)}${esc(e.short_name)}</li>`).join('')}</ul>` : '<p class="muted">None, so your workouts use body weight only.</p>'}${more}</section>`;
}
actions.openGear = () => {
  startGear();
  openSheet('gear', { title: 'Your equipment', close: 'Cancel', pop: true, body: `<section class="slab" id="gear-box">${gearHTML()}</section>` });
};
// In the first steps of a new account it is part of the page, and Continue saves it.
export function setupGearHTML() {
  if (gear?.setup !== state.me.id) { startGear(); gear.setup = state.me.id; }
  return `<section class="slab" id="gear-box">${gearHTML()}</section>`;
}
function startGear() {
  const g = state.gear;
  gear = {
    items: [...g.items], kind: g.plates ? 'plates' : g.dumbbell_weights_kg.length ? 'fixed' : 'any', fixed: g.plates ? '' : g.dumbbell_weights_kg.join(', '), bells: g.kettlebell_weights_kg.join(', '),
    bar: g.plates?.bar_kg ?? '', ends: g.plates?.max_per_end ?? 4, plates: g.plates?.plates.map(p => ({ kg: p.plate_kg, n: p.quantity })) || [{ kg: '', n: '' }]
  };
}
const gearHTML = () => `
  <p class="sm muted">Workouts, weights and swaps only use what you have. Tick nothing to train with body weight.</p>
  <div class="rule">${state.catalogue.equipment.map(e => `<button type="button" role="checkbox" aria-checked="${gear.items.includes(e.id)}" ${act('gearItem', e.id)} class="opt">${gearIcon(e.id)}<span class="grow b">${esc(e.name)}</span><span class="tick">${gear.items.includes(e.id) ? '<svg fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' : ''}</span></button>`).join('')}</div>
  ${gear.items.includes('dumbbells') ? `
    <div class="stack" style="gap:10px"><p class="b">Your dumbbells</p>${choice('Your dumbbells', [['plates', 'Bars with plates'], ['fixed', 'Set weights'], ['any', 'Not sure']], gear.kind, v => act('gearKind', v))}
      ${gear.kind === 'any' ? '<p class="sm muted">Weights go up in steps of 0.5 kg.</p>' : ''}
      ${gear.kind === 'fixed' ? `<label class="field-l">Weights of one dumbbell, in kg<input id="gear-fixed" data-oninput="typeGear" value="${esc(gear.fixed)}" inputmode="decimal" placeholder="5, 7.5, 10" autocomplete="off" class="input" /></label>` : ''}
      ${gear.kind === 'plates' ? `
        <div class="pair"><label class="field-l">One bar with collars, kg<input id="gear-bar" data-oninput="typeGear" value="${esc(gear.bar)}" type="number" inputmode="decimal" step="any" min="0" class="input" /></label>
          <label class="field-l">Most plates on one end<input id="gear-ends" data-oninput="typeGear" value="${esc(gear.ends)}" type="number" inputmode="numeric" min="1" max="8" class="input" /></label></div>
        <p class="sm muted">Count the plates for both dumbbells together.</p>
        <div class="stack" style="gap:8px"><div class="past-set two sm muted" aria-hidden="true"><span>Plate, kg</span><span>How many</span></div>
          ${gear.plates.map((p, i) => `<div class="past-set two"><input id="gear-kg-${i}" data-oninput="typeGear" value="${esc(p.kg)}" type="number" inputmode="decimal" step="any" min="0" aria-label="Plate size ${i + 1}, kg" class="input" /><input id="gear-n-${i}" data-oninput="typeGear" value="${esc(p.n)}" type="number" inputmode="numeric" min="1" aria-label="How many plates of size ${i + 1}" class="input" /><button type="button" ${act('gearDropPlate', i)} aria-label="Remove plate size ${i + 1}">×</button></div>`).join('')}</div>
        ${button('Add a plate size', act('gearAddPlate'), 'quiet')}` : ''}</div>` : ''}
  ${gear.items.includes('kettlebell') ? `<label class="field-l">Kettlebell weights, in kg<input id="gear-bells" data-oninput="typeGear" value="${esc(gear.bells)}" inputmode="decimal" placeholder="8, 12, 16" autocomplete="off" class="input" /></label>` : ''}
  <p id="gear-error" role="alert" class="err"></p>${gear.setup ? '' : button('Save equipment', act('saveGear'))}`;
const redrawGear = () => { const box = $('gear-box'); box.innerHTML = gearHTML(); };
const focusAgain = (name, value) => [...$('gear-box').querySelectorAll('[data-do]')].find(b => b.dataset.do === name && b.dataset.args === JSON.stringify([value]))?.focus({ preventScroll: true });
actions.gearItem = id => { gear.items = gear.items.includes(id) ? gear.items.filter(x => x !== id) : [...gear.items, id]; redrawGear(); focusAgain('gearItem', id); };
actions.gearKind = kind => { gear.kind = kind; redrawGear(); focusAgain('gearKind', kind); };
actions.gearAddPlate = () => { gear.plates.push({ kg: '', n: '' }); redrawGear(); $(`gear-kg-${gear.plates.length - 1}`).focus(); };
actions.gearDropPlate = i => { gear.plates.splice(i, 1); if (!gear.plates.length) gear.plates.push({ kg: '', n: '' }); redrawGear(); $('gear-kg-0').focus(); };
actions.typeGear = el => {
  const [, key, i] = el.id.split('-');
  if (i === undefined) gear[key] = el.value; else gear.plates[i][key] = el.value;
  $('gear-error').textContent = '';
};
// "5, 7.5 and 10" -> [5, 7.5, 10]. null when something isn't a number.
function numbers(text) {
  const list = text.split(/[\s,;]+|and/).filter(Boolean).map(Number);
  return list.every(n => n > 0) ? list : null;
}
// Checks and saves it. False when something is wrong, which then shows under the answers.
export async function sendGear() {
  const wrong = words => { $('gear-error').textContent = words; $('gear-error').scrollIntoView({ block: 'nearest' }); return false; };
  const body = { items: gear.items }, fixed = numbers(gear.fixed), bells = numbers(gear.bells);
  if (gear.items.includes('dumbbells') && gear.kind === 'fixed') {
    if (!fixed?.length) return wrong('List the dumbbell weights you have, such as 5, 7.5, 10.');
    body.dumbbell_weights_kg = fixed;
  }
  if (gear.items.includes('dumbbells') && gear.kind === 'plates') {
    const plates = gear.plates.filter(p => p.kg !== '' || p.n !== '');
    if (gear.bar === '' || !plates.length || plates.some(p => !(+p.kg > 0) || !(+p.n > 0) || +p.n % 1)) return wrong('Fill in the bar, and the size and number of each plate.');
    body.plates = { bar_kg: +gear.bar, max_per_end: Math.round(+gear.ends), plates: plates.map(p => ({ plate_kg: +p.kg, quantity: +p.n })) };
  }
  if (gear.items.includes('kettlebell')) {
    if (!bells) return wrong('List the kettlebell weights you have, such as 8, 12, 16.');
    body.kettlebell_weights_kg = bells;
  }
  try {
    state.gear = await call('PUT', '/v1/me/equipment', body);
  } catch (error) { return wrong(why(error)); }
  state.stale = true;
  saveCopies();
  return true;
}
actions.saveGear = async () => {
  if (!await sendGear()) return;
  closeSheet('gear');
  redraws.forEach(redraw => redraw());
  toast(state.draft ? 'Equipment saved. It counts from your next workout' : 'Equipment saved');
  await sync();
  app.render();
  if (!sheetCount() || !$('plan') || $('plan').classList.contains('hidden')) offerNow();
};
