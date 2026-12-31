// This week in workouts: your goal, and the days you trained.
import { data, justDone, today, weekOf } from '../core/store.svelte';
import { myDays } from '../core/progress.svelte';
export const goal = (): number => myDays()?.goals.workouts || data.plan?.workouts_a_week || 3;
export const trainedOn = (): string[] => myDays()?.workoutDays || [...data.history.list, ...justDone()].map(w => w.performed_on);
export const liftsNow = (day = today()) => { const days = trainedOn(); return weekOf(day).filter(d => days.includes(d)).length; };
// All of them: two on one day are one day for the goal.
export const workoutsNow = () => { const week = weekOf(today()); return [...justDone(), ...data.history.list].filter(w => week.includes(w.performed_on)).length; };
