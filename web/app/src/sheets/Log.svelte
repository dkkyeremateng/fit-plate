<script lang="ts" module>
  // What you had: the planned meal or something else, how much of it, and a picture if you like. Only you see it, apart from the name of a meal you had with your partner, and their part of a plate you shared.
  import { mealOf, type Meal } from '../core/food.svelte';
  import { clock, eatingHours, fullName, logged, lowWeight, mealHours, minuteNow, myTimes, numbers, pictureUrl, planned, plateFor } from '../core/meals.svelte';
  import { newLook, type Look } from '../core/estimates.svelte';
  import { pictureAt, shrink } from '../core/photos';
  import { addDays, data, today } from '../core/store.svelte';
  import type { LogLabel, MealLog, MealOffer, Plate, SharedPlate } from '../core/types';
  import { ask, closeSheet, onlyOnce, openSheet, toast } from '../core/ui.svelte';
  import { newID } from '../core/session.svelte';
  import { lower } from '../core/words';
  // What one whole portion holds.
  interface Base { meal_id: string | null; name: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }
  interface Draft {
    old: MealLog | null; date: string; time_id: string | null; time_name: string; plan: Base | null; what: 'plan' | 'other' | 'skip'; was: Base | null; meal_id: string; name: string; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null;
    out: boolean; wasOut: boolean; who: string; together: boolean; show: boolean; shared: boolean; share: SharedPlate['part']; offer: MealOffer | null; extra: string; // out: eaten out. who: the partner it can be with. show: they may see the picture. shared: the figures are of one plate for two, and share is your part of it
    amount: MealLog['amount']; picture: Blob | null | undefined; url: string; wrong: string; busy: boolean;
    eaten: string | null; opened: string; // when they finished eating, as in a time box. Null until they touch it. opened: the time it was then
    look: Look; guess: string; // guess: the figures that were estimated, to know if they were changed by hand since
    of: string; label: LogLabel | null; byHand: boolean; when: boolean; // of: the meal that is being logged, when they came from its own page. label: of something they had before, to keep with this one. byHand, when: the rows for the figures and the time are open
    first: string; loading: boolean; coming: Promise<unknown> | null; theirs: boolean; // theirs: the picture is your partner's, so nothing of yours. first: what was typed when it opened. loading: a picture is being made ready. coming: your partner's picture
  }
  const open = $state<{ now: Draft | null }>({ now: null });
  const PART = { third: 1 / 3, half: 1 / 2, two_thirds: 2 / 3 };
  const BY = { half: 0.5, all: 1, more: 1.5 };
  export function openLog(day: string, time: string | null) {
    const old = time ? logged(day, time) : undefined;
    if (old) return editLog(old);
    begin(null, day, time, time ? myTimes().find(t => t.id === time)?.name || 'Meal' : 'Extra');
  }
  // From the page of a meal: now, at the meal time it goes with, or as something extra when those are logged.
  export function openLogOf(meal: Meal) {
    const hours = mealHours(today()), now = minuteNow(), off = (id: string) => Math.abs((hours[id] ?? 0) - now);
    const time = freeTimes(today()).filter(t => meal.suits.includes(t.size) && off(t.id) < 180).sort((a, b) => off(a.id) - off(b.id))[0];
    logOf(meal.id, today(), time?.id || null);
  }
  export const freeTimes = (day: string) => myTimes().filter(t => !logged(day, t.id));
  // Another day or time starts it again. What they filled in stays.
  export function logOf(of: string, date: string, time: string | null) {
    const was = open.now;
    begin(null, date, time, time ? myTimes().find(t => t.id === time)?.name || 'Meal' : 'Extra', null, 'Log a meal');
    const d = open.now!;
    Object.assign(d, { of, ...(d.plan?.meal_id === of ? { what: 'plan' } : { what: 'other', meal_id: of }) });
    d.first = typedIn(d);
    if (was?.of) for (const key of ['picture', 'url', 'together', 'show', 'amount', 'eaten', 'loading'] as const) (d as any)[key] = was[key];
  }
  // A meal your partner says you had together. The amount and the figures are your own, and start as your part if you shared a plate.
  export function openOffer(offer: MealOffer) {
    const mine = myTimes().find(t => t.id === offer.time_id), there = mine && logged(offer.date, mine.id), taken = !!there && !there.skipped, time = taken ? undefined : mine;
    begin(null, offer.date, time?.id || null, time?.name || 'Extra', offer);
    const now = open.now!;
    if (taken) now.extra = `You already logged ${lower(mine.name)}, so this goes in as something extra.`;
    if (offer.photo) now.coming = fetch(`/v1/partner/notes/meals/${offer.id}/photo?v=${offer.photo}`).then(async answer => {
      const picture = answer.ok && await shrink(await answer.blob());
      if (picture && open.now === now && now.picture === undefined && !now.loading) Object.assign(now, { picture, url: URL.createObjectURL(picture), theirs: true });
    }).catch(error => console.warn('Their picture could not be fetched', error));
  }
  // Nothing, when some food values of the meal aren't known.
  const figures = (meal: Meal, plate: Plate) => meal.unknown ? { kcal: null, protein_g: null, carbs_g: null, fat_g: null } : { kcal: plate.kcal, protein_g: plate.protein_g, carbs_g: plate.carbs_g, fat_g: plate.fat_g };
  const boxOf = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`, minuteOf = (box: string) => { const [h, m] = box.split(':').map(Number); return h * 60 + m; };
  // Asked while they fast, or to change what they said: today, or in the morning after.
  function asksWhen(d: Draft) {
    if (d.what === 'skip' || !eatingHours() || lowWeight()) return false;
    if (d.old?.eaten_at != null) return true;
    const minute = minuteOf(d.opened), eat = eatingHours(today())!;
    return d.date === today() ? minute < eat.from || minute >= eat.to : d.date === addDays(today(), -1) && minute < eat.from;
  }
  // A new one of today starts at the time it is now, or at its usual hour when the hour of the next meal has come: then they log it late. Nobody knows when they had an older one.
  function startsAt(d: Draft) {
    const hours = mealHours(d.date), own = d.time_id ? hours[d.time_id] : undefined, minute = minuteOf(d.opened);
    return own !== undefined && own < minute && Object.values(hours).some(h => h > own && h <= minute) ? boxOf(own) : d.opened;
  }
  const eatenOf = (d: Draft) => d.eaten ?? (d.old && !d.old.skipped ? d.old.eaten_at != null ? boxOf(d.old.eaten_at) : '' : d.date === today() ? startsAt(d) : '');
  const figuresOf = (d: Draft) => [d.kcal, d.protein, d.carbs, d.fat].join('|');
  // What would be lost by leaving now.
  const typedIn = (d: Draft) => [d.eaten, d.meal_id, d.name.trim(), d.kcal, d.protein, d.carbs, d.fat, d.amount, d.together, d.show, d.shared, d.share, d.out].join('|');
  function stay() {
    const d = open.now;
    if (!d) return false;
    if (d.busy) return true; // it is being saved, and closes by itself
    if (typedIn(d) === d.first && !d.loading && !(d.picture && !d.theirs) && d.picture !== null) return false;
    ask({ title: 'Leave without saving?', body: 'What you filled in for this meal is lost.', yes: 'Leave', no: 'Keep editing', onYes: () => closeSheet('log') });
    return true;
  }
  export const editLog = (log: MealLog) => begin(log, log.date, log.time_id, log.time_name);
  function begin(old: MealLog | null, date: string, time_id: string | null, time_name: string, offer: MealOffer | null = null, title = '') {
    const whole = (n?: number | null) => n === null || n === undefined ? null : n / BY[old!.amount], had = old?.skipped ? null : old; // a skipped one says nothing about what they had
    const was = had && { meal_id: had.meal_id, name: had.name, kcal: whole(had.kcal), protein_g: whole(had.protein_g), carbs_g: whole(had.carbs_g), fat_g: whole(had.fat_g) };
    const now = time_id ? planned(date, time_id) : undefined, meal = mealOf(now?.meal_id || (old?.skipped ? old.meal_id : null)), plate = now?.plate || old?.skipped && meal && plateFor(meal);
    const plan = had?.planned ? was : meal && plate ? { meal_id: meal.id, name: fullName(meal, plate.side), ...figures(meal, plate) } : null;
    const from = offer || (had && !had.planned ? had : null), other = !!from && !(offer && plan?.meal_id && plan.meal_id === offer.meal_id), listed = mealOf(from?.meal_id)?.id || '', typed = !other || listed ? null : had ? had.with && had.plate || had : numbers() ? offer?.figures : null;
    open.now = {
      old, date, time_id, time_name, plan, was, what: old?.skipped ? 'skip' : other || !plan ? 'other' : 'plan', meal_id: other ? listed : '', name: other && !listed ? from!.name.slice(0, 60) : '',
      kcal: typed?.kcal ?? null, protein: typed?.protein_g ?? null, carbs: typed?.carbs_g ?? null, fat: typed?.fat_g ?? null,
      out: old?.out ?? !!now?.out, wasOut: !!now?.out, who: old?.with || data.partner?.name || '', together: !!offer || !!old?.with, show: !!old?.share_photo, shared: !!(old?.with && old.plate), share: old?.plate?.part || 'half', offer, extra: '', amount: old?.amount || 'all', picture: undefined, url: old ? pictureUrl(old) : '', wrong: '', busy: false, eaten: null, opened: boxOf(minuteNow()), look: newLook(), guess: '', of: '', label: from === had ? had?.label || null : null, byHand: false, when: false, first: '', loading: false, coming: null, theirs: false
    };
    if (old?.estimated || typed && offer?.estimated) open.now.guess = figuresOf(open.now);
    open.now.byHand = !!open.now.guess ? false : figuresOf(open.now) !== '|||';
    open.now.first = typedIn(open.now);
    openSheet('log', { title: title || (time_name === 'Extra' ? 'Something else you had' : time_name), close: 'Cancel', stay, onClose() { if (open.now?.picture) URL.revokeObjectURL(open.now.url); open.now = null; } });
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { drawer, drawOn, drawUnasked } from '../core/drawings.svelte';
  import { looker, lookOn, lookUnasked } from '../core/estimates.svelte';
  import { hasArt } from '../core/food.svelte';
  import { AMOUNTS, clockWords, everyLog, hadLately, logTitle, removeLog, saveLog, settings } from '../core/meals.svelte';
  import { makesRoom } from '../core/out.svelte';
  import { niceDay } from '../core/store.svelte';
  import { listWords } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import Dish from '../parts/Dish.svelte';
  import Radio from '../parts/Radio.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import NumInput from '../parts/NumInput.svelte';
  import DrawAsk from '../parts/DrawAsk.svelte';
  import Estimate from '../parts/Estimate.svelte';
  import Fold from '../parts/Fold.svelte';
  import Icon from '../parts/Icon.svelte';
  import Named from '../meals/Named.svelte';
  import LogDraw from '../parts/LogDraw.svelte';
  import LogPic from '../parts/LogPic.svelte';
  const d = $derived(open.now), quiet = $derived(!numbers()), first = $derived(!!d && (!!d.offer || !!d.old?.partner_first)); // first: they logged it before you
  // Only a meal that was typed in: one from the list has a portion for each of you already.
  const typed = $derived(!!d && d.what === 'other' && !d.meal_id), split = $derived(!!d && typed && d.together && d.shared && !first);
  // Its drawing: the one the app has, or one made from a new picture after they save.
  const ours = $derived(!!d && hasArt(d.what === 'plan' ? d.plan?.meal_id : d.meal_id)), kept = $derived(d?.old && d.picture === undefined ? everyLog().find(l => l.id === d.old!.id) : undefined);
  const PARTS: [SharedPlate['part'], string][] = [['third', 'A third'], ['half', 'Half'], ['two_thirds', 'Two thirds']];
  const mine = $derived(d ? ([[d.kcal, ' kcal'], [d.protein, ' g protein'], [d.carbs, ' g carbs'], [d.fat, ' g fat']] as [number | null, string][]).filter(([n]) => n !== null).map(([n, unit]) => Math.round(Math.round(n!) * PART[d.share]) + unit) : []);
  const days = $derived(d ? [...new Set([...Array(7).keys()].map(n => addDays(today(), -n)).concat(d.date))].sort().reverse() : []);
  // Filled in from the last time they had it. For what was typed in, that is what they had themselves then.
  const lately = $derived(d && !d.offer && !d.old ? hadLately(d.date).filter(l => !d.plan?.meal_id || l.meal_id !== d.plan.meal_id).slice(0, 6) : []);
  let typing = $state(false), est = $state<ReturnType<typeof Estimate>>(); // typing: they are looking for the name
  const size = $derived(myTimes().find(t => t.id === d?.time_id)?.size);
  // Their pictures are looked at, or they haven't been asked yet.
  const looks = $derived(!!d && typed && !quiet && !d.offer?.figures && !!looker() && (lookOn() || lookUnasked()));
  const waiting = $derived(!!d?.look.busy && typed);
  // Who gets the pictures, in one sentence.
  const sent = $derived([...(drawOn() && !ours ? [[drawer()!.name, 'draws']] : []), ...(looks && lookOn() ? [[looker()!.name, 'looks at for you']] : [])] as [string, string][]);
  const sentWords = $derived(sent.length === 2 && sent[0][0] === sent[1][0] ? ` ${sent[0][0]} gets the ones it ${sent[0][1]} or ${sent[1][1]}.` : sent.map(([who, does]) => ` ${who} gets the ones it ${does}.`).join(''));
  const isAgain = (l: MealLog) => !!d && (mealOf(l.meal_id) ? d.meal_id === l.meal_id : !d.meal_id && d.name === l.name);
  function again(l: MealLog) {
    const whole = (n?: number | null) => typeof n === 'number' ? Math.round(n / BY[l.amount]) : null, listed = mealOf(l.meal_id)?.id || '';
    Object.assign(d!, { what: 'other', wrong: '', meal_id: listed, amount: 'all', shared: false, ...(listed ? { name: '', kcal: null, protein: null, carbs: null, fat: null } : { name: l.name, kcal: whole(l.kcal), protein: whole(l.protein_g), carbs: whole(l.carbs_g), fat: whole(l.fat_g) }) });
    Object.assign(d!, { look: newLook(), guess: l.estimated ? figuresOf(d!) : '', label: l.label || null, byHand: !l.estimated && figuresOf(d!) !== '|||' });
    typing = false;
  }
  async function add(event: Event & { currentTarget: HTMLInputElement }) {
    const box = event.currentTarget, file = box.files?.[0], mine = open.now;
    if (!file || !mine) return;
    Object.assign(mine, { wrong: '', loading: true });
    try {
      const picture = await shrink(file);
      if (open.now !== mine) return; // closed while it was loading
      if (mine.picture) URL.revokeObjectURL(mine.url);
      if (mine.look.naming.given && mine.name === mine.look.naming.given) mine.name = ''; // that was the name of the picture before this one
      Object.assign(mine, { picture, url: URL.createObjectURL(picture), look: newLook(), label: null, theirs: false });
      // The name and the figures come from it. What they typed themselves stays.
      if (looks && (figuresOf(mine) === '|||' || figuresOf(mine) === mine.guess)) { await tick(); est?.go(); }
    } catch { mine.wrong = "That picture couldn't be opened. Try another one."; }
    mine.loading = false;
    box.value = ''; // so the same one can be chosen again
  }
  // The picture itself, for an estimate: a new one, or the one that was saved.
  const photo = async () => d!.picture ? $state.snapshot(d!.picture) as Blob : pictureAt(d!.url);
  function drop() {
    if (d!.picture) URL.revokeObjectURL(d!.url);
    Object.assign(d!, { picture: d!.old && pictureUrl(d!.old) ? null : undefined, url: '', look: newLook(), label: null });
  }
  // What the label said, when it is only that one thing. With other words or another picture it is something else.
  function labelOf(d: Draft): LogLabel | null {
    const { foods, made } = d.look, one = foods?.length === 1 ? foods[0] : undefined;
    if (!foods) return d.label;
    return one?.label && made === d.name.trim() ? { ...one.label, size: Math.min(5000, Math.max(1, one.grams)) } : null;
  }
  // The whole portion of what was chosen.
  function base(d: Draft): Base | string {
    if (d.what === 'plan') return d.plan!;
    const meal = mealOf(d.meal_id);
    if (meal) {
      if (d.was && !d.old!.planned && d.was.meal_id === meal.id) return d.was;
      const plate = plateFor(meal, myTimes().find(t => t.id === d.time_id)?.size)!;
      return { meal_id: meal.id, name: fullName(meal, plate.side), ...figures(meal, plate) };
    }
    if (!d.name.trim()) return 'Say what you had, or choose one of our meals.';
    if (d.kcal !== null && !(d.kcal >= 0 && d.kcal <= 5000)) return 'Enter calories as one number from 0 to 5000, or leave it empty.';
    for (const [n, most, words] of [[d.protein, 500, 'protein'], [d.carbs, 1000, 'carbs'], [d.fat, 500, 'fat']] as [number | null, number, string][]) if (n !== null && !(n >= 0 && n <= most)) return `Enter ${words} as one number from 0 to ${most} g, or leave it empty.`;
    return { meal_id: null, name: d.name.trim(), kcal: d.kcal, protein_g: d.protein, carbs_g: d.carbs, fat_g: d.fat };
  }
  // Only a record. It takes the place of what was logged, with its picture.
  async function skip(d: Draft) {
    const { old, plan, time_name } = d;
    Object.assign(d, { busy: true, wrong: '' });
    await saveLog({ id: old?.id || newID(), date: d.date, time_id: d.time_id, time_name, planned: !!plan, meal_id: plan?.meal_id || null, name: plan?.name || time_name, amount: 'all', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, plate: null, photo: null,
      with: null, share_photo: false, partner_first: !!old?.partner_first, skipped: true, eaten_at: null, ...(old?.offer && { offer: old.offer }) }, old && pictureUrl(old) ? null : undefined);
    toast(old ? 'Entry updated' : `${time_name} marked as skipped`);
    closeSheet('log');
    onlyOnce();
  }
  async function keep(event: SubmitEvent) {
    event.preventDefault();
    if (!d || d.busy || d.loading || waiting) return;
    if (d.what === 'skip') return skip(d);
    const eaten = eatenOf(d) ? minuteOf(eatenOf(d)) : null;
    if (eaten !== null && d.date === today() && eaten > minuteNow()) { Object.assign(d, { wrong: `It isn't ${clock(eaten)} yet. Enter when you had it.`, when: true }); return; }
    const whole = base(d);
    if (typeof whole === 'string') { Object.assign(d, { wrong: whole, byHand: d.byHand || !!d.name.trim() }); return; }
    // Nobody who said yes to the health question gets figures, also not in what is kept.
    const amount = whole.meal_id ? d.amount : 'all', hide = settings().health_condition === true, part = (n: number | null, near = 1) => n === null || hide ? null : Math.round(n * BY[amount] / near) * near;
    const all = { kcal: part(whole.kcal, whole.meal_id ? 10 : 1), protein_g: part(whole.protein_g), carbs_g: part(whole.carbs_g), fat_g: part(whole.fat_g) }, plate = split && Object.values(all).some(n => n !== null) ? { part: d.share, ...all } : null;
    const had = (n: number | null) => n === null || !plate ? n : Math.round(n * PART[d.share]);
    Object.assign(d, { busy: true, wrong: '' });
    if (d.coming) { const now = d; await Promise.race([d.coming, new Promise(done => setTimeout(done, 4000))]); if (open.now !== now) return; } // your partner's picture, when it comes soon
    const answers = d.offer?.id || d.old?.offer; // also when it is changed before it was sent
    const log: MealLog = { id: d.old?.id || newID(), date: d.date, time_id: d.time_id, time_name: d.time_name, planned: d.what === 'plan', meal_id: whole.meal_id, name: whole.name, amount,
      kcal: had(all.kcal), protein_g: had(all.protein_g), carbs_g: had(all.carbs_g), fat_g: had(all.fat_g), plate, photo: d.old?.photo ?? null,
      eaten_at: eaten, estimated: d.what === 'other' && !whole.meal_id && figuresOf(d) === d.guess && Object.values(all).some(n => n !== null),
      label: d.what === 'other' && !whole.meal_id && !hide ? labelOf(d) : null,
      drawn: d.old?.drawn, drawing: d.old?.drawing, ...(d.time_id && d.what === 'other' && (d.out !== d.wasOut || d.old?.out !== undefined) && late(d.date) && { out: d.out }), with: d.together && d.who || null, share_photo: d.together && d.show, partner_first: d.old?.partner_first || !!d.offer, ...(answers && { offer: answers }) };
    try { await saveLog(log, $state.snapshot(d.picture) as Blob | null | undefined); } catch (error) {
      console.error('A meal could not be kept', error);
      Object.assign(d, { busy: false, wrong: "The picture couldn't be kept on this phone. Remove it to save the meal without one." });
      return;
    }
    toast(d.old ? 'Entry updated' : `${d.time_id ? d.time_name : 'Meal'} logged${log.with ? ` with ${log.with}` : ''}`);
    if (d.of) closeSheet('block'); // the page of the meal it came from
    closeSheet('log');
    onlyOnce();
  }
  const late = (day: string) => day >= addDays(today(), -6); // the API doesn't change older days
  let failed = $state(''); // a picture that can't be fetched now, without a connection
  const remove = () => ask({ title: 'Delete this entry?', body: d!.url ? 'The meal and its picture are removed for good.' : 'The meal is removed from what you logged.', yes: 'Delete', no: 'Keep it', danger: true, onYes() { removeLog(d!.old!.id); closeSheet('log'); toast('Entry deleted'); } });
</script>

{#snippet grams(name: string, most: number, get: () => number | null, set: (n: number | null) => void)}<label class="field-l">{name}<NumInput bind:value={get, set} class="input" /></label>{/snippet}
{#snippet boxes()}<label class="field-l">{split ? 'Calories on the whole plate' : 'Calories, if you know them'}<NumInput whole bind:value={() => d!.kcal, n => { d!.kcal = n; }} class="input" /></label>
  <div class="three">{@render grams('Protein', 500, () => d!.protein, n => { d!.protein = n; })}{@render grams('Carbs', 1000, () => d!.carbs, n => { d!.carbs = n; })}{@render grams('Fat', 500, () => d!.fat, n => { d!.fat = n; })}</div>
  <p class="sm muted">{split ? 'For the whole plate, in grams.' : 'In grams, for example from the packet.'} Leave empty what you don't know.</p>{/snippet}
{#snippet choose(words: string, look: string)}<label class="btn {look} file"><input type="file" accept="image/*" onchange={add} disabled={d!.loading || waiting} />{#if !d!.url && !d!.loading}<Icon name="camera" />{/if}{d!.loading ? 'Getting it ready' : words}</label>{/snippet}
{#snippet picture()}{#if d!.url}<div class="log-pic">{#if d!.url !== failed}<img src={d!.url} alt="What you had" onerror={() => { failed = d!.url; }} />{:else}<p class="sm muted">Your picture shows again when you have a connection.</p>{/if}
    <div class="stack" style="gap:8px">{@render choose('Change picture', 'quiet')}<button type="button" onclick={drop} class="btn quiet">Remove picture</button></div></div>
  {:else}{@render choose('Add a picture', 'soft')}{/if}{/snippet}

{#if d}<form onsubmit={keep} novalidate class="stack">
  {#if d.of}<div class="pair"><label class="field-l">Which day<select value={d.date} onchange={event => logOf(d.of, event.currentTarget.value, freeTimes(event.currentTarget.value).some(t => t.id === d.time_id) ? d.time_id : null)} class="input">{#each days as day (day)}<option value={day}>{niceDay(day)}</option>{/each}</select></label>
    <label class="field-l">Which meal<select value={d.time_id || ''} onchange={event => logOf(d.of, d.date, event.currentTarget.value || null)} class="input">{#each freeTimes(d.date) as t (t.id)}<option value={t.id}>{t.name}</option>{/each}<option value="">Extra</option></select></label></div>
  {:else if d.time_id || d.old}<p class="muted">{niceDay(d.date)}</p>{:else}<label class="field-l">Which day<select bind:value={d.date} class="input">{#each days as day (day)}<option value={day}>{niceDay(day)}</option>{/each}</select></label>{/if}
  {#if d.extra}<p class="note info">{d.extra}</p>{/if}
  <section class="slab"><h3>What did you have?</h3>
    {#if d.of}{const meal = $derived(mealOf(d.of))}{#if meal}<div class="own-item"><Dish id={meal.id} /><span class="grow b">{d.what === 'plan' ? d.plan!.name : fullName(meal, plateFor(meal, size)?.side)}</span></div>{/if}{:else}
    {#if d.plan || d.time_id && !d.offer}<div role="radiogroup" aria-label="What you had" class="rule">
      {#if d.plan}<Radio name={d.plan.name} about={quiet || d.plan.kcal === null ? 'The planned meal' : `The planned meal, ${Math.round(d.plan.kcal / 10) * 10} kcal`} on={d.what === 'plan'} pick={() => { d.what = 'plan'; }} />{/if}
      <Radio name={d.plan ? 'Something else' : 'I had something'} on={d.what === 'other'} pick={() => { d.what = 'other'; }} />
      {#if d.time_id && !d.offer}<Radio name="I skipped it" about={quiet ? 'Your other meals stay as they are' : d.wasOut ? 'It counts as 0 kcal' : 'It counts as 0 kcal, and your other meals stay as they are'} on={d.what === 'skip'} pick={() => { d.what = 'skip'; d.wrong = ''; }} />{/if}</div>{/if}
    {#if d.what === 'other'}
      {@render picture()}
      {#if !d.url}<p class="sm muted">{looks ? 'The name and the figures come from it, for you to check. Or type what it was.' : `Optional. Only you can see it.${typed && !quiet ? " The app doesn't guess calories from it." : ''}`}</p>{/if}
      <Named bind:id={d.meal_id} bind:name={d.name} bind:typing {size} typed={() => { d.label = null; }} chosen={() => { if (d.look.busy || d.look.naming.busy) d.look = newLook(); }} />
      {#if lately.length && !d.url && !typing && (!d.meal_id && !d.name.trim() || lately.some(isAgain))}<div class="stack" style="gap:8px"><p class="b">Have it again</p><div class="plus-meals again">{#each lately as l (l.id)}
        <button type="button" onclick={() => again(l)} aria-pressed={isAgain(l)} class="plus-meal"><LogPic log={l} /><span class="b">{logTitle(l)}</span>{#if !quiet && !mealOf(l.meal_id) && l.kcal !== null}<span class="sm">{Math.round(l.kcal / BY[l.amount])} kcal</span>{/if}</button>{/each}</div></div>{/if}
      {#if !d.meal_id && !quiet}
        {#if d.offer?.figures}<p class="note info">{d.who} filled in your part of the plate. Change it if you had more or less.</p>{:else}<Estimate bind:this={est} look={d.look} name={d.name} has={!!d.url} picture={photo} filled={n => { Object.assign(d, n); d.guess = figuresOf(d); d.byHand = false; }} named={name => { d.name = name; typing = false; }} failed={() => { d.byHand = true; }} stop={() => { d.look = newLook(); d.byHand = true; }} />{/if}
        {#if looks}<Fold title={d.look.foods ? 'Type the figures yourself' : 'Calories and grams'} now={d.look.foods && figuresOf(d) !== d.guess ? `You typed ${d.kcal === null ? 'your own' : `${d.kcal} kcal`}` : d.look.foods ? 'If you know them better' : d.kcal !== null ? `${d.guess && figuresOf(d) === d.guess ? 'About ' : ''}${Math.round(d.kcal)} kcal` : 'If you know them, for example from the packet'} bind:open={d.byHand}>{@render boxes()}</Fold>{:else}{@render boxes()}{/if}{/if}{/if}{/if}
    {#if d.what === 'plan' || d.meal_id}<div class="stack" style="gap:8px"><p class="b">How much of it?</p><Choice label="How much" options={Object.entries(AMOUNTS).map(([key, [words]]) => [key as MealLog['amount'], words])} value={d.amount} pick={v => { d.amount = v; }} /></div>{/if}</section>
  {#if d.what !== 'skip'}{const eat = $derived(asksWhen(d) ? eatingHours(d.date) : null)}{const at = $derived(eatenOf(d))}
    {#snippet when()}<label class="field-l">{eat ? 'When did you finish eating?' : 'When did you have it?'}<input type="time" value={at} oninput={event => { d.eaten = event.currentTarget.value; d.wrong = ''; }} class="input" /></label>
      <p class="sm muted">{#if eat}Your eating hours are {clockWords(eat.from)} to {clockWords(eat.to)}. {d.old && d.old.eaten_at == null || d.date !== today() ? 'You can leave this empty if you ate in that time.' : 'Change this if you ate earlier.'} It sets how long your fast shows, and the order of your day.{:else}It sets the order of your day. {at ? 'Change it if you had it at another time.' : 'You can leave it empty if you don\'t remember.'}{/if}</p>{/snippet}
    {#if eat}<section class="slab">{@render when()}</section>{/if}
    <section class="slab list rows">
      {#if !eat}<Fold title={at ? `Had at ${clock(minuteOf(at))}` : 'No time filled in'} now={at ? '' : 'It sets the order of your day'} bind:open={d.when}>{@render when()}</Fold>{/if}
      {#if d.what === 'other' && d.time_id && late(d.date)}<SwitchRow name="I ate this out" about={d.wasOut ? 'As in your plan' : makesRoom() ? 'Your other meals in the days around it then make some room' : 'It then shows as eating out in your week'} on={d.out} toggle={() => { d.out = !d.out; }} />{/if}
      {#if d.who}<SwitchRow name="{d.who} had it too" about={first ? `They logged it first, so they have it in their day.` : d.together ? `They can add it to their own day with one tap. They see the meal and the time${split ? ', and their part of the plate' : ', not how much you had or your calories'}.` : ''} on={d.together} toggle={() => { d.together = !d.together; }} />
        {#if typed && d.together && !first && !quiet}<SwitchRow name="We shared one plate" about="The figures are for the whole plate. {d.who}'s part is filled in for them, so they see those figures." on={d.shared} toggle={() => { d.shared = !d.shared; }} />
          {#if split}<div class="stack" style="gap:8px"><p class="b">Your part of the plate</p><Choice label="Your part of the plate" options={PARTS} value={d.share} pick={v => { d.share = v; }} />
            <p class="sm muted" aria-live="polite">{mine.length ? `${listWords(mine)} ${mine.length === 1 && d.kcal === null ? 'goes' : 'go'} in your day. The rest is filled in for ${d.who}.` : 'Fill in the calories or grams above to divide them.'}</p></div>{/if}{/if}
        {#if d.url && d.together && !first}<SwitchRow name="Show {d.who} this picture" about="They can keep it with their own entry." on={d.show} toggle={() => { d.show = !d.show; }} />{/if}{/if}</section>
    {#if d.what === 'plan' || d.of || d.url}<section class="slab">
      {#if d.what === 'plan' || d.of}{@render picture()}{/if}
      {#if d.picture && !ours && drawUnasked()}<DrawAsk />{:else if d.picture && drawOn()}<p class="sm muted">{ours ? 'Our drawing of this meal shows in your day. You can change that to your photo.' : 'After you save, your meal gets a drawing. You keep your photo.'}</p>{/if}
      {#if kept?.photo}<LogDraw log={kept} />{/if}
      <p class="sm muted">{d.url ? '' : 'Optional. '}Only you can see your pictures{d.together && !first ? ', unless you show one here' : ''}.{d.url ? sentWords : ''}{d.url && typed && !quiet && !looks ? " The app doesn't guess calories from them." : ''}</p></section>{/if}{/if}
  <div class="save-bar"><p role="alert" class="err">{d.wrong}</p>
    <button type="submit" disabled={d.busy || d.loading || waiting} class="btn big">{d.old ? 'Save changes' : 'Save'}</button></div>
  {#if d.old}<button type="button" onclick={remove} class="btn danger">Delete this entry</button>{/if}
</form>{/if}
