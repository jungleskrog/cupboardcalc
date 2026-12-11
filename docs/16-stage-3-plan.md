# 16: Stage 3 plan: Cook

> Status: **3a, 3b and 3c built and published** 2026-12-11 (v0.6.0); **3d tool built** (v0.7.0), waiting for the cook to run it (real kitchen + a yes) · go given 2026-12-11. The cook's open answers taken as the defaults: the 18-cuisine list
> (editable), the screen kept awake for iPhone timers, and the model comparison (≈90p) asked again before it runs (3d).

**Goal:** "Make me a meal" turns what's in the kitchen into a good vegetarian recipe, fully timed, cooked on a screen
that runs the timers and cues, with the stock taken off at the end. The recipe format carries the learning fields
(lesson, why, taste) from day one, so Stage 5 adds screens, not a rewrite (docs/06).

## Steps

| Step | What the cook gets |
|---|---|
| **3a · Make me a meal** | The Cook tab (mockups 3 and M3): toggles, cheap ↔ rich, people, nights (or CupboardCalc picks), free text; the cuisine rotation; three short ideas, then the full recipe for the one picked; every recipe checked in code before it's shown; a recipe page with ingredients, an overview of how the jobs overlap, and the steps |
| **3b · The cooking screen** | Mockups 5, 6 and M4: one step at a time, lanes, several timers, cues at the right moment, why and taste inline, screen kept awake, timers caught up from the clock after switching away |
| **3c · Finishing** | Mockup 7: what you used (pre-filled), one tap to update the kitchen, leftovers into the fridge, a 20-second rating, the Journal, Cook again (works with AI off) |
| **3d · Choosing the recipe model** | 5 requests on the real kitchen; one idea each; Haiku, Sonnet and Opus write the same recipe; compared blind; cheapest good enough in ≥ 4 of 5 suggested (typically ≈71p, at most £1.57, asked first; D50, D51) |

## 3a in detail

- **Two calls.** *Ideas* (three short ideas, cheap) and *recipe* (the full recipe for the picked idea only). Both use
  the recipe model from Settings › AI: **Haiku 5.5 until the 3d comparison** (cheapest first), Sonnet 5.5 or Opus 5.5
  selectable. Ideas ≈0.1p on Haiku; a full recipe ≈0.3p on Haiku, ≈5p on Sonnet, ≈10p on Opus (docs/05 §4).
- **What Claude is told:** the active place's stock (id, name, amount, where, use-soon), the always-there items, the
  kit, the toggles, people and nights, the free text, the cuisines to use (rotation), and what was cooked recently.
- **Cuisine rotation** (docs/02 §5): the cuisine cooked least recently that's on the list leads; the other two ideas
  come from the next least recent. Free text naming a cuisine takes over.
- **Checks in code** (docs/04 §4), with one retry that tells Claude what failed, then an honest error:
  1. vegetarian, including hidden animal products and rennet cheeses (D11);
  2. every ingredient in stock in this place, always there, or flagged to buy (nothing to buy on "cheap");
     counts no more than what's there;
  3. only the cook's kit (no blender unless added);
  4. people and nights as asked, and a storage note when it covers more than one night;
  5. every step timed; "quick" within 30 minutes; a timer on every wait over 2 minutes (added in code if missing);
  6. step order: every "after" points at a real earlier step, no loops; at least one taste checkpoint; one lesson.
- **Kept safe:** the ideas and the recipe are kept on the device until used; each generated recipe is saved
  (`recipe.saved`) so it can be cooked again and appears in the Journal (3c).
