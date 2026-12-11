# 10: Without the AI

> Status: **draft for the cook** · 2026-12-08

CupboardCalc has to stay useful when the AI is off: when the £5 cap is reached (D13), when there's no
connection, or if the API ever becomes too expensive or unavailable. The rule is that **no stored data
and no manual feature depends on the AI**. The AI makes things faster and richer; it's never the only
way to do something.

## What still works with the AI off

| Feature | With the AI | Without it |
|---|---|---|
| Kitchen stock, swipes, undo, places | — | Works fully |
| Receipts | Photo read automatically | Quick add by hand; "the usual" lists; the receipt dictionary still auto-fills known products when typed |
| "I cooked…" | Free text turned into changes | A pick-list: tick what you used and set its new level |
| Fridge glance, leftovers, shopping list | — | Works fully |
| Make me a meal | New recipes | **Cook again** from the journal: every recipe ever made is saved whole, with its timers, and is checked against current stock |
| Cooking screen, timers, cues | — | Works fully for saved recipes |
| Why tags, taste checkpoints | Written into each new recipe | Saved with each recipe; the map's entries are stored text |
| Flashcards | New cards written from new meals | Every card already written keeps its schedule |
| The cooking map, levels, journal | — | Works fully; levels still rise from cooking and cards |
| Coaching, Freestyle, ingredient cards, mid-cook questions | Yes | Shown as unavailable, with the notice |

## The notice

At the cap: "AI features are paused until 1 January: this month's £5 is used. Everything else works as
normal." It appears on the home screen and in place of each AI button. Under 80% of the cap nothing is
shown (05 §5).

## Building for it

From Stage 2, every AI feature is built with its non-AI path next to it, and a test runs each screen
with the AI switched off.
