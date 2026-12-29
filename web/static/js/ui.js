// Small pieces every screen uses.
import { backChanged } from './back.js';

export const $ = id => document.getElementById(id);
export const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
export const listWords = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Buttons name an action instead of carrying code, so the page can forbid inline scripts. */
export const actions = {};
export const act = (name, ...args) => `data-do="${name}"${args.length ? ` data-args="${esc(JSON.stringify(args))}"` : ''}`;
function run(el, event) {
  if (el.getAttribute('aria-disabled') === 'true' && !el.dataset.explain) return;
  actions[el.dataset.do](...JSON.parse(el.dataset.args || '[]'), el, event);
}
document.addEventListener('click', event => {
  const el = event.target.closest('button[data-do]');
  if (!el) return;
  if (el.closest('#app')) cameFrom = el;
  run(el, event);
});
document.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.dataset.do) run(event.target, event);
});
for (const kind of ['input', 'change']) document.addEventListener(kind, event => {
  const name = event.target.dataset[`on${kind}`];
  if (name) actions[name](event.target);
});

export const button = (words, action, look = '') => `<button type="button" ${action} class="btn ${look}">${words}</button>`;
// options: [value, words]. `call` turns a value into an action.
export const choice = (label, options, selected, call, look = '') => `
  <div role="group" aria-label="${esc(label)}" class="seg ${look}">
    ${options.map(([value, words]) => `<button type="button" ${call(value)} aria-pressed="${value === selected}">${words}</button>`).join('')}
  </div>`;
export const switchRow = (title, note, on, action) => `
  <button type="button" role="switch" aria-checked="${on}" ${action} class="opt"><span class="grow"><span class="b">${title}</span>${note ? `<br><span class="sm">${note}</span>` : ''}</span><span class="switch"><i></i></span></button>`;

// Chrome also draws the focus ring on a page nobody has touched yet. Buttons only show it to people moving around with a keyboard.
document.addEventListener('keydown', event => { if (/^(Tab|Arrow)/.test(event.key)) document.documentElement.classList.add('keys'); }, true);
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);

let toastTimer;
export function toast(words) {
  $('toast').textContent = words;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), Math.max(2400, words.length * 60));
}

/* Sheets: one at a time over the page, plus a question on top. */
let cameFrom = null;
const closers = {};
const openSheets = () => [...document.querySelectorAll('.sheet:not(.hidden)')];
export const sheetOpen = () => openSheets().length > 0;
export const sheetCount = () => openSheets().length;
export function closeTopSheet() {
  const sheet = openSheets().at(-1);
  if (sheet) sheet.id === 'confirm' ? actions.answer(false) : closeSheet(sheet.id);
}
export function openSheet(id, { title, close = 'Close', pop = false, body, onClose }) {
  let sheet = $(id);
  if (!sheet) {
    $('sheets').insertAdjacentHTML('beforeend', `<div id="${id}" role="dialog" aria-modal="true" aria-labelledby="${id}-title" class="sheet hidden"><div class="sheet-panel">
      <div class="sheet-head"><h2 id="${id}-title"></h2><button type="button" ${act('closeSheet', id)} class="link"></button></div><div id="${id}-body" class="sheet-body"></div></div></div>`);
    sheet = $(id);
  }
  $('sheets').append(sheet); // the newest one goes on top
  sheet.classList.toggle('pop', pop);
  $(`${id}-title`).textContent = title;
  sheet.querySelector('.sheet-head .link').textContent = close;
  $(`${id}-body`).innerHTML = body;
  closers[id] = onClose;
  sheet.classList.remove('hidden');
  sheet.scrollTop = 0;
  backChanged();
  sheet.querySelector('.sheet-head .link').focus();
}
// Redraw what is inside, and keep the button that was just tapped focused.
export function fillSheet(id, body) {
  const box = $(`${id}-body`);
  if (!box || $(id).classList.contains('hidden')) return;
  redraw(box, body);
  if (document.activeElement === document.body) $(id).querySelector('.sheet-head .link').focus();
}
export function closeSheet(id) {
  const sheet = $(id);
  if (!sheet || sheet.classList.contains('hidden')) return;
  sheet.classList.add('hidden');
  backChanged();
  closers[id]?.();
  if (sheetOpen()) return openSheets().at(-1).querySelector('.sheet-head .link')?.focus({ preventScroll: true });
  const back = cameFrom?.isConnected ? cameFrom : cameFrom && same(document.querySelector('#app'), cameFrom);
  back?.focus({ preventScroll: true });
  cameFrom = null;
}
actions.closeSheet = closeSheet;

const same = (box, el) => el.id ? $(el.id) : el.dataset.do && [...box.querySelectorAll('[data-do]')].find(x => x.dataset.do === el.dataset.do && x.dataset.args === el.dataset.args);
// Replaces what is in a box without losing the focus or anything half typed.
export function redraw(box, html) {
  const was = box.contains(document.activeElement) ? document.activeElement : null, typed = was?.id && 'value' in was ? was.value : null;
  const open = [...box.querySelectorAll('details[open] > summary')].map(s => s.textContent);
  box.innerHTML = html;
  if (open.length) for (const s of box.querySelectorAll('details > summary')) if (open.includes(s.textContent)) s.parentElement.open = true;
  const again = was && same(box, was);
  if (again && !again.disabled) again.focus({ preventScroll: true });
  if (again && typed !== null) again.value = typed;
}

// Leave out `yes` when there is only one thing to tap.
export function ask({ title, body, yes, no, danger, onYes, onNo }) {
  $('confirm')?.remove();
  $('sheets').insertAdjacentHTML('beforeend', `<div id="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" class="sheet pop"><div class="sheet-panel">
    <h2 id="confirm-title">${esc(title)}</h2><p id="confirm-text" class="muted">${esc(body)}</p>
    <div class="${yes ? 'pair' : 'stack'}"><button type="button" ${act('answer', false)} class="btn ${yes ? 'quiet' : ''}">${esc(no)}</button>${yes ? `<button type="button" ${act('answer', true)} class="btn ${danger ? 'danger' : ''}">${esc(yes)}</button>` : ''}</div></div></div>`);
  actions.answer = ok => {
    $('confirm').classList.add('hidden');
    backChanged();
    if (!sheetOpen()) cameFrom?.isConnected && cameFrom.focus({ preventScroll: true });
    (ok ? onYes : onNo)?.();
  };
  $('confirm').querySelector('.btn').focus();
  backChanged();
}

document.addEventListener('click', event => {
  if (event.target.classList.contains('sheet')) closeTopSheet(); // the dark part around it
});
document.addEventListener('keydown', event => {
  const sheet = openSheets().at(-1);
  if (!sheet) return;
  if (event.key === 'Escape') return closeTopSheet();
  if (event.key !== 'Tab') return;
  const items = [...sheet.querySelectorAll('button, input, textarea, select, summary')].filter(el => el.offsetParent && !el.disabled);
  const edge = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement !== edge && sheet.contains(document.activeElement)) return;
  event.preventDefault();
  (event.shiftKey ? items.at(-1) : items[0]).focus();
});
