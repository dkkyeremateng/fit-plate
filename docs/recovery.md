# The recovery estimate

What the app says about rest, and the studies behind it. This is reading, not a sign-off: nobody qualified has checked it yet.
The sums are in `web/app/src/core/rested.ts`, and the examples every app must pass in `internal/training/testdata/recovery.json`.

## The rule

| | Number | How sure |
| :--- | :--- | :--- |
| Rest after a workout | 24 hours, and more for each set | Speed was back a day after six bench press sets that stopped short of failure [1] |
| Each set, first 10 workouts | 8 hours | New work tires muscles more [2, 3]. The number is a judgement |
| Each set after that (10 workouts in the last 8 weeks) | 4 hours | More volume slows recovery [4], but 3 and 7 sets did not differ in one study [5]. The number is a judgement |
| The most | 72 hours | Strength could still be down after three days when sets went to failure [4, 6] |
| A muscle that only helps | Half a set | Fits studies of muscle growth. Not studied for recovery |
| Start easy from | 45% of the rest | A judgement. In small trials, training the same muscles three days in a row gave the same gains as spaced days [7, 8] |

No study gives a "percent rested" sum, so this can only be an estimate. Most studies are small and of young men. How close a set was to failure
matters at least as much as the number of sets, and the app can't know it.

- **When a workout counts:** from when it ended, also when it ran past midnight. Without a time, or one that ended more than 24 hours from noon on its day, it counts as 18:00.
- **A bit sore:** train, but start light. **Very sore:** rest that muscle until the morning after next [9].
- **A short night or tired:** a shorter workout is offered, never required. Short sleep costs a few percent of strength [10].
- **Today** has one big card, for what is up now. While the muscles of the workout still rest, the workout is a small row at its usual time. It never moves by itself. The advice shows from 15 minutes before the usual time until 3 hours after.
- **When you train**: once someone has stretched, Today asks when they want to train. It suggests the first half hour the muscles are ready, by 8 in the evening and at least an hour away from every meal. They can take it, keep the usual time, pick another or rest. The answer is saved as `train_at` of that day. Changing it "Every day" changes the usual time. The reminder follows both, and a new reminder time moves the usual time.
- **Stretching** can feel good, but does little for soreness [11]. The easy moves leave out squats and lunges for very sore legs.
- **Advice only.** Nothing ever stops anyone from training.

"When to stop" in the app follows public health advice: chest pain [12], muscle pain with dark urine or weakness [13], injuries [14], illness [15] and pregnancy [16].

## Sources

1. [Refalo 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC9908800/), how close to failure
2. [Pareja-Blanco 2019](https://doi.org/10.23736/s0022-4707.19.09334-4), before and after ten weeks of training (abstract)
3. [Damas 2016](https://doi.org/10.1113/jp272472), muscle damage over ten weeks (abstract)
4. [Bartolomei 2017](https://doi.org/10.1007/s00421-017-3598-9), many sets against heavy sets (abstract)
5. [McLester 2003](https://pubmed.ncbi.nlm.nih.gov/12741861/), three and seven sets (abstract)
6. [Belcher 2019](https://doi.org/10.1139/apnm-2019-0004), squat, bench press and deadlift (abstract)
7. [Yang 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6015912/), consecutive and spaced days
8. [Carvalho 2018](https://doi.org/10.23736/s0022-4707.16.06660-3), the same question (abstract)
9. [Cheung 2003](https://doi.org/10.2165/00007256-200333020-00005), soreness (abstract)
10. [Craven 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/), sleep loss
11. [Cochrane review](https://www.cochrane.org/evidence/CD004577_stretching-prevent-or-reduce-muscle-soreness-after-exercise), stretching
12. [NHS, chest pain](https://www.nhs.uk/conditions/chest-pain/)
13. [CDC, rhabdomyolysis](https://www.cdc.gov/niosh/rhabdo/signs-symptoms/index.html)
14. [NHS, sprains and strains](https://www.nhs.uk/conditions/sprains-and-strains/)
15. [Cleveland Clinic, exercise when ill](https://health.clevelandclinic.org/should-i-still-work-out-if-im-sick-or-skip-it)
16. [NHS, exercise in pregnancy](https://www.nhs.uk/pregnancy/keeping-well/exercise/)
