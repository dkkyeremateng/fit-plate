// What suits today. Today, Train and Recovery all ask here, so they always say the same. It is only advice: training is always one tap away.
import { begin, gentleDone, stretching } from './gentle.svelte';
import { nextWords, offToday } from './days.svelte';
import { lengthsToday } from './pace.svelte';
import { areOrIs, keep, muscles, recoveryOn, restingToday, suitsToday, theseMuscles, whenWords } from './recovery.svelte';
import { doneToday, shortToday, underWay, workout } from './session.svelte';
import { SHORT_NIGHT } from './rested';
import { closeSheet, isOpen, openTab } from './ui.svelte';
import { setShort, startWorkout } from './workout.svelte';

// again: done once today already, so it doesn't ask for it any more.
export interface Do { words: string; act: () => void; again?: boolean }
// brief: one line for Today and Train. Without it, train as planned. wait: training now is against the advice, or not on one of their days. better: when it suits.
export interface Advice { title: string; text: string; brief?: string; wait?: 'resting' | 'chosen' | 'off'; better?: string; go: Do; also?: Do }

const goTrain = (words: string): Do => ({ words, act: () => openTab('workout') });
const stretch = (): Do => ({ words: gentleDone('stretch') ? 'Stretch again' : `Stretch for ${stretching.minutes} min`, act: () => begin('stretch'), again: gentleDone('stretch') });
export function restToday() {
  keep({ rest_day: true });
  if (isOpen('block')) closeSheet('block');
}
// A day without a workout, unless they start one.
export const restful = (wait?: Advice['wait']) => wait === 'chosen' || wait === 'off';
export const trainWords = (wait?: Advice['wait']) => wait === 'chosen' ? 'Train after all' : wait === 'off' ? 'Train today' : wait ? 'Train anyway' : 'Start workout';
// 20 minutes, or the longest there is under that.
function shorter() {
  const lengths = lengthsToday();
  setShort(lengths.find(n => n <= 20) || lengths[0]);
  openTab('workout');
}

const now = $derived.by((): Advice => {
  if (underWay()) return { title: 'Your workout is open', text: 'Finish it first. Your muscles update as soon as it is saved.', go: goTrain('Carry on') };
  const { name } = workout(), suits = suitsToday(), later = suits.kind === 'rest' ? whenWords(suits.from) : '', better = later && `${name} suits you better from ${later}.`;
  if (doneToday()) return { title: 'You trained. Now rest', text: better ? `Next is ${name}. It suits you better from ${later}.` : `Next is ${name}.`, go: stretch() };
  if (restingToday()) return { title: 'Your rest day', brief: 'Your workout waits for you.', text: `You chose to rest today. ${name} waits for you.`, wait: 'chosen', go: stretch(), also: { words: trainWords('chosen'), act: startWorkout } };
  if (offToday()) return { title: 'No workout planned today', brief: `${name} is next, ${nextWords()}.`, text: `${name} is next, ${nextWords()}. ${later ? `The muscles it uses suit it better from ${later}.` : 'You can also do it today, if that suits you better.'}`, wait: 'off', go: stretch(), also: { words: trainWords('off'), act: startWorkout } };
  if (suits.kind === 'rest') return { title: 'An easier day suits you', brief: better, text: `${theseMuscles(suits.muscles)} ${areOrIs(suits.muscles)} still resting. ${better}`, wait: 'resting', better: `Better from ${later}`, go: stretch(), also: { words: trainWords('resting'), act: startWorkout } };
  if (suits.kind === 'light') {
    const why = (recoveryOn()?.sleep_hours ?? 9) <= SHORT_NIGHT ? 'That was a short night.' : 'You feel tired.';
    if (shortToday()) return { title: 'Keep it light today', text: `${why} You picked a shorter workout, and that still counts.`, go: goTrain('Go to your workout'), also: stretch() };
    if (!lengthsToday().length) return { title: 'Keep it light today', brief: `${why} Take longer rests, and stop early if you need to.`, text: `${why} Take longer rests, and stop early if you need to.`, go: goTrain('Go to your workout'), also: stretch() };
    return { title: 'Keep it light today', brief: `${why} A shorter workout still counts.`, text: `${why} A shorter workout still counts, and so does a walk.`, go: { words: 'See a shorter workout', act: shorter }, also: stretch() };
  }
  const sore = suits.muscles.filter(id => muscles()[id].sore);
  if (suits.kind === 'easy' && sore.length) return { title: 'Ready, if you start light', text: `${theseMuscles(sore)} ${areOrIs(sore)} a bit sore. Use lighter weights for the first sets, and stop if it gets worse.`, go: goTrain('Go to your workout'), also: stretch() };
  if (suits.kind === 'easy') return { title: 'Ready, if you start easy', text: `${theseMuscles(suits.muscles)} ${areOrIs(suits.muscles)} nearly rested for ${name}. A warm-up helps.`, go: goTrain('Go to your workout'), also: stretch() };
  return { title: 'Ready to train', text: `${name} uses muscles that have had their rest.`, go: goTrain('Go to your workout'), also: stretch() };
});
export const adviceNow = () => now;
// Only when it differs from training as planned.
export const adviceToday = () => now.brief ? now : null;
