# 18: Stages 5–6 plan: the learning layer

> Status: **agreed with the cook's answers** (D55–D58) · 2026-12-11. Stages 5a–6c all built (v0.15.0, 2026-12-12); the map's content still open to the cook's review. Builds on docs/02 (how CupboardCalc
> teaches), which says *what* the learning is; this says *how it's built*, step by step.

**Goal:** the cook gets better at cooking *by intuition*: they recognise the pattern ("this is a braise"), know the
base each cuisine opens with, taste on purpose, and, over time, plan meals themselves. Everything already built
(stock, recipes, the cooking screen, the Journal) becomes the place where this happens. The AI makes it richer;
the map itself, the cards and the levels work with the AI off.

## 1. The cooking map: content, written once, reviewed by the cook

The map (docs/02 §1) is **data in the repo**: `app/map/*.json`, one file per kind (principles, bases, templates,
techniques, ratios). About 70 entries to start. It's written in Claude Code sessions like this one (no API cost)
and reviewed by the cook before it goes live, like camino's syllabus.

Each entry:

| Field | Example (template.lasagna) |
|---|---|
| `id` (permanent, never renamed) | `template.lasagna` |
| `kind`, `name`, `summary` (2–3 plain sentences) | template · Lasagna & gratins · "Layers of starch, a wet sauce, something creamy…" |
| `needs` (ideas that come first) | `technique.bechamel`, `principle.season-in-layers` |
| `slots` (templates only) | sheets · wet sauce · creamy · filling · top · oven |
| `cuisines` | Italian, Greek, British |
| `cards` (2–4 question/answer pairs, written here, not generated) | "A wet sauce needs what kind of filling?" → "A drier one, or the lasagna goes soggy." |
| `taste` (optional: a before/after the cook can do) | "Taste the sauce; add a pinch of salt; taste again." |

Ingredients are the one open-ended kind: an **ingredient card** is written by Haiku the first time the cook taps
*What is this?* on an item (≈0.05p, kept for good), so cards exist only for what the cook actually buys.

## 2. Recipes speak the map

- The recipe format gains `map_ids` (every idea the meal uses), and the `lesson`, each `why` and each `taste`
  carry a `map_id`. The checks (docs/04 §4) refuse ids that aren't on the map.
- *Make me a meal* tells Claude **what to teach next**: ideas the cook hasn't met whose `needs` are met, plus ideas
  that are due to be practised. The lesson is chosen from those, so lessons build on each other rather than
  landing at random.
- **Taste checkpoints get a question**: "What changed?" with three options and the right one, answered on the
  cooking screen before the explanation shows (mockup 6).
- **Predict first** (on ideas the cook has seen at least once): "The sauce tastes flat: what does it need?" with
  three options, before the step is shown.

## 3. Levels: help that fades (docs/02 §3)

The cook's level on each idea is **worked out from what they've done**, never set by hand, and can fall.

| Level | Recipes show it as | Reached by |
|---|---|---|
| 0 · New | full steps, why tags, introduced | — |
| 1 · Shown | full steps, why tags | cooked it once |
| 2 · Named | *"Make a soffritto"* with the sub-steps behind a tap | cooked it 3 times **and** one right answer about it: a card passed, or a right taste/predict answer while cooking (D57) |
| 3 · Yours | *"That's a braise: plan it"*: the cook plans, CupboardCalc coaches | at 2, and one plan of their own coached as sound |

It falls back a level if its cards are missed twice in a row, or the hidden sub-steps are opened on most of the
last three meals that used it. "Honest progress" (01 §4): nothing rises with time alone.

Recipes at level 2 come with the sub-steps in a `detail` list that the cooking screen hides until tapped (and
counts the taps).

## 4. Learning in the dead time

- **Flashcards** come from the map's own cards, only for ideas the cook has met (never test what wasn't taught).
  Scheduled with simple spaced repetition: a passed card waits longer each time (1, 3, 7, 16, 35 days); a missed
  one comes back soon.
- They live in an optional **Review** on the Map tab, never on the cooking screen (D56: the cook may want to do
  other things while a timer runs).
- **Reflection replies**: the note after a meal ("a bit heavy") gets one or two sentences back naming the idea
  behind it ("richness wants acid"), linked to the map (Haiku, ≈0.05p). Kept in the Journal.

## 5. The Map tab (mockups 9, M5)

Every idea grouped by kind, with its level dots. An entry opens to its summary, (for templates) its slots and every
meal that has filled each slot, the cook's reflections that touched it, its cards, and the friend's notes on it.
Templates at level 3 offer **Plan my own**.

## 6. Planning it yourself (Stage 6)

- **Plan my own** (from a level-3 idea) or **I'll plan it** (Cook tab, any time = Freestyle): the cook writes a
  rough plan in a few lines ("squash and sage lasagna, ricotta and lemon as the creamy layer, breadcrumb top").
- CupboardCalc **coaches**, not replaces: what's good, what's missing, which map ideas it uses, one question to think about
  (≈0.3p on Haiku, ≈5p on Sonnet: the coaching model is a setting like the recipe model).
- *Write it up* turns the plan into a full CupboardCalc recipe (the usual checks) to cook on the cooking screen. A plan
  coached as sound counts towards level 3.

## 7. The friend's notebook (docs/02 §7)

- **Settings › Notebook**: her name (kept in the cook's data only, never in the repo, D21), and **Add**: paste a
  recipe or tip she sent, or photograph a handwritten one.
- Haiku pulls out her **moves**: templates, swaps and rules of thumb, each linked to a map id where one fits. The
  cook confirms each (≈0.1p a recipe).
- Her moves are passed to *Make me a meal* (recipes can riff on them), appear beside the steps they apply to (*her
  rule*, mockup 6) and on the map entries they belong to.

## 8. Order of building

| Step | What the cook gets | AI cost to the cook |
|---|---|---|
| **5a · The map** | The starting map written and reviewed; the Map tab; recipes carry map ids; lessons chosen from what's next | none (the map is written in Claude Code) |
| **5b · Taste and reflect** | Taste questions, predict first, reflection replies, ingredient cards | ≈0.05p per reply or card |
| **5c · Her notebook** | Settings › Notebook, her moves on recipes and the map | ≈0.1p per recipe added |
| **6a · Levels and fading** | Levels worked out; named steps with hidden sub-steps; drops | none |
| **6b · Flashcards** | Cards during timers; Review on the Map tab | none (cards are written in the map) |
| **6c · Plan it yourself** | Plan my own, Freestyle, coaching, write it up | ≈0.3p a plan on Haiku |

A heavy month with all of it, on Haiku, stays under 10p of AI on top of meals and receipts (docs/05 §4).

## 9. Questions for the cook

1. **Her recipes and tips:** what form are they in now? Messages, photos of handwritten notes, links? That
   decides whether photos matter in 5c.
2. **Levels:** are the thresholds above right? (3 meals plus a card for *Named*; one sound plan for *Yours*.)
3. **Flashcards:** during timers only, or also the optional Review on the Map tab?
4. **The map:** I'll draft the ~70 starting entries in 5a for you to read before they go in. Any cuisines or
   kinds of cooking you particularly want covered from the start?
