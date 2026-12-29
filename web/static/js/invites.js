// Links that let friends make an account. Only for accounts that may invite people.
import { call, why } from './api.js';
import { state, save, dayOf, niceDay } from './store.js';
import { $, act, actions, ask, button, esc, fillSheet, openSheet, toast } from './ui.js';

let list = null, trouble = '', busy = false;
const linkOf = id => state.linkCodes[id] && `${location.origin}/#join=${state.linkCodes[id]}`;
const nameOf = x => x.label || 'A friend';

function rowHTML(x) {
  if (x.used_at) return `<div class="split" style="padding-block:10px"><p class="grow"><span class="b">${esc(nameOf(x))}</span><br><span class="sm muted">Joined ${niceDay(dayOf(x.used_at)).replace(/^(To|Yester)day$/, d => d.toLowerCase())}</span></p></div>`;
  const link = linkOf(x.id);
  return `<div class="stack" style="gap:8px;padding-block:12px"><div class="split"><p class="grow"><span class="b">${esc(nameOf(x))}</span><br><span class="sm muted">Not used yet. Works until ${niceDay(dayOf(x.expires_at))}</span></p>
      <button type="button" ${act('cancelLink', x.id)} aria-label="Cancel the link for ${esc(nameOf(x))}" class="link">Cancel</button></div>
    ${link ? `<div class="${navigator.share ? 'pair' : 'stack'}">${navigator.share ? button('Send link', act('sendLink', x.id)) : ''}${button('Copy link', act('copyLink', x.id), 'soft')}</div>` : '<p class="sm muted">The link is only on the phone it was made on. Cancel it and make a new one if you lost it.</p>'}</div>`;
}
const html = () => `
  <form data-do="makeLink" class="slab"><p class="muted">Each link makes one account and works for 7 days. Your friend chooses their own name and password. You can't see each other's workouts unless you link as partners.</p>
    <label class="field-l">Who is it for? Only you see this<input id="link-label" maxlength="40" autocomplete="off" placeholder="Optional" class="input" /></label>
    <p id="link-error" role="alert" class="err">${esc(trouble)}</p><button type="submit" class="btn">Make a link</button></form>
  ${list?.length ? `<section class="slab"><h3>Your links</h3><div class="rule">${[...list.filter(x => !x.used_at), ...list.filter(x => x.used_at)].map(rowHTML).join('')}</div></section>` : ''}`;
const redraw = () => fillSheet('invites', html());

async function send(request, then) {
  if (busy) return;
  busy = true;
  trouble = '';
  try { then(await request()); } catch (error) { trouble = why(error); }
  busy = false;
  redraw();
}
actions.openInvites = () => {
  list = null;
  openSheet('invites', { title: 'Invite friends', close: 'Done', body: html() });
  send(() => call('GET', '/v1/invites'), ({ invites }) => {
    list = invites;
    state.linkCodes = Object.fromEntries(Object.entries(state.linkCodes).filter(([id]) => list.some(x => x.id === id && !x.used_at)));
    save();
  });
};
actions.makeLink = () => send(() => call('POST', '/v1/invites', { label: $('link-label').value }), ({ code, invite }) => {
  list = [invite, ...list || []];
  state.linkCodes[invite.id] = code;
  save();
  $('link-label').value = '';
  toast('Link ready to send');
});
actions.sendLink = async id => {
  try { await navigator.share({ title: 'FitPlate', text: 'Here is your invite to FitPlate. The link works once.', url: linkOf(id) }); } catch (error) { if (error.name !== 'AbortError') actions.copyLink(id); }
};
actions.copyLink = async id => {
  try {
    await navigator.clipboard.writeText(linkOf(id));
    toast('Link copied');
  } catch { ask({ title: 'Copy this link', body: linkOf(id), no: 'Done' }); }
};
actions.cancelLink = id => ask({
  title: 'Cancel this link?', body: "Nobody can make an account with it after this.", yes: 'Cancel link', no: 'Keep it', danger: true,
  onYes: () => send(() => call('DELETE', `/v1/invites/${id}`), () => { list = list.filter(x => x.id !== id); delete state.linkCodes[id]; save(); })
});
export const invitesRowHTML = () => state.me.can_invite ? `<button type="button" ${act('openInvites')} class="slab-link"><span class="grow"><span class="b">Invite friends</span><br><span class="sm muted">Send someone a link to make their own account</span></span><span class="b" style="color:var(--blue);flex:none">Invite</span></button>` : '';
