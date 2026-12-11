# CupboardCalc: rules for Claude

CupboardCalc is a personal kitchen app for one cook. It keeps a rough stock of what's in the kitchen (fed by
Aldi receipt photos), has Claude design vegetarian meals from that stock, runs a timed cooking screen,
and, above all, **teaches the cooking intuition behind the meals**.

**Read `docs/01-project-brief.md` first** (aims, the cook's requirements, quality bar, status, next
steps). If it exists on this Mac, read the private companion brief `~/Documents/CupboardCalc/personal-brief.md`
next (never copy anything from it into the repo). Then read the design doc for the area you're touching
(index: `docs/README.md`). Every decision, with its reason, is in `docs/00-decisions.md`.

Work in stages: plan, build, have the cook test, document (`docs/06-stages.md`). Don't one-shot big
features. **No code for a stage until the cook has said go.**

## The cook's data is sacred

1. The kitchen, journal, receipt dictionary, friend's notebook, map levels and settings live in the
   browser's IndexedDB (database `cupboardcalc`, on each device) and in the cook's Google Drive app folder.
   Never reset, wipe or overwrite them from code. A change to the stored shape goes through a new,
   numbered, **additive** migration (`docs/08-data-safety.md` §4). Never edit a shipped migration.
2. **Nothing personal in git**: no stock, receipts, journal, notebook, exports, API key, the cook's
   exact words or family details, and **nothing that identifies the friend** (D21). Personal words are
   listed outside the repo in `~/.config/cupboardcalc/private-words.txt`, and the pre-commit hook (`.githooks/pre-commit`) refuses any commit that contains one. Never weaken
   or bypass that hook (`--no-verify`).
3. **Other apps share the browser origin** `jungleskrog.github.io` (Tsundoku Tracker's database
   `antilibrary` lives there). Never open, read, change or delete another app's IndexedDB database,
   localStorage keys, caches or service worker. CupboardCalc's keys are all prefixed `cupboardcalc` (docs/08 §2).
4. Tests use a throwaway database (`cupboardcalc-test-*`), never `cupboardcalc`.
5. Never weaken the snapshot-before-change code, the event log's append-only rule, or `.claude/`
   settings and hooks. If a task seems to need it, **stop and ask the cook**.

## AI output is checked before it is shown

Every AI result is validated in code before it reaches the screen or the stored data: vegetarian
(including animal rennet), in stock, the cook's kit, real map ids, times present. See
`docs/04-recipes-and-cooking.md` §4. A failed check means one retry, then an honest error, never a
quiet pass.

## Money

The API budget is **£5 a month**, enforced in the app: at the cap, AI features stop and a notice says so
(docs/05 §5). Before running any paid job yourself (real-API tests, the model comparison, bulk card
writing), state the cost and wait for a yes. Default to the cheapest model that does the job well.

## Outside services

Anything new CupboardCalc comes to rely on (a library, a service, a font) goes into
`docs/09-outside-services.md` **the same day**: what it's for, how locked-in CupboardCalc is, and what would
replace it.

## Keep the docs true

At the end of every stage: add decisions to `docs/00-decisions.md` (next free D number, never rewrite an
old row), update the brief's status table (01 §6), add the stage to `docs/07-build-log.md`, and keep
the code map (from Stage 1) true. Each doc's status line says when it was last checked. A new chat must
be able to carry on from the docs alone.
