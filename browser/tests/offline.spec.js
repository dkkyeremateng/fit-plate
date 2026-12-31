// In a gym without a signal. Everything in a workout works, and it is sent later.
import { randomUUID } from 'node:crypto';
import { bodyOnly, card, everySet, expect, next, says, setsDone, tab, tap, test, trainTogether } from '../fitplate.js';

// Once the app has its copy on the phone.
async function loseConnection(page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.context().setOffline(true);
}
async function wholeWorkout(page) {
  await tap(page, 'Start workout');
  await everySet(page);
  await next(page, 'Finish workout');
}

test('a phone with data from before there were meals opens as usual', async ({ ama, open }) => {
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.evaluate(() => {
    localStorage.removeItem('fitplate:food');
    for (const key of Object.keys(localStorage).filter(k => /:(own|copies)$/.test(k))) {
      const kept = JSON.parse(localStorage.getItem(key));
      for (const name of ['meals', 'theirMeals', 'mealLogs', 'mealPics', 'mealsAsked', 'market', 'marketTicks', 'marketExtras']) delete kept[name];
      localStorage.setItem(key, JSON.stringify(kept));
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  for (const name of ['Train', 'Recovery', 'You']) {
    await tab(page, name);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  }
  await tab(page, 'Meals');
  await expect(page.getByText(/^Go online once to get your meals/)).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.locator('.mrow-main').first()).toBeVisible({ timeout: 15_000 });
});

test('a phone with data from before meals were had together opens as usual', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const lunch = { date, time_id: 'lunch', time_name: 'Lunch', planned: false, meal_id: null, name: 'Kenkey', amount: 'all', kcal: 500, protein_g: 30, carbs_g: 80 };
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, lunch);
  await page.reload();
  await expect(page.locator('.tl.meal.done')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  // A meal logged with the old version waits to be sent as well.
  await page.context().setOffline(true);
  await page.evaluate(([id, log]) => {
    for (const key of Object.keys(localStorage).filter(k => /:(own|copies)$/.test(k))) {
      const kept = JSON.parse(localStorage.getItem(key));
      if (kept.notes) { delete kept.notes.meals; delete kept.notes.corrections; }
      delete kept.held; // from before anything refused was kept
      for (const l of kept.meals?.logs || []) for (const name of ['fat_g', 'with', 'share_photo', 'partner_first', 'plate', 'skipped', 'eaten_at']) delete l[name];
      if (kept.meals) delete kept.meals.settings.later_start;
      if (kept.mealLogs) kept.mealLogs[id] = { ...log, id, time_id: 'dinner', time_name: 'Dinner', name: 'Fufu', photo: null };
      localStorage.setItem(key, JSON.stringify(kept));
    }
  }, [randomUUID(), lunch]);
  await page.reload();
  await expect(page.locator('.tl.meal.done')).toHaveCount(2);
  for (const name of ['Us', 'Meals']) await tab(page, name);
  await tap(page, 'Edit your lunch log');
  await expect(page.getByRole('switch', { name: /^Kofi had it too/ })).toHaveAttribute('aria-checked', 'false');
  await tap(page, 'Cancel');
  await page.context().setOffline(false);
  await expect.poll(async () => (await ama.api('GET', '/v1/meals/logs')).logs.map(l => l.name).sort()).toEqual(['Fufu', 'Kenkey']);
});

test('a phone with data from before people chose how often they cook opens as usual', async ({ ama, open }) => {
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.evaluate(() => {
    const food = JSON.parse(localStorage.getItem('fitplate:food'));
    for (const m of food.meals) for (const name of ['ahead', 'freezes', 'side_ahead', 'basics']) delete m[name];
    for (const s of food.sides) delete s.basics;
    localStorage.setItem('fitplate:food', JSON.stringify(food));
    for (const key of Object.keys(localStorage).filter(k => k.endsWith(':copies'))) {
      const { meals } = JSON.parse(localStorage.getItem(key)), kept = JSON.parse(localStorage.getItem(key));
      delete meals.pots;
      delete meals.tastes;
      delete meals.had_before;
      delete meals.kitchen.cooking;
      delete kept.market.shop_for;
      delete kept.market.never;
      delete kept.market.home;
      for (const l of kept.market.lists) delete l.at_home;
      for (const b of kept.market.basics) delete b.by_meal;
      for (const w of meals.weeks) for (const d of w.days) for (const m of d.meals) delete m.cook_on;
      localStorage.setItem(key, JSON.stringify({ ...kept, meals }));
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  for (const name of ['Market', 'You', 'Meals']) await tab(page, name);
  await page.locator('.mrow-main').nth(1).click();
  await tap(page, 'Cook');
  await expect(page.getByRole('heading', { name: 'For one serving' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'From your kitchen basics' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await tab(page, 'Market');
  await tap(page, 'Kitchen basics');
  await expect(page.getByLabel('How often you buy honey')).toHaveValue('0');
  await page.keyboard.press('Escape');
  await tab(page, 'Meals');
  await tap(page, 'Swap lunch');
  await expect(page.getByRole('button', { name: 'Pick one for me' })).toBeVisible();
  await page.keyboard.press('Escape');
  await tap(page, /^Your food settings/);
  await tap(page, /^Cooking and shopping/);
  await tap(page, /^How often you cook/);
  await expect(page.getByRole('radio', { name: /^Every day/ })).toBeChecked();
});

test('a phone with data from before people could add their own food opens as usual', async ({ ama, open }) => {
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.evaluate(() => {
    const food = JSON.parse(localStorage.getItem('fitplate:food'));
    for (const f of food.foods) delete f.spoon;
    for (const s of food.sides) delete s.in_pot;
    localStorage.setItem('fitplate:food', JSON.stringify(food));
    for (const key of Object.keys(localStorage).filter(k => k.endsWith(':copies'))) {
      const kept = JSON.parse(localStorage.getItem(key));
      delete kept.meals.own;
      localStorage.setItem(key, JSON.stringify(kept));
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  for (const name of ['Market', 'You', 'Meals']) await tab(page, name);
  await expect(page.locator('.mrow-main').first()).toBeVisible();
  await tap(page, 'Your own meals and foods');
  await expect(page.getByText(/^None yet\. You can start/)).toBeVisible();
  await tap(page, 'Add a meal');
  await tap(page, 'Start from scratch');
  await expect(page.getByLabel('What do you call it?')).toBeVisible();
});

test('a phone with data from before things could be added for everyone opens as usual', async ({ ama, open }) => {
  const id = randomUUID();
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, { name: "Auntie's okro stew", suits: 'main', serves: 4, side: 'banku', steps: ['Cut the okro.', 'Cook it.'], minutes: 40, planned: true, foods: [{ food: 'okro', amount: 2 }] });
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter(k => /:(own|copies)$/.test(k))) {
      const kept = JSON.parse(localStorage.getItem(key));
      if (kept.me) delete kept.me.can_review;
      if (kept.choices) delete kept.choices.seenAnswers;
      for (const x of [...kept.meals?.own?.meals || [], ...kept.meals?.own?.foods || []]) delete x.request;
      localStorage.setItem(key, JSON.stringify(kept));
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  await tap(page, 'Settings');
  await expect(page.getByRole('button', { name: 'Edit your name' })).toBeVisible();
  await page.keyboard.press('Escape');
  await tab(page, 'Meals');
  await tap(page, 'Your own meals and foods');
  await page.getByRole('dialog').getByRole('button', { name: /^Auntie's okro stew/ }).click();
  await expect(page.getByRole('heading', { name: 'Add it for everyone?' })).toBeVisible();
});

for (const old of [false, true]) {
  test(`each their own version without a signal${old ? ', on a phone from before there were any' : ''}`, async ({ ama, kofi, server, open }) => {
    server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
    await bodyOnly(kofi);
    const page = await open(ama);
    await trainTogether(page);
    await expect(page.getByRole('dialog').getByText(/your own version/)).toBeVisible();
    await tap(page, 'Done');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
    if (old) await page.evaluate(() => {
      const strip = x => { if (x && typeof x === 'object') { delete x.instead; delete x.bodyweight_only; delete x.weight_is_a_guess; delete x.loads; Object.values(x).forEach(strip); } };
      for (const key of Object.keys(localStorage).filter(k => k.startsWith('fitplate:'))) {
        try { const kept = JSON.parse(localStorage.getItem(key)); strip(kept); localStorage.setItem(key, JSON.stringify(kept)); } catch { /* not ours */ }
      }
    });
    await page.context().setOffline(true);
    await page.reload();
    await tap(page, 'Start workout');
    await expect(page.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bodyweight Squat' })).toHaveCount(old ? 0 : 1);
    await next(page, 'Kofi: Set 1 done');
    await tap(page, 'All exercises and sets');
    await page.getByRole('dialog', { name: 'This workout' }).getByRole('button', { name: 'Finish workout', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Finish workout' }).click();
    await page.context().setOffline(false);
    await expect.poll(async () => (await kofi.history())[0]?.exercises.map(e => e.exercise_id)).toEqual([old ? 'goblet_squat' : 'air_squat']);
  });
}

test('a phone with data from before there was a market opens as usual', async ({ ama, open }) => {
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.evaluate(() => {
    const food = JSON.parse(localStorage.getItem('fitplate:food'));
    food.foods = food.foods.map(({ id, name, category, unit }) => ({ id, name, category, unit, keeps: 'soon' }));
    localStorage.setItem('fitplate:food', JSON.stringify(food));
    for (const key of Object.keys(localStorage).filter(k => /:(own|copies)$/.test(k))) {
      const kept = JSON.parse(localStorage.getItem(key));
      for (const name of ['market', 'marketTicks', 'marketExtras']) delete kept[name];
      if (kept.choices) { delete kept.choices.shopFor; delete kept.choices.folded; }
      localStorage.setItem(key, JSON.stringify(kept));
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('.tl.meal, .now-block.tang').first()).toBeVisible();
  for (const name of ['Train', 'Recovery', 'Meals', 'You', 'Market']) await tab(page, name);
  await expect(page.getByText(/^Go online once to get your market list/)).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.locator('.stall .shop-row').first()).toBeVisible({ timeout: 15_000 });
});

test('two workouts without a connection are both sent later', async ({ ama, open }) => {
  test.setTimeout(60_000);
  const page = await open(ama);
  await loseConnection(page);
  await wholeWorkout(page);
  await expect(page.getByText('Saved on this phone. Your next weights are worked out when it syncs.')).toBeVisible();
  await tap(page, 'Train again today');
  await wholeWorkout(page);
  await tab(page, 'You');
  await expect(card(page, 'Past workouts').getByText('Saved on this phone')).toHaveCount(2);
  expect(await ama.history()).toEqual([]);
  await page.context().setOffline(false);
  await expect.poll(async () => (await ama.history()).map(w => w.label).sort()).toEqual(['A', 'B']);
  await expect(card(page, 'Past workouts').getByText('Saved on this phone')).toHaveCount(0);
  await expect(card(page, 'Past workouts').locator('details')).toHaveCount(2);
});

test('the app opens without a connection, in the middle of a workout', async ({ ama, server, open }) => {
  const page = await open(ama);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await server.off(); // nothing answers any more
  await page.reload();
  await setsDone(page, 1);
  await next(page, 'Set 2 done');
  await setsDone(page, 2);
});

test('a weight and a walk without a connection', async ({ ama, open }) => {
  const page = await open(ama);
  await loseConnection(page);
  await tab(page, 'You');
  await page.getByLabel("Today's weight in kg").fill('70.4');
  await tap(page, 'Save');
  await says(page, 'Saved 70.4 kg');
  const walk = page.getByRole('button', { name: /^Walk on/ }).and(page.locator(':enabled')).last();
  await walk.click();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await page.context().setOffline(false);
  await expect.poll(async () => { const p = await ama.api('GET', '/v1/progress'); return [p.weight.days.map(d => d.weight_kg), p.activity.walk_days.length]; }).toEqual([[70.4], 1]);
});

test('signing in needs a connection, and says so', async ({ ama, open }) => {
  const page = await open(ama, { signIn: false });
  await loseConnection(page);
  await page.getByLabel('Email').fill(ama.email);
  await page.getByLabel('Password').fill('whatever it is');
  await tap(page, 'Sign in');
  await expect(page.getByRole('alert')).toHaveText('No connection. You need to be online to sign in.');
});
