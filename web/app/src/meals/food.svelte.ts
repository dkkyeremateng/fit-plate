// Your food settings: your health answer, calories, meal times, how often you cook and shop, what you eat and don't eat, when you eat out, and fasting. A list of pages, or step by step the first time.
import { call, why } from '../core/api';
import { library } from '../core/food.svelte';
import { change, doneAsking, lowWeight, setMeals, settings } from '../core/meals.svelte';
import { trend, myDays } from '../core/progress.svelte';
import { today } from '../core/store.svelte';
import { ask, bring, closeSheet, nameSheet, openSheet, toast, ui } from '../core/ui.svelte';

export type Section = 'health' | 'calories' | 'times' | 'home' | 'eating' | 'out' | 'fasting';
interface Body { sex: string | null; birth_year: number | null; height_cm: number | null; weight_kg: number | null; activity: string | null; weight_goal: string }
export interface Answer { need_kcal: number; kcal: number; floor_kcal: number; weekly_kg: number; day: { protein_g: number; fat_g: number; carbs_g: number } }
interface Food {
  step: number; body: Body; answer: Answer | null; why: string; wrong: string; busy: boolean;
  plans: string[]; avoid: string[]; fast: number; from: number;
}
const start = (): Food => {
  const s = settings(), kg = trend(myDays()?.weight || []).days.at(-1)?.weight_kg ?? null;
  return {
    step: -1, answer: null, why: '', wrong: '', busy: false,
    body: { sex: s.sex, birth_year: s.birth_year, height_cm: s.height_cm, weight_kg: kg, activity: s.activity, weight_goal: s.weight_goal },
    plans: [...s.eating_plans], avoid: [...s.avoid], fast: s.fast_hours || 0, from: s.eating_from ?? 720
  };
};
export const food = $state<{ now: Food | null }>({ now: null });

// The list, or step by step.
export function openFood(at?: 'steps') {
  food.now = { ...start(), step: at ? 0 : -1 };
  openSheet('food', { title: at ? steps()[0][1] : 'Your food settings', close: at ? 'Later' : 'Done', onClose: ended });
}
// One page of it, from the list or from anywhere else. A page can open another one on top, and keeps its ticks.
export const PAGES: Record<Section, string> = { health: 'Health', calories: 'Daily calories', times: 'Meals in a day', home: 'Cooking and shopping', eating: 'What you eat', out: 'Eating out', fasting: 'Fasting' };
export function openPage(at: Section) {
  food.now ||= start();
  const id = `food_${at}`;
  openSheet(id, {
    title: PAGES[at], close: 'Done',
    // Ticks that were never saved would be lost without a word.
    stay() {
      const save = !food.now ? null : at === 'eating' && eatingChanged() && !planBlocked() ? useEating : at === 'fasting' && fastChanged() && !fastBlocked() ? () => useFast(leave) : null, leave = () => closeSheet(id);
      if (!save) return false;
      ask({ title: 'Save your changes?', body: at === 'eating' ? 'You changed what you eat, and it is not saved yet.' : 'You changed your fasting hours, and they are not saved yet.', yes: 'Save', no: "Don't save", closes: true, onYes: async () => { if (await save() === true) leave(); }, onNo: leave });
      return true;
    },
    onClose() {
      if (!ended()) return;
      const { body, plans, avoid, fast, from } = start();
      Object.assign(food.now!, at === 'eating' ? { plans, avoid } : at === 'fasting' ? { fast, from } : at === 'calories' ? { body, answer: null, why: '', wrong: '' } : {});
    }
  });
}
// The answers go once nothing of it is open. Says if something still is.
function ended() {
  const open = ui.sheets.some(s => s.id.startsWith('food'));
  if (!open) food.now = null;
  return open;
}

/* ---- Step by step ---- */
export const steps = (): [Section[], string][] => [[['health', 'calories'], 'Your health and calories'], [['times', 'eating'], 'What you eat'], ...(settings().health_condition ? [] : [[['fasting'], 'Your eating hours'] as [Section[], string]])];
export function goStep(to: number) {
  food.now!.step = to;
  nameSheet('food', steps()[to][1]);
  document.getElementById('food')?.scrollTo({ top: 0 });
}
export async function nextStep() {
  const f = food.now!, last = f.step === steps().length - 1, [here] = steps()[f.step];
  if (here.includes('health') && settings().health_condition === null) return toast('Answer the health question first');
  if (here.includes('eating') && eatingChanged() && !await useEating()) return;
  if (here.includes('fasting') && fastChanged()) return useFast(finish);
  if (last) finish(); else goStep(f.step + 1);
}
function finish() {
  doneAsking();
  closeSheet('food');
  toast('Your meals are set');
}

/* ---- Who can use what ---- */
export interface Blocked { words: string; ask?: 'health' | 'year' }
export function blocked(what: string, adult: boolean): Blocked | null {
  const { health_condition: health, birth_year: year } = settings();
  if (health) return { words: `${what} isn't offered here because of your health answer. Ask your clinician.` };
  if (health === null) return { words: `Answer the health question before you choose ${what === 'Fasting' ? 'fasting' : 'this'}.`, ask: 'health' };
  if (!adult) return null;
  if (!year) return { words: `${what} is for adults under 65. Which year were you born?`, ask: 'year' };
  return +today().slice(0, 4) - year >= 65 ? { words: `From 65, ${what === 'Fasting' ? 'fasting' : 'this'} needs a clinician's advice first, so it isn't offered here.` } : null;
}
export const saveYear = (year: number | null) => year ? setMeals({ birth_year: year }) : Promise.resolve(false);

/* ---- The health question ---- */
export async function sayHealth(yes: boolean) {
  const { kcal_target, kcal_by_hand, eating_plans, fast_hours, health_condition } = settings();
  if (yes === health_condition) return;
  const loses = yes && (kcal_target && !kcal_by_hand || fast_hours || eating_plans.some(id => library()!.eating_plans.find(p => p.id === id)?.health_check));
  if (await setMeals({ health_condition: yes }, loses ? 'Saved. What no longer fits your answer is off' : 'Saved') && food.now) {
    const { plans, avoid, fast, from } = start(), draft = food.now;
    Object.assign(draft, { answer: null, why: '' }, loses ? { plans, avoid: draft.avoid.length ? draft.avoid : avoid, fast, from } : {});
  }
}

/* ---- Calories ---- */
const NO_LOSING: Record<string, string> = {
  low_weight: 'Your weight is low for your height, so the app doesn\'t help with losing weight. Choose stay steady or gain slowly. If you lost weight without trying, see a clinician.',
  near_low_weight: 'Your weight is close to low for your height, so the app doesn\'t help with losing more. Choose stay steady or gain slowly.',
  over_65: 'From 65, losing weight can also cost you muscle and strength. Ask a clinician or dietitian first. Here you can choose stay steady or gain slowly.'
};
export const noLosing = (reason: string | null) => NO_LOSING[reason || ''] || '';
export const changedBody = () => { Object.assign(food.now!, { answer: null, why: '', wrong: '' }); };
export async function workOut() {
  const f = food.now!, { body } = f;
  const missing = !body.sex ? 'Choose female or male.' : !body.birth_year ? 'Enter the year you were born.' : !body.height_cm ? 'Enter your height in cm.' : !body.weight_kg ? 'Enter your weight in kg.' : !body.activity ? 'Choose how active you are.' : '';
  Object.assign(f, { wrong: missing, answer: null, why: '' });
  if (missing) return;
  f.busy = true;
  try {
    const got = await call('POST', '/v1/meals/calories/check', $state.snapshot(body));
    Object.assign(f, { answer: got.answer, why: noLosing(got.why) });
  } catch (error) { f.wrong = why(error); }
  f.busy = false;
  if (f.answer || f.why) bring('#food-result');
}
export async function useAnswer() {
  const f = food.now!;
  if (await change('PUT', '/v1/meals/calories', $state.snapshot(f.body), 'Calories saved. Your portions follow')) Object.assign(f, { answer: null, why: '' });
}
export const saveByHand = (kcal: number) => change('PUT', '/v1/meals/calories', { kcal }, 'Calories saved. Your portions follow');
export const dropCalories = () => change('DELETE', '/v1/meals/calories', undefined, 'Target removed. Portions are standard again');

/* ---- What you eat ---- */
const same = (a: string[], b: string[]) => String([...a].sort()) === String([...b].sort());
export const eatingChanged = () => !same(food.now!.plans, settings().eating_plans) || !same(food.now!.avoid, settings().avoid);
export const flip = (list: string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];
// Keto has too few meals to go with another plan.
export function flipPlan(id: string) {
  const f = food.now!;
  f.plans = id === 'balanced' ? [] : id === 'keto' ? f.plans.includes('keto') ? [] : ['keto'] : flip(f.plans.filter(x => x !== 'keto'), id);
}
// The first thing in the way of the plans that are ticked.
export function planBlocked(): Blocked | null {
  const plans = library()!.eating_plans.filter(p => food.now!.plans.includes(p.id));
  for (const p of plans) { const wrong = p.health_check && blocked(p.name, p.under_65); if (wrong) return wrong; }
  return null;
}
export async function useEating() {
  const wrong = planBlocked();
  if (wrong) { toast('Check your eating plan first'); return false; }
  return setMeals({ eating_plans: $state.snapshot(food.now!.plans), avoid: $state.snapshot(food.now!.avoid) }, 'Saved. Your meals follow');
}

/* ---- Fasting ---- */
export const fastOf = (hours: number) => library()!.fasts.find(f => f.hours === hours);
export const fastChanged = () => food.now!.fast !== (settings().fast_hours || 0) || !!food.now!.fast && food.now!.from !== settings().eating_from;
export function pickFast(hours: number) {
  const f = food.now!, fast = fastOf(hours);
  f.fast = hours;
  if (fast) f.from = hours === settings().fast_hours ? settings().eating_from! : fast.from_minute;
}
// The last start that still ends by midnight.
export const lastStart = (hours: number) => Math.min(1200, 1440 - (fastOf(hours)?.eating_hours || 0) * 60);
export function moveFast(by: number) { const f = food.now!; f.from = Math.min(lastStart(f.fast), Math.max(240, f.from + by)); }
export const clashes = (hours: number) => !!fastOf(hours)?.strict && (settings().weight_goal === 'lose' && !!settings().kcal_target || settings().eating_plans.some(id => id === 'keto' || id === 'lowcarb'));
export function fastBlocked(): Blocked | null {
  if (!food.now!.fast) return null;
  return blocked('Fasting', true) || (lowWeight() ? { words: "Your weight is low for your height, so fasting isn't offered." } : clashes(food.now!.fast) ? { words: "A 20-hour fast doesn't go with losing weight, low carb or keto. Choose a shorter one." } : null);
}
export function useFast(then?: () => void) {
  const { fast, from } = food.now!, rule = fastOf(fast);
  if (fastBlocked()) return toast("These hours can't be used");
  const save = async () => { if (await setMeals(fast ? { fast_hours: fast, eating_from: from } : { fast_hours: 0 }, fast ? 'Your eating hours are set' : 'Fasting is off')) then?.(); };
  if (!rule?.strict || settings().fast_hours === fast) return save();
  ask({ title: `Start with a ${fast}-hour fast?`, body: 'This is a strict fast. Get used to 16 hours first. If you go on, plan two full meals and eat enough in them.', yes: `Use ${fast} hours`, no: 'Go back', onYes: save });
}
