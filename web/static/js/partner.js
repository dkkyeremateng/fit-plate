// Your partner: linking, what you each share, and the news and streak on the Progress tab.
import { call, why } from './api.js';
import { state, save, today, niceDay } from './store.js';
import { refresh, usePartner } from './sync.js';
import { $, act, actions, ask, button, closeSheet, esc, fillSheet, openSheet, plural, sheetCount, toast } from './ui.js';
import { shortDay } from './chart.js';
import { app } from './hub.js';

const ROWS = [
  ['workouts', 'Workouts and walks', 'Finished workouts, bests, walks and weekly goals, including earlier ones. The shared streak needs this on for both of you.'],
  ['weight', 'Weight', 'Your weight chart, average and change, including earlier weights.'],
  ['log_for_me', 'Log for me', 'They can record your sets when you train on one phone, and your walks together.']
];
const USUAL = { workouts: true, weight: false, log_for_me: false };
const avatar = (name, look = '') => `<span class="avatar small ${look}" aria-hidden="true">${esc(name[0].toUpperCase())}</span>`;

/* ---- The sheet ---- */
let step = 'start', wanted = USUAL, from = null, busy = false, timer = 0; // step: 'start' | 'invite' | 'join'. from: who the code is from
const codeNow = () => state.inviteCode && state.invite && Date.parse(state.inviteCode.expires_at) > Date.now() ? state.inviteCode.code : null;
const chosen = () => state.partner && state.sharing ? state.sharing : wanted;
const switches = () => `
  <div class="rule">${ROWS.map(([key, title, about]) => `<button type="button" role="switch" aria-checked="${chosen()[key]}" ${act('toggleShare', key)} class="opt" style="padding-block:13px"><span class="grow"><span class="b">${title}</span><br><span class="sm muted">${about}</span></span><span class="switch"><i></i></span></button>`).join('')}</div>
  <p class="sm muted">Your reminders, notes, hidden exercises and how hard a set felt are never shared. You can change this at any time, and your choices don't have to match.</p>`;
const panel = (title, body) => `<section class="slab"><h3>${title}</h3>${body}</section>`;

function sheetHTML() {
  const { partner, sharing, invite } = state, error = '<p id="partner-error" role="alert" class="err"></p>';
  if (partner) {
    const name = esc(partner.name);
    return `
      <div class="hero on-dark person">${avatar(state.me.name)}${avatar(partner.name, 'B')}<div><p class="wide" style="font-size:1.25rem">Linked with ${name}</p><p class="sm muted">Since ${shortDay(partner.linked_on)}</p></div></div>
      ${panel(`What ${name} can see`, `${sharing ? '' : `<p class="note">You haven't chosen yet, so ${name} can't see anything.</p>`}${switches()}${error}${sharing ? '' : button('Save', act('saveShares'))}`)}
      ${panel(`What you can see of ${name}'s`, `<p class="muted">${[partner.shares?.workouts && 'Workouts and walks', partner.shares?.weight && 'Weight'].filter(Boolean).join(', ') || `Nothing yet. ${name} chooses this in their own app.`}</p>`)}
      ${button(`Unlink from ${name}`, act('unlinkPartner'), 'danger')}`;
  }
  if (invite) {
    const code = codeNow();
    return `${panel(code ? 'Send this code to your partner' : 'Your invite is open', `
        ${code ? `<p class="code fig tab">${code}</p><p class="muted">They sign in to their own FitPlate and enter it under Your account, Partner and sharing. It works once, until ${niceDay(invite.expires_at.slice(0, 10))}.</p>${button('Copy code', act('copyInvite'))}`
          : `<p class="muted">The code is only on the phone it was made on. Cancel it to make a new one.</p>`}
        ${error}${button('Cancel invite', act('cancelInvite'), 'quiet')}`)}`;
  }
  if (step === 'invite') return panel('What can your partner see?', `<p class="muted">Nothing is shared until they accept.</p>${switches()}${error}${button('Make invite code', act('makeInvite'))}${button('Back', act('partnerStep', 'start'), 'quiet')}`);
  if (step === 'join') {
    const name = esc(from.name), theirs = ROWS.filter(([key]) => from.shares[key] && key !== 'log_for_me').map(x => x[1].toLowerCase());
    return panel(`Link with ${name}?`, `<p class="muted">${theirs.length ? `You will see ${name}'s ${theirs.join(' and ')}.` : `${name} isn't sharing anything yet.`} Choose what ${name} can see. Nothing is shared until you link.</p>${switches()}${error}${button(`Link with ${name}`, act('acceptInvite'))}${button('Not now', act('partnerStep', 'start'), 'quiet')}`);
  }
  return `
    ${panel('Link with your partner', `<p class="muted">You each keep your own account and phone, so it works wherever you both are. You can link with one person at a time, and either of you can unlink whenever you like.</p>${button('Invite your partner', act('partnerStep', 'invite'))}`)}
    <form data-do="checkInvite">${panel('Have a code from your partner?', `<label class="field-l">Invite code<input id="join-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-2345" required class="input b" style="text-transform:uppercase" /></label>${error}<button type="submit" class="btn soft">Use code</button>`)}</form>`;
}
const redraw = () => fillSheet('partner', sheetHTML());
const open = () => $('partner') && !$('partner').classList.contains('hidden');
// While a code waits, look every few seconds whether it was used.
async function look() {
  clearTimeout(timer);
  if (!open() || !state.me) return;
  const had = state.partner?.user_id, was = JSON.stringify([state.partner, state.sharing, state.invite]);
  try {
    usePartner(await call('GET', '/v1/partner'));
    if (!open()) return;
    if (state.partner && state.partner.user_id !== had) linked();
    else if (was !== JSON.stringify([state.partner, state.sharing, state.invite])) redraw();
  } catch { /* offline: what was here stays */ }
  if (state.invite && !document.hidden) timer = setTimeout(look, 6000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && open()) look(); });
actions.openPartner = () => {
  wanted = { ...USUAL, log_for_me: !!state.partner?.they_can_log_for_you };
  step = 'start';
  openSheet('partner', { title: 'Partner and sharing', close: 'Done', body: sheetHTML(), onClose() { clearTimeout(timer); app.render(); if (sheetCount()) actions.openAccount(); } });
  look();
};
function linked() {
  toast(`Linked with ${state.partner.name}`);
  redraw();
  $('partner').scrollTop = 0;
  app.render();
  refresh(true);
}
// One request at a time. What went wrong shows next to the button.
async function send(request, then) {
  if (busy) return;
  busy = true;
  try { then(await request()); } catch (error) { if ($('partner-error')) $('partner-error').textContent = why(error); else toast(why(error)); }
  busy = false;
}
actions.partnerStep = to => { step = to; redraw(); $('partner').scrollTop = 0; };
actions.toggleShare = key => {
  const next = { ...chosen(), [key]: !chosen()[key] };
  if (!state.partner || !state.sharing) { wanted = next; return redraw(); }
  send(() => call('PUT', '/v1/partner/sharing', next), answer => { usePartner(answer); redraw(); refresh(true); });
};
actions.saveShares = () => send(() => call('PUT', '/v1/partner/sharing', wanted), answer => { usePartner(answer); redraw(); toast('Saved'); refresh(true); });
actions.makeInvite = () => send(() => call('POST', '/v1/partner/invite', { sharing: wanted }), made => {
  Object.assign(state, { inviteCode: made, invite: { expires_at: made.expires_at } });
  save();
  redraw();
  $('partner').scrollTop = 0;
  look();
});
actions.copyInvite = async () => {
  try {
    await navigator.clipboard.writeText(state.inviteCode.code);
    toast('Code copied');
  } catch { toast('Press and hold the code to copy it'); }
};
actions.cancelInvite = () => send(() => call('DELETE', '/v1/partner/invite'), () => { Object.assign(state, { inviteCode: null, invite: null }); step = 'start'; save(); redraw(); toast('Invite cancelled'); });
let typed = '';
actions.checkInvite = () => {
  typed = $('join-code').value;
  send(() => call('POST', '/v1/partner/invite/check', { code: typed }), answer => { from = answer; actions.partnerStep('join'); });
};
actions.acceptInvite = () => send(() => call('POST', '/v1/partner/invite/accept', { code: typed, sharing: wanted }), answer => { usePartner(answer); linked(); });
actions.unlinkPartner = () => {
  const { name } = state.partner;
  ask({
    title: `Unlink from ${name}?`, yes: 'Unlink', no: 'Stay linked', danger: true,
    body: 'Sharing stops right away and your streak together ends. You each keep your own workouts, walks and weights.',
    onYes: () => send(() => call('DELETE', '/v1/partner'), () => {
      usePartner({ partner: null, sharing: null, invite: null });
      closeSheet('partner');
      app.render();
      toast(`Unlinked from ${name}`);
      refresh(true);
    })
  });
};
export const partnerRowHTML = () => `<button type="button" ${act('openPartner')} class="slab-link"><span class="grow"><span class="b">Partner and sharing</span><br><span class="sm muted">${state.partner ? `Linked with ${esc(state.partner.name)}` : state.invite ? 'Waiting for your partner' : 'Link with someone to follow each other'}</span></span><span class="b" style="color:var(--blue);flex:none">${state.partner || state.invite ? 'Open' : 'Link'}</span></button>`;

/* ---- On the Progress tab ---- */
// Their newest workout, if you haven't looked at it and weren't there.
export function news() {
  const last = state.partner && state.theirs?.workouts?.list[0];
  return last && last.id !== state.choices.seenTheirs && last.performed_on >= state.partner.linked_on && !last.with_partner ? last : null;
}
export const unchosen = () => !!state.partner && !state.sharing;
export function sawNews() {
  const id = state.theirs?.workouts?.list[0]?.id;
  if (!id || state.choices.seenTheirs === id) return;
  state.choices.seenTheirs = id;
  save();
}
export function newsHTML() {
  const w = news(), name = esc(state.partner?.name), row = (words, link, to) => `<button type="button" ${to} class="slab-link"><span class="person">${avatar(state.partner.name, 'B')}<span class="b">${words}</span></span><span class="b" style="flex:none;color:var(--blue)">${link}</span></button>`;
  return `${unchosen() ? row(`Choose what ${name} can see`, 'Choose', act('openPartner')) : ''}${w ? row(`${name} finished ${esc(w.name)} ${/^(To|Yester)day$/.test(niceDay(w.performed_on)) ? niceDay(w.performed_on).toLowerCase() : `on ${niceDay(w.performed_on)}`}`, 'See it', act('showWhose', 'them')) : ''}`;
}
function barbell(weeks) {
  const n = Math.min(weeks, 7), side = dir => Array.from({ length: 7 }, (_, i) => {
    const h = 88 - i * 7, x = 210 + dir * (62 + i * 18) - 7, on = i < n;
    return `<rect x="${x}" y="${50 - h / 2}" width="14" height="${h}" rx="4" ${on ? 'fill="#F4B92F"' : 'fill="none" stroke="#5663B5" stroke-width="1.5"'}/>`;
  }).join('');
  return `<svg class="barbell" viewBox="0 0 420 100" role="img" aria-label="A bar with ${weeks ? `${plural(n, 'plate')} on each end` : 'no plates yet'}"><path d="M8 50H412" stroke="#98A3E6" stroke-width="7" stroke-linecap="round"/><path d="M166 50H254" stroke="#fff" stroke-width="11" stroke-linecap="round"/>${side(-1)}${side(1)}</svg>`;
}
// you: what you have left, counted on this phone so it is right straight after a walk.
export function streakHTML(you) {
  const s = state.partner && state.theirs?.progress?.streak;
  if (!s) return '';
  const person = (name, look, { workouts, walks }) => `<div class="person">${avatar(name, look)}<p class="sm"><b style="font-size:.9375rem">${esc(name)}</b><br><span class="muted">${workouts || walks ? `${[workouts && plural(workouts, 'lift'), walks && plural(walks, 'walk')].filter(Boolean).join(', ')} to go` : 'Done for this week'}</span></p></div>`;
  return `
    <section class="hero on-dark streak"><div><h2>${s.weeks ? `${plural(s.weeks, 'week')} in a row together` : s.starts_on > today() ? 'Your streak starts on Monday' : 'Start a streak together'}</h2>
      <p class="muted" style="margin-top:6px">${s.weeks ? `Each week you both meet your goals loads another plate.${s.best > s.weeks ? ` Your best is ${plural(s.best, 'week')}.` : ''}` : `When you both meet your weekly goals, the first plate goes on.${s.best ? ` Your best is ${plural(s.best, 'week')}.` : ''}`}</p></div>
      ${barbell(s.weeks)}<div class="pair people">${person(state.me.name, '', you)}${person(state.partner.name, 'B', s.partner_to_go)}</div></section>`;
}
