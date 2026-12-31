// A meal, a day or a thing for the market that the API said no to. It waits here, like a workout does, so nothing is lost without a word.
import { logTitle, restoreLog } from './meals.svelte';
import { data, niceDay, save } from './store.svelte';
import { sync } from './sync.svelte';
import { ask } from './ui.svelte';
import { lower } from './words';

interface Held { key: string; what: string; why: string }
const DAYS: Record<string, string> = { weights: 'weight', waists: 'waist measurement', walks: 'walk', recovery: 'check-in', partner: 'walk together' };
const onDay = (day: string) => { const words = niceDay(day); return /^(Today|Yesterday)$/.test(words) ? ` from ${lower(words)}` : ` of ${words}`; };
function whatOf(key: string) {
  const [kind, ...rest] = key.split('/'), id = rest.join('/');
  if (kind === 'meals') { const log = data.mealLogs[id]; return log ? `${logTitle(log)}${onDay(log.date)}` : ''; }
  if (kind === 'extras') return data.marketExtras[id]?.name || '';
  return id in data.days ? `Your ${DAYS[rest[0]] || 'entry'}${onDay(rest.at(-1)!)}` : '';
}
export const held = (): Held[] => Object.entries(data.held || {}).map(([key, why]) => ({ key, what: whatOf(key), why })).filter(x => x.what);
export function tryHeld(key: string) { delete data.held[key]; save(); sync(); }
export const dropHeld = ({ key, what }: Held) => ask({
  title: 'Remove this?', body: `${what} is only on this phone, so it will be gone.`, yes: 'Remove', no: 'Keep it', danger: true,
  onYes() {
    const cut = key.indexOf('/'), kind = key.slice(0, cut), id = key.slice(cut + 1);
    delete data.held[key];
    if (kind === 'meals') restoreLog(id); else if (kind === 'extras') delete data.marketExtras[id]; else delete data.days[id];
    save();
    sync();
  }
});
