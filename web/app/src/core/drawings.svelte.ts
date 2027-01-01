// Pictures of meals, drawn in the style of the app by a service elsewhere. Only for people who have it, and only after they said yes.
import { data } from './store.svelte';
import { changeMe } from './sync.svelte';

export const WHO = { gemini: { name: 'Google', days: 55 }, openai: { name: 'OpenAI', days: 30 } };
// Who would draw for this person. Nothing when they can't have drawings.
export const drawer = () => WHO[data.me?.drawing_service as keyof typeof WHO] as typeof WHO.gemini | undefined;
export const drawOn = () => !!drawer() && data.me!.draw_with === data.me!.drawing_service;
// Not asked yet, or asked about another company than the one that draws now.
export const drawUnasked = () => !!drawer() && !drawOn() && data.me!.draw_with !== 'no';
export const setDrawing = (on: boolean) => changeMe({ draw_with: on ? data.me!.drawing_service : 'no' });
export const sentWords = () => { const { name, days } = drawer()!; return `To make the drawing, the picture and the name you give the meal go to ${name}. Your name, the day and your figures don't. ${name} says it keeps them for up to ${days} days to check for misuse, and doesn't train on them. Keep people and papers out of the picture.`; };
