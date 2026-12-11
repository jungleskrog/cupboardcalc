# 06: Stages

> Status: **draft for the cook** · 2026-12-08

One stage at a time: plan → build → the cook tests on their own phone and kitchen → document → the cook
says go for the next one. Each stage ends usable on its own.

| # | Stage | What the cook can do at the end | AI |
|---|---|---|---|
| 0 | **Plan + look** | Step 1: read and agree these docs. Step 2: approve mockups of the main screens (docs/13) | — |
| 1 | **Kitchen** | Keep stock by hand on phone and Mac: places, locations, levels/counts, always-there items, swipe edits, undo, Drive sync, export/restore, snapshots | No |
| 2 | **Receipts** | Photograph an Aldi receipt; known lines go in, unknown ones ask once and are remembered. API key, usage ledger, the £5 cap and its notice | Haiku |
| 3 | **Cook** | Make me a meal (toggles, people, nights, rotation, three ideas → full recipe), all checks, the cooking screen with timers and cues, stock taken off, leftovers, journal. The blind model test | Chosen in the test |
| 4 | **Easy upkeep** | "I cooked…" box, fridge glance, fresh-life decay, use-it-soon, shopping list | Haiku |
| 5 | **Learning I** | The cooking map (written and reviewed with the cook), why tags, taste checkpoints, lesson of the meal, reflection, ingredient cards, the friend's notebook | Yes |
| 6 | **Learning II** | Levels and fading help (shown → named → yours), predict-first, flashcards during timers, plan-it-yourself coaching, Freestyle | Yes |
| 7 | **Polish** | First-run walkthrough, fixes from real use, docs complete (code map, running it, maintaining by hand) | — |

**Why this order:** the stock has to be trustworthy before recipes can use it, and the recipes have to
be good before the teaching can hang on them. The recipe *format* carries map ids, why tags and taste
checkpoints from Stage 3, so Stage 5 adds screens and the map itself, not a rewrite.

## What "done" means for every stage

- Works on the cook's iPhone and Mac with real data. The cook has tried it and said go.
- Tests for its logic and screens pass (`npm test`), on a throwaway database. **Tests pass before every
  commit.**
- Every AI path has its checks, and each check has tests built from real examples, including every
  problem the cook reported.
- Measured costs replace the estimates in docs/05 §4.
- Docs updated: decisions (00), status (01 §6), build log (07), code map (11), outside services (09).
