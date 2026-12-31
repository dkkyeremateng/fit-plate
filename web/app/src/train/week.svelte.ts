// This week in workouts: your goal, and the days you trained.
import { data, justDone, today, weekOf } from '../core/store.svelte';
import { myDays } from '../core/progress.svelte';
export const goal = (): number => myDays()?.goals.workouts || data.plan?.workouts_a_week || 3;
export const trainedOn = (): string[] => myDays()?.workoutDays || [...data.history.list, ...justDone()].map(w => w.performed_on);
export const liftsNow = () => { const days = trainedOn(); return weekOf(today()).filter(d => days.includes(d)).length; };
