// Links that let friends make an account, for one person or a group. Only for accounts that may invite people.
import { call, why } from './api.js';
import { state, save, dayOf, niceDay } from './store.js';
import { $, act, actions, ask, button, choice, esc, fillSheet, openSheet, toast } from './ui.js';

let list = null, trouble = '', busy = false, label = '', places = 1; // the last two are for the next link
const linkOf = id => state.linkCodes[id] && `${location.origin}/#join=${state.linkCodes[id]}`;
const nameOf = x => x.label || (x.places > 1 ? 'A group' : 'A friend');
const open = x => x.joined < x.places && Date.parse(x.expires_at) > Date.now();
const smallDay = when => niceDay(dayOf(when)).replace(/^(To|Yester)day$/, d => d.toLowerCase());

function rowHTML(x) {
  const until = `Works until ${niceDay(dayOf(x.expires_at))}`;
  if (!open(x)) return `<div class="split" style="padding-block:10px"><p class="grow"><span class="b">${esc(nameOf(x))}</span><br><span class="sm muted">${!x.joined ? 'Not used. The link has run out' : x.places === 1 ? `Joined ${smallDay(x.used_at)}` : x.joined === x.places ? `Full: all ${x.places} joined` : `${x.joined} of ${x.places} joined. The link has run out`}</span></p></div>`;
  const link = linkOf(x.id);
  return `<div class="stack" style="gap:8px;padding-block:12px"><div class="split"><p class="grow"><span class="b">${esc(nameOf(x))}</span><br><span class="sm muted">${x.places > 1 ? `${x.joined} of ${x.places} joined.` : 'Not used yet.'} ${until}</span></p>
      <button type="button" ${act('cancelLink', x.id)} aria-label="Cancel the link for ${esc(nameOf(x))}" class="link">Cancel</button></div>
    ${link ? `<div class="${navigator.share ? 'pair' : 'stack'}">${navigator.share ? button('Send link', act('sendLink', x.id)) : ''}${button('Copy link', act('copyLink', x.id), 'soft')}</div>` : '<p class="sm muted">The link is only on the phone it was made on. Cancel it and make a new one if you lost it.</p>'}</div>`;
}
const html = () => `
  <form data-do="makeLink" class="slab"><p class="muted">A link works for 7 days. Everyone who joins chooses their own name and password. You can't see each other's workouts unless you link as partners.</p>
    <div class="stack" style="gap:8px"><p class="b">How many people can join?</p>${choice('How many people can join?', [1, 5, 10, 20].map(n => [n, n]), places, n => act('linkPlaces', n))}</div>
    ${places > 1 ? '<p class="note">Anyone who gets this link can join until it is full, so only post it where you know everyone. You see how many joined, but not who.</p>' : ''}
    <label class="field-l">Who is it for? Only you see this<input id="link-label" data-oninput="linkLabel" value="${esc(label)}" maxlength="40" autocomplete="off" placeholder="Optional" class="input" /></label>
    <p id="link-error" role="alert" class="err">${esc(trouble)}</p><button type="submit" class="btn">Make a link</button></form>
  ${list?.length ? `<section class="slab"><h3>Your links</h3><div class="rule">${[...list.filter(open), ...list.filter(x => !open(x))].map(rowHTML).join('')}</div></section>` : ''}`;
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
  [list, label, places] = [null, '', 1];
  openSheet('invites', { title: 'Invite friends', close: 'Done', body: html() });
  send(() => call('GET', '/v1/invites'), ({ invites }) => {
    list = invites;
    state.linkCodes = Object.fromEntries(Object.entries(state.linkCodes).filter(([id]) => list.some(x => x.id === id && open(x))));
    save();
  });
};
actions.linkPlaces = n => { places = n; redraw(); };
actions.linkLabel = el => { label = el.value; };
actions.makeLink = () => send(() => call('POST', '/v1/invites', { label, places }), ({ code, invite }) => {
  list = [invite, ...list || []];
  state.linkCodes[invite.id] = code;
  save();
  [label, places] = ['', 1];
  $('link-label').value = '';
  toast('Link ready to send');
});
actions.sendLink = async id => {
  const text = list.find(x => x.id === id).places > 1 ? 'Join us on FitPlate. The link works until its places run out, for 7 days at most.' : 'Here is your invite to FitPlate. The link works once.';
  try { await navigator.share({ title: 'FitPlate', text, url: linkOf(id) }); } catch (error) { if (error.name !== 'AbortError') actions.copyLink(id); }
};
actions.copyLink = async id => {
  try {
    await navigator.clipboard.writeText(linkOf(id));
    toast('Link copied');
  } catch { ask({ title: 'Copy this link', body: linkOf(id), no: 'Done' }); }
};
actions.cancelLink = id => ask({
  title: 'Cancel this link?', body: 'Nobody can make an account with it after this. Anyone who already joined keeps their account.', yes: 'Cancel link', no: 'Keep it', danger: true,
  onYes: () => send(() => call('DELETE', `/v1/invites/${id}`), () => { list = list.filter(x => x.id !== id); delete state.linkCodes[id]; save(); })
});
export const invitesRowHTML = () => state.me.can_invite ? `<button type="button" ${act('openInvites')} class="slab-link"><span class="grow"><span class="b">Invite friends</span><br><span class="sm muted">Send someone a link to make their own account</span></span><span class="b" style="color:var(--blue);flex:none">Invite</span></button>` : '';
