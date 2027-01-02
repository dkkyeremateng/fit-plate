// The words at the top of each page.
import { joining } from '../core/account.svelte';
import { adviceNow } from '../core/advice.svelte';
import { led } from '../core/follow.svelte';
import { current, doneToday, isDone, underWay, view, workout } from '../core/session.svelte';
import { inSetup, setupAt, TITLES } from '../core/setup.svelte';
import { data, dayWords, hourNow, sub, today, weekOf } from '../core/store.svelte';
import { BIG, isBig, leftToBuy, shopFor, shopping } from '../core/market.svelte';
import { weeksAhead, weekShown } from '../core/meals.svelte';
import { ui } from '../core/ui.svelte';
import { wide } from '../core/wide.svelte';
import { plural, shortName } from '../core/words';
import { liftingNow, restCovers } from '../player/cover.svelte';
import { viewed } from '../today/day.svelte';
import { whose } from '../us/whose.svelte';

// Signed in and set up, but nothing has been fetched on this phone yet.
export const slow = () => !!data.me && !inSetup() && !(data.training.solo && data.catalogue && data.gear);
export const outside = () => !data.me;
export const focused = () => !outside() && !inSetup() && !slow() && ui.tab === 'workout' && (!!led.warm || underWay());
// How the player looks: easy for warming up and finishing, and a colour each for resting and lifting.
export function mode() {
  if (led.warm) return 'ease';
  if (led.guide) return led.guide.stage === 'end' ? 'ease' : led.guide.stage === 'lift' ? 'lift' : 'rest';
  const ex = current();
  return !ex ? 'ease' : restCovers(ex) ? 'rest' : isDone(ex) && !liftingNow(ex).length ? 'ease' : 'lift';
}

const short = (day: string) => dayWords(day, { day: 'numeric', month: 'long' });
const span = (week = weekOf(today())) => `${short(week[0])} to ${short(week[6])}`;
const hello = () => { const hour = hourNow(); return `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${shortName(data.me!.name)}`; };
export function head(): [sub: string, title: string] {
  if (outside()) return joining.code ? [joining.from ? `${joining.from.name} invited you` : 'Welcome to FitPlate', 'Make your account'] : ['Welcome back', 'Sign in'];
  if (inSetup()) return [`Step ${setupAt() + 1} of ${TITLES.length}`, TITLES[setupAt()]];
  if (slow()) return ['FitPlate', sub.online && !sub.trouble && !sub.signedOut ? 'Getting your things' : "We couldn't get your things"];
  if (ui.tab === 'today') {
    if (wide.current) return [span(), hello()];
    const day = viewed();
    return [day === today() ? hello() : day < today() ? 'Earlier this week' : 'Coming up', dayWords(day, { weekday: 'long', day: 'numeric', month: 'short' })];
  }
  if (ui.tab === 'workout') return doneToday() && !view.again ? ['Today', 'Done for today'] : wide.current ? ["Today's workout, one step at a time", 'Train'] : ["Today's workout", workout().name];
  if (ui.tab === 'recovery') return wide.current ? ['How rested you are, and what helps', 'Recovery'] : ['Recovery', adviceNow().title];
  if (ui.tab === 'meals') return [span(weekShown()), ["This week's meals", "Next week's meals"][weeksAhead()] || `Meals in ${['two', 'three', 'four'][weeksAhead() - 2]} weeks`];
  const list = shopFor();
  if (ui.tab === 'market') return [isBig(list) ? `Your ${BIG[list].name} shop` : 'Market', leftToBuy() ? `${plural(leftToBuy(), 'thing')} left to buy` : shopping()?.rows.length ? 'Everything is in your basket' : 'Your market list'];
  return [span(), !data.partner || whose() === 'me' ? 'Your progress' : whose() === 'us' ? 'The two of you' : `${shortName(data.partner.name)}'s progress`];
}
