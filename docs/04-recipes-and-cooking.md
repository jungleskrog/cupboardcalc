# 04: Recipes and cooking

> Status: **draft for the cook** · 2026-12-08. Built in Stage 3; learning parts filled in Stages 5–6.

## 1. Asking for a meal

The **Cook** screen has one big button, **Make me a meal**, and options under it:

| Option | Values | Effect |
|---|---|---|
| Quick | on/off | Total time ≤ 30 min |
| Light | on/off | Lighter dishes: more veg, less cheese and cream |
| Cheap ↔ rich | three-way | Cheap uses only what's in stock and the always-there items; rich can suggest one extra |
| High protein | on/off | Aims for ≥ 30 g protein a portion (eggs, pulses, tofu, dairy, seitan) |
| People | 1 (default) / 2 / 3 / 4+ | How many eat each night |
| Nights | 1 / 2 / 3 / AI's choice (default) | How many nights it should cover. With AI's choice, the model decides from the stock and whether the dish keeps well (a lasagna or curry often makes 2–3; a stir-fry 1). Extra nights become a leftovers item (03 §4) |
| Custom | free text | "Korean", "use the halloumi", "something like her squash lasagna" |
| Use it soon | on by default | Favours fresh items near their end |

With no custom cuisine, CupboardCalc picks one by rotation (02 §5).

**Choose from three.** The request returns three short meal ideas (name, cuisine, one line, time, the
lesson it would teach). The cook picks one, and only then is the full recipe written. That's cheaper
than writing three full recipes and gives the cook a real choice.

## 2. What goes to the model

- The active place's stock (name, amount, use-soon flag), always-there items, and the kit list.
- The toggles and custom text.
- Cuisine history (last ~10 meals) and the rotation pick.
- The cook's map levels (which ideas are new / shown / named / theirs) and the ids allowed.
- The friend's moves (short form).
- The rules: vegetarian, no blender, the output format.

The stable part (rules, format, map list) goes first so it can be cached.

## 3. The recipe format

The model returns structured JSON (structured outputs), roughly:

```
recipe
  title, cuisine, people, nights, total_minutes, lesson_id
  storage? {where, days, reheat}     ← required when nights > 1
  ingredients[]: stock_item_id | always_there | to_buy, name, amount (in words + rough level used)
  steps[]:
    id, text, minutes, active|waiting,
    starts_after[] (step ids)       ← lets steps run in parallel
    timer? {minutes, label}
    cue? "put the kettle on now"     ← fired at the right moment
    why? {map_id, text}
    taste? {instruction, what_to_notice}
    predict? {question, options[], answer}
    level_shown: full | named          ← from the cook's map level
  map_ids[] (every idea used)
  notes_from_friend[]?
```

`starts_after` turns the steps into a small plan, so CupboardCalc can work out the order, the total time, and
when to fire a cue such as "put the kettle on" (for example 4 minutes before the step that needs
boiling water).

## 4. Checks (code, before anything is shown)

A recipe that fails a check is retried once with the failure explained. If it fails again, the cook
sees an honest error and nothing is charged twice.

1. **Vegetarian.** No meat, fish or seafood, and no hidden animal products: fish sauce, anchovy (in
   Worcestershire sauce and some pestos), shrimp paste, gelatine, lard, suet, chicken or beef stock.
   **No animal rennet (D11):** Parmesan (Parmigiano Reggiano), Grana Padano, Pecorino Romano, and
   Gorgonzola or Manchego unless the stocked product is marked vegetarian. The check proposes swaps
   (Italian-style vegetarian hard cheese, vegetarian blue). Products are marked vegetarian yes/check
   in the catalogue (03 §1), and "check" items are refused until the cook confirms them.
2. **In stock.** Every ingredient is a stock item in the active place, an always-there item, or marked
   `to_buy`. On "cheap", nothing is to_buy. Amounts can't be more than is there.
3. **Kit.** Only kit the cook has (D3): fan oven, gas hob, air fryer, rice cooker, scales; no blender
   (a stick blender only if added in Settings). Oven temperatures are **fan** temperatures; hob heat is
   given as gas flame (low / medium / high), with what to look and listen for.
4. **Portions.** `people` and `nights` match the request (or are the AI's stated choice); with
   nights > 1 the storage note is present and the dish is one that keeps.
5. **Times.** Every step has minutes; the total is within the toggle (quick ≤ 30); timers are present for
   anything waiting longer than 2 minutes.
6. **Map.** Every `map_id` exists; the lesson is one of them; at least one taste checkpoint.
7. **Order.** `starts_after` has no loops and points at real steps.

Ingredient cards, receipt readings and "I cooked…" proposals have their own smaller checks (valid
products, levels that exist, no invented stock).

## 5. The cooking screen

- **Start: get everything out.** A checklist of what to take out and what to prep first (mise en place),
  with the first cues ("oven on to 200 °C now").
- **One step at a time**, big text, a slim timeline across the top showing what's running in parallel.
- **Several timers at once**, each named ("rice", "onions"), with a sound and a banner. They keep
  running if the cook moves to another step.
- **Cues** pop up at the right time ("put the kettle on: you'll need it in 4 minutes").
- **The screen stays awake** (Wake Lock) while cooking.
- **Why**, **taste** and **predict** appear inline (02 §2). Flashcards are offered while a timer runs
  (02 §4).
- **Ask** button: a quick question mid-cook ("I've no lemon, what instead?"), answered with Haiku using
  the recipe and stock.

**Known limit to check in Stage 3:** a web app on an iPhone can't reliably sound an alarm while the
screen is locked or the app is in the background. The screen therefore stays awake during cooking, and
timers resync from real clock time when the app comes back. If that isn't good enough, a later stage
can look at alternatives.

## 6. Taking stock off

At the end: "Here's what I think you used". Each ingredient is shown with its new level or count,
editable with a tap ("whole onion", "none left"). One tap confirms. Then comes the 20-second reflection
(02 §2). The meal is saved to the journal with its cuisine, lesson and map ids, and can be cooked
again from there.
