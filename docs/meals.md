# Meals, calories and fasting

What the app says about food, and what it is based on. This is reading, not a sign-off: no dietitian or doctor has checked it yet, and no cook has read the recipes.
The sums are in `internal/meals`: `calories.go` (targets, check-in, fasting), `plate.go` (eating plans, portions) and `week.go` (the planner). `library.json` holds the foods and 69 meals.

## Calories

| | Rule | How sure |
| :--- | :--- | :--- |
| Resting calories | Mifflin-St Jeor [1] | The best simple formula [2]. It often reads high for Black adults [3, 4], and none was tested in Ghana |
| How active | × 1.2, 1.375, 1.55 or 1.725 | Common values without a clear source. The UN puts even light days at 1.4 or more [5], so 1.2 may be low |
| Lose slowly | 500 kcal less, or 25% less if that is smaller | Guidelines say 500 to 750 [6] |
| Gain slowly | 250 kcal more, 300 when underweight | A judgement |
| Never under | 1,200 kcal, or 1,500 for men | The bottom of the guideline ranges [6] |
| No weight loss | Under a BMI of 20, or from 65 | Under 18.5 is underweight [7]. 20 is a judgement. For 65 and over, European advice is to avoid restriction [8] |
| Kg a week | 7,700 kcal for each kg, for the first weeks only | Loss slows down as someone gets lighter [9] |
| Protein | 1.2 g for each kg, 1.4 for active people, 1.8 on High protein | 1.4 to 2.0 suits people who train [10]. The rest is a judgement |
| Fat | Up to 30% of calories | World Health Organization [11]. Low carb and keto go over it |

An answer of yes to the health question means no figures, no low carb, keto, High protein or fasting, and no suggestions. Only the yes or no is kept.
Nobody starts on a made-up target: without one, meals are standard portions for about 2,000 kcal a day.

**The weekly check-in** compares two weekly averages with three weigh-ins each, and suggests 100 or 200 kcal. Nobody has tested those steps. It never cuts to more than 750 kcal under what someone uses.
It asks people to see a clinician after losing over 1 kg a week twice running, or 5% in half a year without wanting to.

**Which plans a meal suits.** The app works this out for every meal, its own and the ones people add, from the same rules as the planner: no meat or fish for vegetarian, at least 25 g of protein before the starch for high protein (15 g at breakfast, and 10 g for a snack to be called that), and for low carb and keto the carbs in the smallest portion the app gives. It says so when that takes a small portion, or avocado in place of the starch. Where a food value isn't known, only balanced and vegetarian are named. Someone with a yes to the health question doesn't see low carb, keto or high protein.

**Low carb** is up to 100 g and **keto** up to 30 g a day, within what British dietitians call by those names [12]. Keto doesn't follow Ghana's guidelines [13], and the app says so. When the app picks something else for one meal, it stays within that for the day, or comes as close as the other meals allow.

**Fasting** for 12, 14 or 16 hours works about as well as eating less in other ways [14]. 20 hours did no better than 18 in one trial [15], so it carries a warning and doesn't go with losing weight, low carb or keto.

**A meal outside the eating hours.** The countdown goes by the clock. Only when someone fasts and logs a meal outside their eating hours does the app ask when they finished eating. It then says how long that fast really is, and offers a later start for that one day, never past a full fast, with all their eating hours after it. The app never moves the start by itself, never asks for a longer fast and says nothing about eating late being wrong.

**Had together.** Someone can say their partner had a meal too. The partner is asked, and nothing goes in their day until they add it, with their own amount. They see the name and the time of that one meal, and its picture only if the other person shows it. Never how much they had, or any figures, unless the two ate from one plate. The question goes when they answer, when the entry changes back or is deleted, when the link ends, or after a week.

**Drawings.** A photo of a meal can show as a drawing in the style of the app, for people who have this and said yes. A meal from the library uses the drawing it has. Another meal is drawn once from its photo and name, and the same meal uses that again. The photo is kept, and the person chooses which one shows. Someone else sees a drawing only where they may see its photo, and it goes when the last photo that uses it goes. It says nothing about figures: the service can add or change a food on the plate.

**Figures from a picture.** For people who have this and said yes, a service names the foods on a photo and guesses the grams. It starts when they add the picture, under a line that says so, and they can stop waiting and type the figures. The person corrects the foods and grams, and the app works out the figures from its own food values. A food it has no values for is left out and named. In a test on 1 January 2027, the weight of 22 weighed Ghanaian portions was 17% off on average, mostly too low, and piles of rice were 26% to 39% too low. On 20 weighed American plates the calories were 22% off. So it only fills in the boxes, the app says amounts often come out low, and the entry says it is an estimate. It is never there for someone with a yes to the health question or with hidden calories.

**Labels from a picture.** Something in a packet or bottle doesn't go by the food values of the app. The service copies the figures for 100 g or 100 ml from the label when they can be read in the photo. When they can't, it may give the usual figures of a product it is sure about, and the app asks people to check those with the label. Figures that can't be on a label are dropped. In a test on 2 January 2027 with 11 products, every label it read came out as printed, or within a gram. The usual figures of products it knew were close for most, but a malt drink came out 14% too high in one of two rounds. A big pack counts as one portion, and the person changes the amount. The entry keeps what the label said, so they can save it as something bought ready, to log or plan again.

**A name from a picture.** Both of these depend on the name of the meal, so the app can suggest some from the photo, and the person picks or types one. When there is only one likely name, the figures follow without a question, with a way to change the name and estimate again. A recipe always waits until they have checked the name. In a test on 1 January 2027 with 30 photos of Ghanaian meals, the first suggestion was right for 22, and one of them was right for 28. Soups, balls of dough and dark pieces of meat or fish are the ones that look alike.

**Recipes from a picture.** The same service can write a draft of someone's own meal. They check it before they save it, the app doesn't put it in their weeks unless they say so, and it goes to everyone only after the usual review. No cook has checked what it writes.

**Bought ready.** A bottle, a packet or a pie has a name and the figures of its label, and no ingredients, steps or minutes. Everyone has one: the app never gives half a bottle or two to fill a plate. In a week it goes on the market list under the same ID as the meal. Without a label it has no figures. The app plans it only when someone turns that on, and it is for one kitchen, so nobody can ask to add it for everyone.

**What is on the plate.** The app's own meals say in words what fills each part of the plate. People can write that for their own meals too, or ask for it from the photo and correct it. How much of the plate a part takes is what the eye sees, not its weight. The amounts next to the words are worked out from the recipe: meat as about 74% of its raw weight, and dry beans as about two and a half times as many cups when cooked. Those two are rules of thumb for a cook to check.

**One plate for two.** For a meal that was typed in, someone can enter the whole plate and say which part was theirs: a third, half or two thirds. That part goes in their day. The rest is filled in for their partner, who can change it before saving. It is off until someone turns it on, and the server sends no figures to a partner with a yes to the health question or with hidden calories.

**No pressure.** Diet apps are linked with eating disorder symptoms, though not shown to cause them [16]. So there are no streaks or praise for eating less, figures can be hidden, and very low logs get a kind word instead of a well done.

**Skipped meals.** Someone can say they skipped a meal. It counts as 0, gets a dash instead of a tick, and changes nothing else: not the other meals, the calorie target or what the kitchen cooks. A day with nothing but a skipped meal is left out of the averages. A partner never sees it.

**Eating out.** Someone can say which meals they eat out every week, or for one day. Nothing is planned, bought or cooked for those, but they count in the day and in the week.
- A main meal counts as 1,400 kcal until it is logged. Twenty popular restaurant meals in Accra had 1,412 kcal on average, without drinks [25]. Nobody seems to have measured breakfasts and snacks, so those are scaled by their size in the day: 1,100 and 450 kcal. A meal out never counts as less than the meal it replaces. Once it is logged, the figures of the log count instead.
- What it has above its share of the day comes off the other meals of that week, and of at least the three days after it. It starts on the day the app knew, so nothing that was eaten or cooked already changes. Starches and other sides get smaller first.
- No day gives up more than a tenth of its calories, and none goes under the lowest target the app allows. So a big meal out is often only partly made up. Both limits are our own judgement. A plate that is under its target already, as on many keto and low carb days, stays as it is.
- Nothing gets smaller without a target, when the health question is unanswered or answered with yes, for a goal to gain, at a low or nearly low weight, or from 65.
- The app calls this eating out, and never a cheat day. It doesn't ask anyone to skip a meal or train more for it.

**Meals someone wants more often, or never.** For each meal in the library someone can say so. More often brings it back in most weeks, still with a day in between. Never means the app doesn't pick it, and everyone can still choose it. In a shared kitchen what either person never wants isn't planned when both eat. Two meals always stay for each meal time. Skipping or swapping a meal is never read as not liking it.

**Fewer different foods.** A kitchen can ask for this, for a shorter market list. Every food that no other planned meal uses then counts against a meal two and a half times as much, the dry ones too, and the other weeks of the shop are looked at as well. In 24 made-up kitchens that cook every day, a month went from 74 different foods to 50, in 31 different meals instead of 41. No meal is there more than twice a week. Turning it on plans the days after today again. Turning it off changes nothing until a new week is planned.

## Food

- Food figures come from the FAO/INFOODS table [17] and, for a few foods, the US food database and published studies. They are estimates, and depend on how someone cooks.
- Portion weights were compared with a [photo atlas from Accra](https://cgspace.cgiar.org/server/api/core/bitstreams/c66d3362-e758-4fcd-bd83-7cb42e917410/content). A ball of banku from a chop bar is about two of the app's small balls.
- The recipes were checked for safety: beans, cassava, rice, chicken, eggs, liver, raw salad and leftovers.
- The foods to avoid follow the main allergens [18, 19] and what is common in Ghana. The list can't promise a meal is free from traces.

**The licence of the FAO table** allows non-commercial use when FAO is named as the source, as the app does under Settings. Ask copyright@fao.org before charging money for anything.

## Cooking ahead

A kitchen says how often it cooks lunch and dinner: every day, every 2 or 3 days, or once a week with a freezer. In `pots.go`. How long each meal keeps is `ahead`, `freezes` and `side_ahead` in `library.json`.

| Meal | Here | Published advice |
| :--- | :--- | :--- |
| Soups and stews in the fridge | The cooking day and the next two | 48 hours in the UK [20], 3 to 4 days in the US [21] |
| Rice cooked in the pot, such as jollof and waakye | Until the next day, never frozen | 24 hours [22] |
| Grilled fish, eggs, kenkey with fish, koobi and domedo | Made fresh | A choice for taste and safety |
| Banku, plain rice, yam and other sides | Made fresh | A choice for taste and safety |

- The app says to cool a pot within 2 hours [20] and rice within 1 hour [22], and to warm food once, until it steams all through [20].
- After 4 hours without power, leftovers in the fridge are thrown away [23].
- A frozen soup or stew can go straight from the freezer into the pot, when nobody moved it to the fridge the evening before [24].
- Lunch and dinner come out of different pots. For a week that makes four, taking turns.
- Calories, foods to avoid and the carb limit count for every meal, also out of a pot. With keto that can mean one pot and one quick meal a day.
- What is cooked already stays in the plan when someone changes how often they cook, unless it wouldn't keep.
- Which meals freeze well is a judgement. A cook hasn't checked it.

Anyone can ask for a reminder the evening before. It names the cooked meals and the raw fish or meat to move from the freezer to the fridge, what to soak, and what gets cooked on a cooking day. Raw food is only named when it was ticked or counted at home, and only once it has been there longer than fish and meat keep in the fridge. Each food in the library says in `soak` if it goes in water the evening before, and a test holds that against the recipes.

## Sources

1. [Mifflin 1990](https://doi.org/10.1093/ajcn/51.2.241) (abstract)
2. [Frankenfield 2005](https://doi.org/10.1016/j.jada.2005.02.005), a review (abstract)
3. [Reneau 2019](https://doi.org/10.1038/s41387-019-0087-8) (abstract)
4. [Vander Weg 2004](https://doi.org/10.1038/sj.ejcn.1601833) (abstract)
5. [FAO, WHO and UNU energy requirements](https://www.fao.org/4/Y5686E/y5686e07.htm)
6. [AHA/ACC/TOS obesity guideline 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889) (search extract only)
7. [NHS, malnutrition](https://www.nhs.uk/conditions/malnutrition/symptoms/)
8. [ESPEN 2022](https://doi.org/10.1016/j.clnu.2022.01.024), nutrition for older people (abstract)
9. [Hall and Chow 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3859816)
10. [ISSN 2017](https://doi.org/10.1186/s12970-017-0177-8), protein and exercise (abstract)
11. [WHO, healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet)
12. [British Dietetic Association](https://www.bda.uk.com/static/015e7600-28a8-4fc6-8758567f538dfc29/lowcarbdietsfoodfactsheet.pdf), low carb diets
13. [Ghana Food-Based Dietary Guidelines 2023](https://globalfoodlaws.georgetown.edu/wp-content/uploads/2026/03/Ghana-Food-Based-Dietary-Guidelines-2023.pdf)
14. [Chen 2024](https://doi.org/10.1186/s12916-024-03716-1), a review of reviews (abstract)
15. [Cienfuegos 2020](https://doi.org/10.1016/j.cmet.2020.06.018), 4 and 6 eating hours (abstract)
16. [Anderberg 2025](https://pubmed.ncbi.nlm.nih.gov/39671845/), diet and fitness apps (search extract only)
17. Vincent, A. et al. 2020. [FAO/INFOODS Food Composition Table for Western Africa (2019)](https://openknowledge.fao.org/handle/20.500.14283/ca7779b). Rome, FAO
18. [FAO and WHO, priority allergens](https://openknowledge.fao.org/3/cb9070en/cb9070en.pdf)
19. [UK government, 14 allergens](https://www.gov.uk/government/publications/food-allergy-and-intolerance-advice-for-consumers/food-allergy-and-intolerance-advice-for-consumers)
20. [UK government, how to chill, freeze and defrost food safely](https://www.gov.uk/government/publications/how-to-chill-freeze-and-defrost-food-safely)
21. [University of Nebraska-Lincoln, leftovers](https://food.unl.edu/article/leftover-food-safety)
22. [UK government, home food fact checker](https://www.gov.uk/government/publications/home-food-fact-checker)
23. [CDC, food after an emergency](https://www.cdc.gov/food-safety/foods/keep-food-safe-after-emergency.html)
24. [US Department of Agriculture, leftovers and food safety](https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety) (search extract only)
25. [Roberts 2018](https://doi.org/10.1136/bmj.k4864), calories of restaurant meals in five countries

## What people add themselves

In `own.go`. A kitchen can add foods and meals. Only the people who share it see them. They sit next to the library, so plans, portions, foods to avoid and the market list treat them the same way.

- Food values come from a similar food in the library or from the packet. Without either they are not known, and the app never guesses. A meal with such a food shows no figures, is logged without them, and is only planned when someone chooses it.
- The figures from a packet have to fit together: 4 kcal for each gram of protein and carbs and 9 for fat, within 35% or 60 kcal. That also finds kJ typed as kcal.
- Raw fish and meat keep for 2 days in the fridge, whatever anyone types.
- A meal is saved as it was typed, for as many people as it feeds, and worked out for two like the other recipes.
- A meal can start from another one. It remembers which, and can take its place. Then the app plans theirs where it would plan the old one, and the days to come change at once. What somebody logged or cooked already stays, and so do the days of someone who avoids a food in it, or who is vegetarian when it is not. Where theirs can't be planned, the old one still is.
- Deleting it brings the old one back. For everyone else the old one never changes, and a request to add theirs for everyone leaves out what it came from.
- When two people join their kitchens, both have everything. When they part, both keep a copy.
- Anyone can ask to add theirs for everyone. That needs two steps or more and the food values of everything in it. New foods go along with the meal. The photo doesn't.
- While it waits, the request follows what they change. An edit that takes away steps or food values takes the request back.
- Someone who checks these sees who sent it, and what in the library looks like it (`alike.go`). They correct it, and add it or say why not. Who decided and when is kept, for as long as the person who asked has an account.
- What is added is a copy. Changing or deleting the first one changes nothing for others, and the copy has no name on it.
- Taking something out again removes a meal from the days to come. A kitchen that uses a food in its own meals gets its own copy of it.
- Stock cubes count as something that may have milk, wheat and soya. That is a cautious choice and not from a checked source.
