import { library, sideOf, type EatingPlan, type Meal } from '../core/food.svelte';
import { settings } from '../core/meals.svelte';
// The eating plans there are for this person. Some aren't for everyone with a health condition.
export const plansToShow = (): EatingPlan[] => (library()?.eating_plans || []).filter(p => !p.health_check || !settings().health_condition);
export const suits = (meal: Meal, plan: string) => !!meal.plans?.some(p => p.id === plan);
export function howIn(meal: Meal, plan: string) {
  const how = meal.plans?.find(p => p.id === plan)?.with, starch = sideOf(meal.side)?.short;
  return how === 'avocado' ? `with avocado instead of ${starch}` : how === 'small' ? starch ? `with a small portion of ${starch}` : 'in a small portion' : '';
}
