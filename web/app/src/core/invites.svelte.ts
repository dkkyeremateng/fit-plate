// Links that let friends make an account, for one person or a group. Only for accounts that may invite people.
import { call, why } from './api';
import { data, save, dayOf, niceDay } from './store.svelte';
import { ask, openSheet, toast } from './ui.svelte';

export interface Link { id: string; label: string; places: number; joined: number; expires_at: string; used_at?: string }
export const inviting = $state<{ list: Link[] | null; trouble: string; busy: boolean; label: string; places: number }>({ list: null, trouble: '', busy: false, label: '', places: 1 }); // the last two are for the next link
export const linkOf = (id: string) => data.linkCodes[id] && `${location.origin}/#join=${data.linkCodes[id]}`;
export const nameOf = (x: Link) => x.label || (x.places > 1 ? 'A group' : 'A friend');
export const works = (x: Link) => x.joined < x.places && Date.parse(x.expires_at) > Date.now();
const smallDay = (when: string) => niceDay(dayOf(when)).replace(/^(To|Yester)day$/, d => d.toLowerCase());
export const linkWords = (x: Link) => works(x) ? `${x.places > 1 ? `${x.joined} of ${x.places} joined.` : 'Not used yet.'} Works until ${niceDay(dayOf(x.expires_at))}`
  : !x.joined ? 'Not used. The link has run out' : x.places === 1 ? `Joined ${smallDay(x.used_at!)}` : x.joined === x.places ? `Full: all ${x.places} joined` : `${x.joined} of ${x.places} joined. The link has run out`;

async function send(request: () => Promise<any>, then: (answer: any) => void) {
  if (inviting.busy) return;
  Object.assign(inviting, { busy: true, trouble: '' });
  try { then(await request()); } catch (error) { inviting.trouble = why(error); }
  inviting.busy = false;
}
export function openInvites() {
  Object.assign(inviting, { list: null, label: '', places: 1, trouble: '' });
  openSheet('invites', { title: 'Invite friends', close: 'Done' });
  send(() => call('GET', '/v1/invites'), ({ invites }: { invites: Link[] }) => {
    inviting.list = invites;
    data.linkCodes = Object.fromEntries(Object.entries(data.linkCodes).filter(([id]) => invites.some(x => x.id === id && works(x))));
    save();
  });
}
export const makeLink = () => send(() => call('POST', '/v1/invites', { label: inviting.label, places: inviting.places }), ({ code, invite }) => {
  data.linkCodes[invite.id] = code;
  save();
  Object.assign(inviting, { list: [invite, ...inviting.list || []], label: '', places: 1 });
  toast('Link ready to send');
});
export async function sendLink(x: Link) {
  const text = x.places > 1 ? 'Join us on FitPlate. The link works until its places run out, for 7 days at most.' : 'Here is your invite to FitPlate. The link works once.';
  try { await navigator.share({ title: 'FitPlate', text, url: linkOf(x.id) }); } catch (error: any) { if (error.name !== 'AbortError') copyLink(x.id); }
}
export async function copyLink(id: string) {
  try {
    await navigator.clipboard.writeText(linkOf(id));
    toast('Link copied');
  } catch { ask({ title: 'Copy this link', body: linkOf(id), no: 'Done' }); }
}
export const cancelLink = (id: string) => ask({
  title: 'Cancel this link?', body: 'Nobody can make an account with it after this. Anyone who already joined keeps their account.', yes: 'Cancel link', no: 'Keep it', danger: true,
  onYes: () => send(() => call('DELETE', `/v1/invites/${id}`), () => { inviting.list = inviting.list!.filter(x => x.id !== id); delete data.linkCodes[id]; save(); })
});
