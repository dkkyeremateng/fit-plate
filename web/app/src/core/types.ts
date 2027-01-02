import type { Amount, Food, Keeping, Meal, MealTime, PlatePart, Size } from './food.svelte';
import type { RecoveryDay } from './recovery.svelte';

// The shapes that come from the API or are kept on the phone. Fields nobody reads are left out.
export interface Me {
  id: string; name: string; email: string; timezone: string; setup_done?: boolean;
  warm_up: boolean; cool_down: boolean; follow_along: boolean; pair_exercises: boolean; voice: boolean;
  countdowns: Record<string, number | null>; [more: string]: any;
}
export interface LoadedSet { weight_kg: number | null; reps: number; plates_per_end?: number[] | null }
export interface Target {
  exercise_id?: string; sets: LoadedSet[]; target_reps: number; last_time?: { workout_id: string; performed_on: string; sets: LoadedSet[] } | null;
  increase?: { from: LoadedSet[]; to: LoadedSet } | null; easier_offer?: any; weight_is_a_guess?: boolean;
}
type EasySet = (LoadedSet & { weight_kg: number }) | null;
// instead: what your partner does in that place, when only one of you trains with equipment.
export interface PersonTarget { user_id: string; target: Target; easy_set?: EasySet; instead?: { exercise_id: string; rep_min: number; rep_max: number; rest_sec: number; target: Target; easy_set?: EasySet } | null }
export interface Option { exercise_id: string; reason: string; sets: number; targets: PersonTarget[]; sharing?: string; keeps_pair?: boolean; [more: string]: any }
export interface Slot { planned_id: string; use: string; was: string; missing: string[]; too_hard: string[]; harder?: string | null; options: Option[] }
export interface Row { weight: number; reps: number; goal: number; done: boolean; guided?: boolean; own?: boolean }
export interface Way { minutes: number; sets: number[] }
export type HowHeavy = 'light' | 'right' | 'heavy';
// How a first weight was. at: the set they answered about. was: the sets after it, before the answer changed them.
export interface Tried { at: number; how: HowHeavy; note: string; was: Pick<Row, 'weight' | 'reps' | 'goal' | 'own'>[] }
export interface Draft {
  id: string | null; revision: number; label: string; mode: string; name: string; minutes: number; started_at: string | null; touched: number | null;
  warm_up?: string[]; people: { id: string; name: string }[]; slots: Slot[]; pairs: string[][]; ways: Way[]; way: Way | null; short: number;
  rows: Record<string, Record<string, Row[]>>; felt: Record<string, Record<string, string>>; turn: string; open: string | null; sent?: string | null; gone?: boolean;
  tried?: Record<string, Record<string, Tried>>; // not in a workout started before the app asked
}
export interface Done { id: string; label: string; mode?: string; name: string; performed_on: string; exercises: any[]; new_bests: any[]; [more: string]: any }
// An exercise in the workout in hand: what the catalogue says about it, with the targets.
export interface Exercise {
  id: string; name: string; equipment: string[]; unit: string; per_side: string; is_bodyweight: boolean; rep_min: number; rep_max: number; rest_sec: number; default_sets: number; tip: string;
  sets: number; targets: PersonTarget[]; slot: Slot; sharing?: string; keeps_pair?: boolean; one_dumbbell?: boolean; [more: string]: any;
}
export interface Choices {
  kept: Record<string, number>; swaps: Record<string, Record<string, string>>; together: boolean; sharing: string; timer: string; turnSec: number;
  hiddenDemos: Record<string, boolean>; cooled: string | null; seenTheirs: string | null; walkedTogether: string | null; shopFor: MarketList['id']; folded: Record<string, boolean>; reminder: { time: string; days: number[] } | null; [more: string]: any;
}
export interface SentWorkout { workout_id: string; name: string; performed_on: string; sets: number; new_bests: { exercise_id: string; weight_kg: number | null; reps: number }[] }
// cheered: workouts of theirs you cheered. shared: yours that you sent. cheers: the ones they cheered. workouts: theirs, sent to you and not looked at yet.
// meals: ones they say you had together, not answered yet. Missing in what a phone kept from before there were any.
export interface Notes { cheered: string[]; shared: string[]; cheers: { workout_id: string; name: string; performed_on: string; seen: boolean }[]; workouts: SentWorkout[]; meals?: MealOffer[]; corrections?: Correction[] }
// corrections: your partner changed a plate you shared after you took your part of it. id: their log. log_id: yours.
export interface Correction { id: string; log_id: string; date: string; name: string; figures: Holds }
// What a plate holds. Null is not known.
export interface Holds { kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }
// One plate two people ate from: all of it, and the part of whoever logged it.
export interface SharedPlate extends Holds { part: 'third' | 'half' | 'two_thirds' }
// figures: your part of a plate you shared.
export interface MealOffer { id: string; date: string; time_id: string | null; time_name: string; meal_id: string | null; name: string; photo: string | null; figures?: Holds | null; estimated?: boolean }
// A plate has a side in units, or a share of the whole portion when there is no side. Figures are missing on a partner's.
export interface Plate { side: string | null; amount: number; scale: number; kcal: number; protein_g: number; fat_g: number; carbs_g: number }
export type Dished = Pick<Plate, 'side' | 'amount' | 'scale'>;
export interface Misfit { why: 'avoided' | 'meat' | 'starch' | 'protein' | 'carbs' | 'unknown'; foods?: string[]; grams?: number }
export interface Planned { time_id: string; meal_id: string | null; plate: Plate | null; partner_plate: Dished | null; misfit: Misfit | null; cook_on?: string | null;
  out?: { kcal: number; known: boolean } | null; partner_out?: boolean } // out: you eat this one somewhere else, and what it counts as. Not in an answer kept from before you could
// A pot that feeds more than the meal it is cooked for. scale: servings in it, for everyone together.
export interface Use { date: string; time_id: string; from: 'fresh' | 'fridge' | 'freezer' }
export interface Pot { meal_id: string; cook_on: string; scale: number; uses: Use[] }
// with: the partner you had it with. partner_first: they logged it before you, so they aren't asked. offer: their log that this one answers, until it is sent.
// skipped: they didn't have it, and every figure is 0.
// Everything after `photo` is missing in what a phone kept from before it was there.
export interface MealLog extends Pictured { id: string; date: string; time_id: string | null; time_name: string; planned: boolean; meal_id: string | null; name: string; amount: 'half' | 'all' | 'more'; kcal: number | null; protein_g: number | null; carbs_g: number | null; photo?: string | null;
  fat_g?: number | null; with?: string | null; share_photo?: boolean; partner_first?: boolean; offer?: string; plate?: SharedPlate | null; skipped?: boolean; eaten_at?: number | null; estimated?: boolean; label?: LogLabel | null; out?: boolean } // eaten_at: minutes after midnight, when they said so. estimated: the figures were worked out from a picture. out: eaten out or not after all, until it is sent
// What the label of something bought says for 100 g or ml, and how much is in one.
export interface LogLabel { from: 'label' | 'known'; unit: 'g' | 'ml'; size: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number }
// A photo, and the drawing made from it. drawn: the drawing takes its place, once there is one.
export interface Pictured { photo?: string | null; drawn?: boolean; drawing?: { state: 'waiting' | 'ready' | 'failed'; tag: string | null } | null }
export interface MealSettings {
  health_condition: boolean | null; sex: string | null; birth_year: number | null; height_cm: number | null; activity: string | null; weight_goal: string; kcal_target: number | null; kcal_by_hand: boolean; kcal_floor: number;
  hide_kcal: boolean; eating_plans: string[]; avoid: string[]; meal_times: MealTime[]; hours: Record<string, number>; fast_hours: number | null; eating_from: number | null;
  later_start?: { date: string; from: number } | null; // one day they start eating later, after a late meal. Not in an answer kept from before it was there
  usual_out?: { time_id: string; days: number[] }[]; // the meals you eat out every week. 1 is Monday. The same
}
export interface Figures { kcal: number; protein_g: number; fat_g: number; carbs_g: number }
export interface CheckIn { state: 'care' | 'none' | 'low' | 'waiting' | 'data' | 'ready'; due_on: string | null; recent_days: number; earlier_days: number; weekly_kg: number; from_kcal: number; to_kcal: number; why: string | null; see: string | null }
export type Taste = 'more' | 'usual' | 'never'; // how often someone wants a meal planned
export interface Meals {
  today: string; settings: MealSettings; numbers: boolean; day: Figures | null; carb_limit_g: number | null; check_in: CheckIn;
  kitchen: { shared: boolean; ask: 'me' | 'partner' | null; times: (MealTime & { me: boolean; partner: boolean })[]; cooking?: { every: number; from: string | null; next: string | null; has_freezer: boolean } };
  pots?: Pot[]; // like cooking, not in an answer kept from before there was a choice
  weeks: { monday: string; misfits: number; days: { date: string; meals: Planned[]; less_kcal?: number }[] }[]; // less_kcal: how much smaller your meals at home are for meals out
  sizes: Record<string, { plates: Record<string, Plate>; misfit: Misfit | null; suits_partner: boolean | null }>; logs: MealLog[];
  had_before?: MealLog[]; tastes?: Record<string, { me: Taste | null; partner: Taste | null }>; // not in an answer from before you could say so
  own?: Own; // not in an answer kept from before people could add their own
}
export interface TheirMeals { today: string; days: { date: string; meals: { time_name: string; meal_id: string | null; name?: string }[] }[] }
// What your kitchen added: each as it is in the library, and as it was typed.
export interface TypedFood {
  name: string; category: string; count: string; raw?: string; has: string[]; like?: string; packet?: { kcal: number; protein: number; fat: number; carbs: number }; grams?: number; keep?: Keeping;
}
export interface TypedMeal { name: string; suits: Size; serves: number; foods: Amount[]; side?: string; steps: string[]; minutes: number; planned: boolean; look?: string; ahead?: number; from?: string; instead?: boolean; plate?: PlatePart[]; ready?: TypedReady } // from: the meal it started from. instead: and the app plans it where it would plan that one
// Something nobody cooks. values: for 100 g or ml with a size, or else for all of it.
export interface TypedReady { values?: { kcal: number; protein: number; fat: number; carbs: number }; size?: number; has: string[]; keep: Keeping }
// The last time someone here asked to add it for everyone.
export interface Asked { state: 'waiting' | 'added' | 'refused' | 'removed'; mine: boolean; asked_on: string; answered_on: string | null; reason: string | null }
export interface Own { foods: { food: Food; typed: TypedFood; request?: Asked | null }[]; meals: { meal: Meal; food?: Food; typed: TypedMeal; photo: string | null; drawn?: boolean; drawing?: Pictured['drawing']; request?: Asked | null }[] }
// For the people who check: what waits, the last answers, and what everyone has.
export interface Alike { id: string; name: string }
export interface CheckFood { food: Food; typed: TypedFood; alike: Alike[] }
export interface CheckMeal { meal: Meal; typed: TypedMeal; alike: Alike[] }
export interface Request { id: string; version: number; from: string; asked_on: string; meal: CheckMeal | null; foods: CheckFood[] }
export interface Answer { id: string; kind: 'food' | 'meal'; name: string; from: string; asked_on: string; answered_on: string | null; answered_by: string | null; state: 'added' | 'refused' | 'removed'; reason: string | null }
export interface SharedItem { added_on: string; added_by: string | null; changed_on: string | null; meal: CheckMeal | null; food: CheckFood | null }
export interface Review { waiting: Request[]; answered: Answer[]; shared: SharedItem[] }
// A row of the market list. Whoever ticks it has `amount` in all. `before` belongs to an earlier trip. Empty fields are left out.
export interface MarketRow {
  id: string; name?: string; category?: string; list: string; weekly?: boolean; amount: number; before?: number; bought?: number; enough?: number; total?: number;
  buy_on?: string; cook_by?: string; keep_out?: number; keep?: Keeping & { own: boolean };
  for?: string[]; // the meals a kitchen basic is only here for
  home?: number; // how much less it is, because they have that
}
export interface MarketList {
  id: 'week' | 'next' | 'two' | 'month'; tick_list: string; from: string; to: string; days: number | null; started_on: string | null; ran_out_on: string | null;
  rows: MarketRow[]; covered: string[]; covered_by: string[]; short: string | null; at_home?: string[]; // left out, because they have enough
}
export interface AtHome { food_id: string; amount: number; on: string; left: number; pack: boolean }
export interface Market {
  today: string; shared: boolean; has_freezer: boolean; shop_for?: 'week' | 'two' | 'month'; fewer_foods?: boolean; lists: MarketList[];
  keeps: { food_id: string; keep: Keeping | null; waits: boolean }[]; basics: { food_id: string; every_weeks: number; ticked: boolean; by_meal?: boolean; next_on: string | null }[];
  home?: AtHome[]; // not in an answer from before they could count what they have
  never?: string[]; // basics they don't buy. Like by_meal, not in an answer kept from before meals could bring one
}
export interface MarketTick { bought: number; on: string }
export interface Extra { list: string; name: string; category: string }
export interface Data {
  market: Market | null; marketTicks: Record<string, MarketTick>; marketExtras: Record<string, Extra | null>;
  meals: Meals | null; theirMeals: TheirMeals | null; mealLogs: Record<string, MealLog | null>; mealPics: Record<string, string>; held: Record<string, string>; mealsAsked: boolean;
  me: Me | null; partner: any; gear: any; catalogue: any; plan: any; said: any[]; training: Record<string, any>; bests: any[];
  history: { list: any[]; next: string | null }; progress: any; recovery: { joined_on?: string; days: RecoveryDay[] } | null; sharing: any; invite: any; theirs: any; notes: Notes | null; inviteCode: string | null; linkCodes: Record<string, string>;
  draft: Draft | null; outbox: Record<string, any>; done: Done | null; earlier: Done[]; mePatch: any; days: Record<string, any>; stale: boolean; choices: Choices;
}
