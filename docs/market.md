# The market list

How the lists are made. The sums are in `internal/market`: `market.go` (what a kitchen remembers) and `lists.go` (the four lists). Only ticks and choices are saved. The lists are worked out from the planned meals each time, so they always follow the plan.

| List | Covers |
| :--- | :--- |
| This week | Today to Sunday |
| Next week | Monday to Sunday |
| 2 weeks, Month | 14 or 28 days from today, or from the day that shop started |

- A kitchen that shops every 2 weeks or every month has all of those weeks planned, until its shop runs out. The bigger list adds up the food for each day something is cooked, so nothing on it is a guess. For a kitchen that shops every week, the days without a plan count like the days that have one.
- What wasn't bought yet on a bigger list is only for the days that are left. What was ticked stays bought until the shop runs out, unless a swap or bigger portions need more.
- Amounts are added up for everyone who eats, then rounded up: whole ones of what is counted, quarter cups, 5 g.
- A row shows the amount the way it is sold: dry food by weight, bread and cut vegetables as what they are enough for. On the bigger lists oil comes in bottles (250 ml, 500 ml, 1, 2 or 5 litres) and groundnut paste in jars (250 g, 500 g or 1 kg), with what is really needed next to it. These sizes are a judgement: a market may sell others. A tick still counts what the meals need, not the whole pack.
- Most of what a bigger shop buys once goes in the cupboard. The list says that once above them. A row only says so when it is different: the freezer, the fridge, somewhere dry, or their own choice.
- A tick keeps how much was bought in all. When a swap needs more, the food is back on the list with what is missing.
- Ticks belong to a week, by its Monday. What was bought for next week is still ticked when that week starts.
- A bigger shop starts with the first tick. Until its days are over, the other lists leave out what it covers.
- Things that don't keep are on the bigger lists too, as things to buy every week.
- Kitchen basics, such as salt, vinegar and tea, are on a list when a meal of those days uses them and the last pack should be finished. The row says for which meal, or for how many. The same goes for a bigger list.
- Someone can also say how often they buy one, for what they use outside their meals, or that they don't buy it. That goes first.
- How long a pack lasts is `usual_weeks` in the library. The two weeks for a bottle of vinegar are a judgement: washing the salad for one meal takes about half of it.
- A kitchen can say what it has at home, on the market page. The planned meals use that first, from the day it was counted, so every list only asks for the rest. Counting a food again takes the place of what was ticked for it, because that is in the kitchen too.
- What is at home counts for as long as the food keeps there, and for a week at least. Raw fish and meat in the fridge count for 2 days. Of something that comes out of a packet, like salt, only that there is one matters: the next is due after its usual time.
- Whoever shops for two weeks or a month buys the fresh things for seven days from the day they shop. When a new week begins before those are over, what is left of them counts as being at home. The list asks for more from two days before they run out.
- A day that is over keeps what its cooking took, also when someone changes their meal times, eating plan or calories later, or joins or leaves the kitchen. Only the days to come are worked out again.
- Nothing is bought for a meal someone eats out. In a shared kitchen the list then buys for one, and when both eat out it leaves the meal out. Food that was ticked for it already isn't moved to another week: the app says to count it under what is at home.
- Without a freezer any more, what was bought to go in it no longer counts.
- A kitchen says how often it shops, in the food settings. Every week shows this week and the next. Every 2 weeks or every month shows only that list, because the fresh things for each week are on it. Nothing that was ticked is lost when that changes, and what people added and haven't bought moves along.

## How long food lasts

The usual times are in `internal/meals/library.json`. People can change them for their own kitchen.

| Food | Here | The FDA's chart [1] |
| :--- | :--- | :--- |
| Raw chicken, offal, fish and shellfish in the fridge | 2 days | 1 to 2 days |
| Raw beef, goat, mutton and pork in the fridge | 2 days | 1 to 2 days for mince and stewing meat, 3 to 5 for larger cuts |
| Smoked fish in the fridge | 3 days | 14 days. Fish smoked for the market isn't packed the same way, so this is shorter |
| Eggs in the fridge | 2 weeks | 3 to 5 weeks |
| Fish and meat in the freezer | Up to 4 weeks | 1 month or more. Freezing keeps food safe, and the times are for taste |

The chart is for a fridge at 4 °C. Nobody can set raw fish or meat to more than 2 days in the fridge, on any phone: the API refuses it.
The times for fruit, vegetables, dough and dry goods are judgements. Nobody has tested them in a Ghanaian kitchen.

[1] US Food and Drug Administration, [Refrigerator & Freezer Storage Chart](https://www.fda.gov/media/74435/download), March 2018.
