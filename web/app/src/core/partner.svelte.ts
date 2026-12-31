// Your partner: linking, what you each share, news and cheers.
import { call, why } from './api';
import { data, save, today } from './store.svelte';
import { refresh, usePartner } from './sync.svelte';
import { ask, closeSheet, isOpen, openSheet, toast } from './ui.svelte';

export const SHARES: [string, string, string][] = [
  ['workouts', 'Workouts and walks', 'Finished workouts, bests, walks and weekly goals, including earlier ones. The shared streak needs this on for both of you.'],
  ['weight', 'Weight', 'Your weight chart, average and change, including earlier weights.'],
  ['waist', 'Waist measurement', 'Your waist chart and every measurement, including earlier ones.'],
  ['meals', 'Planned meals', 'The names of the meals you plan, this week and next. Never your calories, targets or eating plan.'],
  ['log_for_me', 'Log for me', 'They can record your sets when you train on one phone, and your walks together.']
];
type Shares = Record<string, boolean>;
const USUAL: Shares = { workouts: true, weight: false, waist: false, meals: false, log_for_me: false };
// from: who the code is from. wanted: your choices before there is anyone to share with.
export const linking = $state<{ step: 'start' | 'invite' | 'join'; wanted: Shares; from: any; typed: string; error: string; busy: boolean }>({ step: 'start', wanted: USUAL, from: null, typed: '', error: '', busy: false });
let timer: any = 0;

export const codeNow = (): string | null => { const made = data.inviteCode as any; return made && data.invite && Date.parse(made.expires_at) > Date.now() ? made.code : null; };
export const chosen = (): Shares => data.partner && data.sharing ? data.sharing : linking.wanted;

// While a code waits, look every few seconds whether it was used.
async function look() {
  clearTimeout(timer);
  if (!isOpen('partner') || !data.me) return;
  const had = data.partner?.user_id;
  try {
    usePartner(await call('GET', '/v1/partner'));
    if (!isOpen('partner')) return;
    if (data.partner && data.partner.user_id !== had) linked();
  } catch { /* offline: what was here stays */ }
  if (data.invite && !document.hidden) timer = setTimeout(look, 6000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && isOpen('partner')) look(); });
export function openPartner() {
  Object.assign(linking, { wanted: { ...USUAL, log_for_me: !!data.partner?.they_can_log_for_you }, step: 'start', error: '', typed: '' });
  openSheet('partner', { title: 'Partner and sharing', close: 'Done', onClose() { clearTimeout(timer); } });
  look();
}
function linked() {
  linking.step = 'start';
  toast(`Linked with ${data.partner.name}`);
  refresh(true);
}
// One request at a time. What went wrong shows next to the button.
async function send(request: () => Promise<any>, then: (answer: any) => void) {
  if (linking.busy) return;
  Object.assign(linking, { busy: true, error: '' });
  try { then(await request()); } catch (error) { if (isOpen('partner')) linking.error = why(error); else toast(why(error)); }
  linking.busy = false;
}
export const partnerStep = (step: 'start' | 'invite' | 'join') => { Object.assign(linking, { step, error: '' }); };
export function toggleShare(key: string) {
  const next = { ...chosen(), [key]: !chosen()[key] };
  if (!data.partner || !data.sharing) linking.wanted = next;
  else send(() => call('PUT', '/v1/partner/sharing', next), answer => { usePartner(answer); refresh(true); });
}
export const saveShares = () => send(() => call('PUT', '/v1/partner/sharing', linking.wanted), answer => { usePartner(answer); toast('Saved'); refresh(true); });
export const makeInvite = () => send(() => call('POST', '/v1/partner/invite', { sharing: linking.wanted }), made => {
  Object.assign(data, { inviteCode: made, invite: { expires_at: made.expires_at } });
  save();
  look();
});
export async function copyInvite() {
  try {
    await navigator.clipboard.writeText(codeNow()!);
    toast('Code copied');
  } catch { toast('Press and hold the code to copy it'); }
}
export const cancelInvite = () => send(() => call('DELETE', '/v1/partner/invite'), () => { Object.assign(data, { inviteCode: null, invite: null }); linking.step = 'start'; save(); toast('Invite cancelled'); });
export const checkInvite = () => send(() => call('POST', '/v1/partner/invite/check', { code: linking.typed }), answer => { linking.from = answer; partnerStep('join'); });
export const acceptInvite = () => send(() => call('POST', '/v1/partner/invite/accept', { code: linking.typed, sharing: linking.wanted }), answer => { usePartner(answer); linked(); });
export function unlinkPartner() {
  const { name } = data.partner;
  ask({
    title: `Unlink from ${name}?`, yes: 'Unlink', no: 'Stay linked', danger: true,
    body: `Sharing stops right away and your streak together ends. You each keep your own workouts, walks, weights, waist measurements and logged meals.${data.meals?.kitchen.shared ? ' You each get a copy of the planned meals and the market list.' : ''}`,
    onYes: () => send(() => call('DELETE', '/v1/partner'), () => {
      usePartner({ partner: null, sharing: null, invite: null });
      closeSheet('partner');
      toast(`Unlinked from ${name}`);
      refresh(true);
    })
  });
}

/* ---- News ---- */
// Their newest workout, if you haven't looked at it and weren't there.
export function news() {
  const last = data.partner && data.theirs?.workouts?.list[0];
  return last && last.id !== data.choices.seenTheirs && last.performed_on >= data.partner.linked_on && !last.with_partner ? last : null;
}
export const unchosen = () => !!data.partner && !data.sharing;
export function sawNews() {
  const id = data.theirs?.workouts?.list[0]?.id;
  if (!id || data.choices.seenTheirs === id) return;
  data.choices.seenTheirs = id;
  save();
}
export const walkedToday = () => data.choices.walkedTogether === today();
