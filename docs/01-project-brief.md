# 01: Project brief: the aims, exactly

> Status: **current** · 2026-12-09. Written so that a future Claude session, with none of the conversation
> history, can carry on without drifting.

**Read this first.** It's the single place that says what CupboardCalc is for, what the cook needs from it, what
"good" means here, and where the build stands. The other docs say *how*; this one says *why* and
*what next*.

> **Maintainer's note:** this repo is public, so personal details are kept out of it. On the author's Mac
> there's a private companion brief, `~/Documents/CupboardCalc/personal-brief.md`, with the cook's exact words.
> **If it exists, read it after this file.**

---

## 1. What this is

**CupboardCalc** is a personal kitchen app for one cook, on an iPhone and a Mac. It works out what's in the cupboard and what to make of it. It has three
jobs:

1. **Know roughly what food is in the house**: fridge, freezer, cupboard and the side (bread, fruit),
   in more than one kitchen.
2. **Turn it into good vegetarian meals.** Claude designs full, timed recipes from what's there.
3. **Teach the cooking intuition behind those meals.** This is the point of the app; the first two jobs
   make it possible.

## 2. The cook

- Vegetarian. Shops mostly at **Aldi** (UK), and likes to pick up unusual ingredients on a whim and have
  them turned into good meals.
- Usually cooks for **one**. Sometimes cooks in a **second, better-stocked kitchen** (a family home).
- Kit: **fan oven, gas hob**, air fryer, rice cooker, scales; **no blender**.
- Often cooks **without** the app, so the app must not depend on being used for every meal.
- Learns from a friend who cooks by intuition: knows what goes with what, has rules of thumb ("heat,
  oil, salt"), and riffs endlessly on templates such as lasagna. She shares recipes and tips.
- Right now cooking feels like finding the way in the dark. The aim is for it to make sense the way it
  does for the friend.
- Budget: **£5 a month** of Claude API to start (D7).

## 3. The cook's requirements

These are the non-negotiables. When in doubt, re-read these. The arrow says where each is met.

1. **Keep a stock check of the kitchen as simply as possible**, mainly from Aldi receipts: fridge,
   freezer, cupboard, and things on the side like bread. → docs/03.
2. **Unclear receipt lines are asked about once.** The cook explains, and the answer is stored so it
   never needs asking again. → the receipt dictionary, docs/03 §2.
3. **Updating stock on the fly must be easy**, because the cook often cooks without the app, and stock
   upkeep must not take over their life. This is the hardest requirement. → docs/03 §3: the "I cooked…"
   box, swipes, fridge glance. Target: no upkeep step over about 20 seconds.
4. **Recipes designed by Claude from what's in stock**, so unusual finds become good meals. → docs/04.
5. **A default "make me a meal"**, plus checkboxes for quick, light, cheap/rich and high protein, and
   custom instructions ("this cuisine", "use this"). → docs/04 §1.
6. **The default cycles through different cuisines** rather than relying on one. → docs/02 §5.
7. **Recipes given in full and timed, with timers**, and prompts like "put the kettle on" where needed.
   → docs/04 §5.
8. **Quantities are kept, and the stock is updated at the end of a recipe.** → docs/04 §6.
9. **Portions:** usually one person, but it can be specified, as can one, two or three nights. If
   nothing is chosen, the AI chooses. → D12, docs/04 §1.
10. **A cooking education tool in which the cook actually progresses.** The aim is **intuition**, not
    just following instructions. Flashcards during a recipe have a small place. The structure of the app
    has to be designed around this. → docs/02, the core of the design.
11. **The friend's recipes and tips are part of it.** → docs/02 §7.
12. **Vegetarian; no cheese with animal rennet.** → D2, D11, docs/04 §4.
13. **Phone and Mac, always in step**, like camino: a change on one appears on the other automatically. → D6, D22, docs/05 §2, docs/08 §5.
14. **When the £5 runs out, AI features stop and a notice says so.** → D13, docs/05 §5, docs/10.
15. **Documented thoroughly enough that any new Claude Code chat can carry on from the docs alone.**
    → this docs set, CLAUDE.md.
16. **Several kitchens (places)**, with more addable. → D5, docs/03 §1.

## 4. What "good" means here: the quality bar

These rules come from the author's earlier AI-tutor apps, where each one followed a real problem. New
items are added as the cook reports problems with CupboardCalc.

- **The AI proposes, the app validates.** Nothing the model returns reaches the screen or the stored
  data unchecked: vegetarian and rennet, in stock, the cook's kit, real map ids, every step timed.
  Malformed output must never crash a screen.
- **Never test what hasn't been taught.** Flashcards and predictions come only from ideas in meals the
  cook has actually cooked.
- **Never re-teach what's known.** Help fades as ideas are learned (docs/02 §3).
- **Progress is shown honestly.** Levels rise only through cooking and passing checks, never with time
  alone, and they can fall.
- **Upkeep stays tiny.** No stock task over about 20 seconds; nothing ever demands a full stock-take.
- **Never lose the cook's data** (docs/08).
- **Costs are known before they're spent.** Every AI action's cost is measured and shown; the cap is
  hard.

## 5. What CupboardCalc is not

- Not a calorie or macro tracker. "High protein" is a goal for a recipe, not a diary.
- Not a weekly meal planner (though it can cook for 2–3 nights).
- Not a gram-accurate inventory (D4).

## 6. Status

| Date | Stage | State |
|---|---|---|
| 2026-12-12 | Notebook and use-by | Her recipes kept whole with a notebook page, Cook it, remove; Rich buys nothing; use-by dates on items. 128 logic + 48 browser tests |
| 2026-12-12 | First-meal fixes | Proper plates and portion sizes, feedback goes into requests, nights match the idea, longer reviews, conversations after a meal and Ask while cooking. 126 logic + 46 browser tests |
| 2026-12-12 | Cooking clock | Where am I? on the cooking screen (plan by the clock, pause, line up), ready-made first in recipes, the doubled Notice wording fixed. 123 logic + 45 browser tests |
| 2026-12-12 | 4b: Less logging | Built and published: the Used bar, everyday items estimated, Still got these? before cooking, the pre-shop check, herbs and spices assumed, use-by shown. 121 logic + 45 browser tests |
| 2026-12-12 | Fixes from first use | The cook's first try: recipe schema too large for the API (fixed: flat format + safety net); Google sign-in mismatch (the redirect address in Google Cloud doesn't match exactly: the cook to correct it); quick add with details, Haiku tidy, food list, count words, suggestions, Always have; level↔count switch bug fixed; to buy only when low; tab icons. 117 logic + 43 browser tests |
| 2026-12-12 | 6c: Plan it yourself | Built and published: plan, coach, write it up; coaching model setting. **The learning layer (Stages 5–6) is complete.** 108 logic + 42 browser tests. **Next: Stage 7, polish, after the cook's real use** |
| 2026-12-12 | 6b: Review | Built and published: Review on the Map tab (due count, one card at a time, show answer, got it / missed it, summary), spaced 1-3-7-16-35 days. 107 logic + 41 browser tests. **Next: 6c, plan it yourself** |
| 2026-12-12 | 6a: Levels and fading | Built and published: levels from what the cook has done (Shown, Named, Yours; drops), shown on the map with what it takes to go up; Named ideas written short in recipes with *Show how*. 106 logic + 40 browser tests. **Next: 6b, Review cards on the Map tab** |
| 2026-12-12 | 5c: The notebook | Built and published: Settings › Notebook (her name, paste what she sent, keep her moves), her moves in ideas and recipes, "her rule" on steps, her way on the map. Mockup images regenerated without the old name. 104 logic + 40 browser tests. **Next: 6a, levels and fading help** |
| 2026-12-12 | 5b: Taste and reflect | Built and published: What changed? on taste checkpoints, predict-first on met ideas, replies to post-meal notes (Journal and map), ingredient cards. A real bug found by the browser test (the card button inside the item sheet did nothing) fixed. 101 logic + 39 browser tests. **Next: 5c, the friend's notebook** |
| 2026-12-12 | 5a: The map | Built and published: the Map tab (Ready to learn; ideas by kind with dots; idea pages with summary, builds on / leads to, template slots and what has filled them, your meals, cards); recipes speak the map and lessons come from what's next. 98 logic + 37 browser tests. **Cook: reinstall from the new address; review the map (docs/19). Next: 5b** |
| 2026-12-11 | 5a: The map (draft) | The plan agreed (D55–D58). The starting map drafted: 67 ideas (15 principles, 13 bases, 16 techniques, 16 templates, 7 ratios), each with a summary and cards; links checked; all vegetarian. **Waiting for the cook to review docs/19** |
| 2026-12-11 | 5–6: Plan | The learning layer planned (docs/18) |
| 2026-12-11 | 4: Easy upkeep | Built and published: "I cooked…" (AI or by hand), the fridge check with usual-life defaults and Use now, the shopping list with Inspire me, logged meals in the Journal. 87 logic + 36 browser tests. **Next: Stages 5–6, the learning layer; the 3d comparison still waits for the cook's kitchen and yes** |
| 2026-12-11 | 3d: Compare tool | Built and published (not run): the blind model comparison in Settings › Cooking. **Needs the cook's real kitchen and a yes to typically ≈71p, at most £1.57.** Then Stage 4 |
| 2026-12-11 | 3c: Finishing | Built and published: what you used pre-filled and correctable, one tap to update the kitchen, leftovers to fridge or freezer, a rating and a note, the Journal (meals and recipes not cooked yet), Cook again with today's gaps marked (no AI). 74 logic + 30 browser tests. **Next: 3d, the recipe model comparison (≈90p, needs the cook's yes and a real kitchen)** |
| 2026-12-11 | 3b: Cooking screen | Built and published: dark big-text screen, lanes with a now line, timers from the clock (ring once, +1 min), cues by plan position, wait-for notes, why and taste, screen kept awake, carry on after leaving, Mac steps list and keys. 68 logic + 28 browser tests. **Next: 3c, finishing (stock taken off, leftovers, rating, Journal)** |
| 2026-12-11 | 3a: Make me a meal | Built and published: the Cook tab (toggles, cheap↔rich, people, nights, free text, rotation), three ideas then the full recipe, all recipe checks with one retry, the recipe page (lesson, ingredients, how it runs, steps with why/taste/cues), Settings › Cooking (recipe model, cuisines). 64 logic + 23 browser tests. **Cook: try Make me a meal once the kitchen is in (≈0.3p a meal on Haiku). Next: 3b, the cooking screen** |
| 2026-12-10 | 2: Receipts | Built and published: API key per device, synced ledger and £5 cap with notices, receipt scan (phone camera / Mac drop) read by Haiku, questions once then remembered, meat skipped, review on phone and Mac, duplicate warning. 53 logic + 20 browser tests (API faked, no cost). **Cook: add an API key on each device and scan a real Aldi receipt (≈0.2p)** |
| 2026-12-10 | 1b–1c: Kitchen | Built and published: stock by place and location, levels and counts, quick add, first-run starters, item sheet, swipe and right-click, undo everywhere, places, kit list, restore. 37 logic + 14 browser tests. **Cook: use it day to day on both devices; sync testing carries on alongside (D33)** |
| 2026-12-09 | 1a: Sync test | Built and published: app shell (phone tabs, Mac sidebar), event log, IndexedDB, Drive sync with careful sign-in renewal (D26), offline cache, 21 logic + 8 browser tests. **Waiting for the cook: Google Cloud setup, then testing on both devices (docs/14 §1a)** |
| 2026-12-09 | 0: Look | **Done.** Ten phone and five Mac mockups approved (D24); Settings a fifth tab (D25); sync made explicit (D22). **Stage 0 complete.** Stage 1 plan in docs/14, **awaiting the cook's go**. **Waiting for the cook's approval (docs/13 §6)**, then Stage 1 |
| 2026-12-09 | 0: Plan | Docs 00–10 done; name CupboardCalc (D19); public repo for GitHub Pages with generic docs (D20) |

## 7. Open questions

None at the moment.

## 8. Next steps

1. The cook adds CupboardCalc's address to the Google OAuth client, installs CupboardCalc on both devices and connects Drive (docs/12).
2. The cook keeps their real kitchen in CupboardCalc for a few days and reports anything awkward; sync numbers in Settings › Sync numbers.
3. Scan a first real Aldi receipt; we check the reading together (docs/15 §4).
4. Then Stage 3: Cook.
