// Figures and recipes from a picture of a meal, by a service elsewhere. Only for people who have it, only after they said yes, and only
// when they tap for it. The service says what is on the plate and about how much. The API works out the figures, and the person corrects the amounts.
import { call, Failed } from './api';
import { WHO } from './drawings.svelte';
import type { PlatePart } from './food.svelte';
import { data } from './store.svelte';
import { changeMe, sync } from './sync.svelte';

export const looker = () => WHO[data.me?.estimate_service as keyof typeof WHO] as typeof WHO.gemini | undefined;
export const lookOn = () => !!looker() && data.me!.estimate_with === data.me!.estimate_service;
// Not asked yet, or asked about another company than the one that looks now.
export const lookUnasked = () => !!looker() && !lookOn() && data.me!.estimate_with !== 'no';
export const setLooking = (on: boolean) => changeMe({ estimate_with: on ? data.me!.estimate_service : 'no' });
export const lookWords = () => { const { name, days } = looker()!; return `When you ask for a name, a description, figures or a recipe, the picture, the name of the meal and what you type to correct it go to ${name}. Your name, the day and your own figures don't. ${name} says it keeps them for up to ${days} days to check for misuse, and doesn't train on them. Keep people and papers out of the picture.`; };

// label: what the maker prints on a packet or bottle, for 100 g or ml. Read in the picture, or known by the service.
export interface Label { from: 'label' | 'known'; unit: 'g' | 'ml'; kcal: number; protein_g: number; carbs_g: number; fat_g: number }
export interface Food { name: string; grams: number; label?: Label; parts: { food: string; grams: number }[]; left_out: string[]; kcal: number; protein_g: number; carbs_g: number; fat_g: number }
export interface Look { foods: (Food & { now: number | null })[] | null; questions: string[]; answers: string[]; said: string; busy: '' | 'look' | 'fix'; wrong: string; naming: Naming; made: string } // now: the grams they changed it to. made: the name it was made for
export interface Draft { suits: 'breakfast' | 'main' | 'snack'; serves: number; foods: { food: string; amount: number }[]; side: string; steps: string[]; minutes: number; missing: string[]; unsure: string[]; plate?: PlatePart[] }
// What it could be called. given: the one that was filled in from these, to know if they typed another.
export interface Naming { names: string[]; given: string; busy: boolean; wrong: string }
export const newNaming = (): Naming => ({ names: [], given: '', busy: false, wrong: '' });
export const newLook = (): Look => ({ foods: null, questions: [], answers: [], said: '', busy: '', wrong: '', naming: newNaming(), made: '' });

const WAIT = 65e3; // a little longer than the API waits itself
async function send<T>(path: string, body: unknown): Promise<T> {
  if (data.mePatch) await sync(); // they said yes a moment ago
  return call('POST', path, body, WAIT);
}
function form(name: string, picture: Blob) {
  const f = new FormData();
  if (name) f.append('name', name.trim());
  f.append('picture', picture, 'meal.jpg');
  return f;
}
export const lookWrong = (error: unknown) => error instanceof Failed ? error.status === 0 ? 'No answer. Check your connection and try again.' : error.fields[0]?.message || error.message : 'That didn\'t work. Try again, or fill it in yourself.';
// Names for a picture. True when there are some.
export async function findNames(naming: Naming, picture: Blob) {
  if (naming.busy) return false;
  Object.assign(naming, { names: [], busy: true, wrong: '' });
  try { naming.names = (await send<{ names: string[] }>('/v1/meals/name', form('', picture))).names; return true; }
  catch (error) { naming.wrong = error instanceof Failed && error.code === 'no_food' ? error.message : `We have no name for it now. ${error instanceof Failed && !error.status ? 'Check your connection, or type' : 'Type'} what it is yourself.`; return false; }
  finally { naming.busy = false; }
}
// What is on the plate, in words.
export const describePlate = async (name: string, picture: Blob) => (await send<{ plate: PlatePart[] }>('/v1/meals/plate', form(name, picture))).plate;
export const writeRecipe = (name: string, picture: Blob) => send<Draft>('/v1/kitchen/recipe', form(name, picture));

async function fill(look: Look, busy: 'look' | 'fix', get: () => Promise<{ foods: Food[]; questions: string[] }>) {
  if (look.busy) return false;
  Object.assign(look, { busy, wrong: '' });
  try {
    const { foods, questions } = await get();
    Object.assign(look, { foods: foods.map(f => ({ ...f, now: f.grams })), questions, answers: questions.map(() => ''), said: '' });
    return true;
  } catch (error) { look.wrong = lookWrong(error); return false; } finally { look.busy = ''; }
}
export async function estimate(look: Look, name: string, picture: Blob) {
  if (!await fill(look, 'look', () => send('/v1/meals/estimate', form(name, picture)))) return false;
  look.made = name.trim();
  return true;
}
// Each food as it is now, with everything in it in the same proportion.
const asNow = ({ now, ...f }: Food & { now: number | null }): Food => { const by = (now || 0) / f.grams; return { ...f, grams: now || 0, parts: f.parts.map(p => ({ ...p, grams: p.grams * by })), kcal: f.kcal * by, protein_g: f.protein_g * by, carbs_g: f.carbs_g * by, fat_g: f.fat_g * by }; };
const counted = (look: Look) => ($state.snapshot(look.foods) || []).map(asNow).filter(f => f.grams > 0);
// What they said about it: their answers, each with its question, and anything else.
export const saidOf = (look: Look) => [...look.questions.map((q, i) => look.answers[i]?.trim() && `Question: ${q} Answer: ${look.answers[i].trim()}.`), look.said.trim()].filter(Boolean).join(' ');
export const correct = (look: Look, name: string) => fill(look, 'fix', () => send('/v1/meals/estimate/correct', { name: name.trim(), foods: counted(look), said: saidOf(look) }));
export const hasValues = (f: Food) => !!f.label || f.parts.length > 0;
export const LABEL = { label: 'From the label in your picture', known: 'The usual figures for this product. Check them with the label' };
export interface Totals { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
// What the foods we know come to. Null when there are none of those, which isn't the same as nothing at all.
export function totals(look: Look): Totals | null {
  if (!counted(look).some(hasValues)) return null;
  const sum = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => counted(look).reduce((n, f) => n + f[key], 0);
  return { kcal: Math.min(5000, Math.round(sum('kcal') / 10) * 10), protein: Math.min(500, Math.round(sum('protein_g'))), carbs: Math.min(1000, Math.round(sum('carbs_g'))), fat: Math.min(500, Math.round(sum('fat_g'))) };
}
