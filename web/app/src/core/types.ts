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
  increase?: { from: LoadedSet[]; to: LoadedSet } | null; easier_offer?: any;
}
export interface PersonTarget { user_id: string; target: Target; easy_set?: (LoadedSet & { weight_kg: number }) | null }
export interface Option { exercise_id: string; reason: string; sets: number; targets: PersonTarget[]; sharing?: string; keeps_pair?: boolean; [more: string]: any }
export interface Slot { planned_id: string; use: string; was: string; missing: string[]; too_hard: string[]; harder?: string | null; options: Option[] }
export interface Row { weight: number; reps: number; goal: number; done: boolean; guided?: boolean; own?: boolean }
export interface Way { minutes: number; sets: number[] }
export interface Draft {
  id: string | null; revision: number; label: string; mode: string; name: string; minutes: number; started_at: string | null; touched: number | null;
  warm_up?: string[]; people: { id: string; name: string }[]; slots: Slot[]; pairs: string[][]; ways: Way[]; way: Way | null; short: number;
  rows: Record<string, Record<string, Row[]>>; felt: Record<string, Record<string, string>>; turn: string; open: string | null; sent?: string | null; gone?: boolean;
}
export interface Done { id: string; label: string; mode?: string; name: string; performed_on: string; exercises: any[]; new_bests: any[]; [more: string]: any }
// An exercise in the workout in hand: what the catalogue says about it, with the targets.
export interface Exercise {
  id: string; name: string; equipment: string[]; unit: string; per_side: string; is_bodyweight: boolean; rep_min: number; rep_max: number; rest_sec: number; default_sets: number; tip: string;
  sets: number; targets: PersonTarget[]; slot: Slot; sharing?: string; keeps_pair?: boolean; one_dumbbell?: boolean; [more: string]: any;
}
export interface Choices {
  kept: Record<string, number>; swaps: Record<string, Record<string, string>>; together: boolean; sharing: string; timer: string; turnSec: number;
  hiddenDemos: Record<string, boolean>; cooled: string | null; seenTheirs: string | null; walkedTogether: string | null; [more: string]: any;
}
export interface SentWorkout { workout_id: string; name: string; performed_on: string; sets: number; new_bests: { exercise_id: string; weight_kg: number | null; reps: number }[] }
// cheered: workouts of theirs you cheered. shared: yours that you sent. cheers: the ones they cheered. workouts: theirs, sent to you and not looked at yet.
export interface Notes { cheered: string[]; shared: string[]; cheers: { workout_id: string; name: string; performed_on: string; seen: boolean }[]; workouts: SentWorkout[] }
export interface Data {
  me: Me | null; partner: any; gear: any; catalogue: any; plan: any; said: any[]; training: Record<string, any>; bests: any[];
  history: { list: any[]; next: string | null }; progress: any; recovery: { joined_on?: string; days: RecoveryDay[] } | null; sharing: any; invite: any; theirs: any; notes: Notes | null; inviteCode: string | null; linkCodes: Record<string, string>;
  draft: Draft | null; outbox: Record<string, any>; done: Done | null; earlier: Done[]; mePatch: any; days: Record<string, any>; stale: boolean; choices: Choices;
}
