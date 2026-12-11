# 02: How CupboardCalc teaches

> Status: **draft for the cook** · 2026-12-08. The design is agreed in outline; the starting map is written
> and reviewed in Stage 5.

Intuition is a small set of patterns learned well enough that you can fill them with whatever is in the
fridge. A cook like the cook's friend doesn't recall recipes. She recognises "this is a braise",
reaches for the base that cuisine uses, and tastes until salt, fat, acid and heat are in balance. CupboardCalc
teaches those patterns directly, attaches them to the meals the cook actually cooks, and then steps
back.

Three things make the difference between following and learning:

1. **A named idea in every meal.** Each recipe is built from ideas on the cooking map, and names one of
   them as the lesson.
2. **Doing the thinking.** Predicting, tasting before and after, and planning are what turn steps into
   understanding.
3. **Fading help.** The recipe spells out less as ideas are learned, until the cook is planning meals
   from the map alone.

## 0. What the research supports, and where CupboardCalc does it

Where the ideas come from. The learning-science entries are well-established findings; the cooking
frameworks are standard texts. Neither is cited as proof that CupboardCalc works: that will be judged by the
cook's own progress.

| Principle | In plain words | Where it lives in CupboardCalc |
|---|---|---|
| **Schemas** (how experts think) | Experts see patterns ("this is a braise") where beginners see a list of steps | The cooking map: templates, bases, principles (§1) |
| **Worked examples, then fading** (Sweller; Renkl & Atkinson) | Beginners learn best from full worked examples; as skill grows, the support should be taken away step by step | Levels: shown → named → yours (§3) |
| **Generation and prediction** | Trying to produce an answer before seeing it makes it stick, even when the guess is wrong | Predict-first steps; planning at level 3 (§2, §3) |
| **Retrieval practice, spaced** | Recalling beats re-reading, and gaps between recalls make memory last | Flashcards during timers, spaced-repetition schedule (§4) |
| **Contrast and feedback** | Perception is trained by comparing two things side by side, with feedback | Taste checkpoints: before/after on purpose (§2) |
| **Reflection** | Naming what went well or wrong turns experience into knowledge | The 20-second reflection and journal (§2) |
| **Interleaving** | Mixing kinds of problem builds the skill of telling them apart | Cuisine rotation (§5) |
| Salt, fat, acid, heat (Samin Nosrat) | Four elements that decide whether food tastes good | The core principles on the map |
| Ratios (Michael Ruhlman) | A handful of proportions replaces many recipes | Ratio entries on the map |
| Flavour pairing (*The Flavor Bible*, Page & Dornenburg) | What goes with what, by ingredient | Ingredient cards |

## 1. The cooking map

The map is CupboardCalc's syllabus: a fixed, versioned list of ideas that every recipe is labelled with. It
plays the role a syllabus plays in a language course. Every idea has a **permanent id** (for example
`base.soffritto`, `principle.acid-brightens`, `template.lasagna`). An id is never renamed or deleted;
an idea that's no longer wanted is marked `retired: true`.

| Kind | What it holds | Examples |
|---|---|---|
| Principles | Rules that hold in every kitchen | salt early vs late; fat carries flavour; acid brightens; browning = flavour; balance the five tastes; season in layers |
| Flavour bases | The opening move of each cuisine | soffritto (Italian), sofrito (Spanish), holy trinity (Cajun), ginger–garlic–spring onion (Chinese), tadka (Indian), mirepoix (French) |
| Templates | A meal shape with slots you fill | lasagna/gratin, braise, traybake, stir-fry, risotto, soup, fritter, grain bowl, frittata, curry |
| Techniques | Things the hands do | sweating vs browning, deglazing, emulsifying, toasting spices, blanching |
| Ratios | Proportions worth knowing by heart | dressing 3 oil : 1 acid; rice to water; batter; quick pickle |
| Ingredients | One card per ingredient met | what it is, what it goes with, which cuisines use it, how to treat it |

**Templates are taught as slots.** A lasagna is: sheets + a wet sauce + something creamy + a filling +
cheese + oven. The friend's creative lasagnas are swaps in single slots (squash and sage for the
filling, a béchamel made with blue cheese). When CupboardCalc teaches a template, it shows the slots and what
has filled each one before, so the cook can see where a swap goes.

**Ingredient cards grow from shopping.** The first time an unusual Aldi item enters the stock, CupboardCalc
writes its card (Haiku, about a tenth of a penny). Cards are checked like everything else (04 § Checks).

The starting map (about 60–80 ideas) is written once in Stage 5, reviewed by the cook, and kept in the
repo as data (`app/map/` folder). The cook's level on each idea is personal data and never goes in git.

## 2. Inside every meal

- **One lesson per meal.** The recipe names one idea as its focus, and its steps show it. It never
  teaches ten things at once.
- **Why tags.** Steps that carry an idea get a small *why?* that opens one or two sentences. Steps with
  nothing to teach get no tag.
- **Taste checkpoints.** "Taste. Add half a teaspoon of vinegar. Taste again: what changed?" Comparing
  before and after on purpose is how a palate trains, and almost no recipe asks for it. Each recipe
  has at least one checkpoint.
- **Predict first** (optional, on by default at level 2+). "The sauce tastes flat. What does it need?"
  The cook taps an answer before the step is shown. Guessing first makes the idea stick, and a wrong
  guess costs nothing.
- **A 20-second reflection** after eating: stars, then "what would you change?" (optional free text).
  The reply names the idea behind it ("greasy → fat needs acid to cut it") and links it on the map.
  Everything goes into the **cooking journal**.

## 3. Less help as you improve

Each map idea has a level for the cook:

| Level | What the recipe shows | How it's reached |
|---|---|---|
| 0: New | Full steps and why tags; the idea is introduced | — |
| 1: Shown | Full steps and why tags | Cooked once |
| 2: Named | "Make a soffritto" with no sub-steps; tap to see them | Cooked 2–3 times and a flashcard passed |
| 3: Yours | "You have leeks, butter beans and lemon. That's a braise: plan it." The cook sketches the plan, and CupboardCalc coaches and corrects it before cooking | Level 2, and planned well in coaching once |

A level can drop if the cook keeps opening the hidden steps or misses its flashcards. That keeps the
levels honest (quality bar, 01 §4).

This fading of help is what moves the cook from following to knowing. It's the rule of never
re-teaching what's known, applied to cooking.

**Freestyle.** At any point the cook can say what *they* plan to cook ("I'm thinking risotto with the
squash and the blue cheese"). CupboardCalc answers as a coach, pointing out what's good, what's missing and
which ideas it uses, rather than replacing it with its own recipe.

## 4. Flashcards in the dead time

While a timer runs ("simmer 12 min"), CupboardCalc offers one or two cards. They test ideas, never trivia:
"What fixes too salty?", "Spanish acid options?", "Ratio for a dressing?". Cards come only from ideas
in meals the cook has cooked (never test what hasn't been taught), with spaced-repetition scheduling. They
are always skippable, and a skipped card is not counted as a miss.

## 5. Cuisine rotation is the curriculum

"Make me a meal" picks the cuisine the cook has cooked least recently that still fits the stock (and
the toggles). Cuisines start with a broad list (Italian, Spanish, French, Greek, Levantine, Turkish,
North African, Indian, Sri Lankan, Thai, Vietnamese, Chinese, Korean, Japanese, Mexican, Caribbean,
British, Eastern European) and can be edited. A new cuisine brings its flavour base onto the map, and
later meals in it raise that base to level 2, then 3. Meals logged through "I cooked…" count too.

## 6. The friend's notebook

The recipes and tips she sends are pasted as text or photographed into the notebook. Haiku pulls out
her **moves** (her templates, swaps and rules of thumb), and the cook confirms each one. The confirmed
moves are added to the map marked "from her". Recipes can riff on her templates, and her tips appear
beside the steps they apply to ("she'd add the pasta water here").

Her words, her name and her recipes are personal data: they stay in the cook's storage and are never
in git.

## 7. Limits (said plainly)

- An app can't taste for you. The taste checkpoints only work if the cook actually tastes.
- AI cooking advice can be wrong. The checks (04) catch the structural errors (not vegetarian, not in
  stock, no time), not every bad flavour idea. The reflection step is how bad ideas get noticed and
  fed back.
- Intuition comes from repetition. The app makes each meal teach more, but it can't replace cooking
  often.
