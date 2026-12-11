# 11: Code map

> Status: **current** · 2026-12-11 (Stage 4). Updated at the end of every stage.

CupboardCalc is plain JavaScript modules, HTML and CSS with no build step and no runtime libraries (docs/05 §1). What
the browser loads is exactly what's in `app/`.

## Layout

| Path | What it is |
|---|---|
| `app/index.html` | The single page; loads `css/app.css` and `js/main.js` |
| `app/manifest.webmanifest` | Makes CupboardCalc installable (iPhone home screen, Chrome app window on the Mac) |
| `app/sw.js` | Offline cache, **only `cupboardcalc-*` caches** (docs/08 §2); network first, cache when offline |
| `app/css/app.css` | Tokens and layout from the approved mockups (docs/13); phone tab bar, Mac sidebar from 900 px |
| `app/icons/` | App icons (sprout on leaf green), made from `icon.svg` |
| `app/js/main.js` | **The controller**: holds the event log and the worked-out kitchen, turns taps into events (`commit`), the swipe, the sheets, the undo notice, routing |
| `app/js/views.js` | **The screens as HTML** (pure string builders): Kitchen header and list, first-run setup, the item sheet, quick add and its preview, Settings |
| `app/js/ui.js` | Shared helpers: escaping, "2 min ago", the sprout, the bottom sheet / Mac panel, the undo notice |
| `app/js/kitchen.js` | **The kitchen** (pure): locations, levels, kit, starters; name matching (`normalName`, `productId`); event builders; the reducer (`reduce`, undo included); `kitchenView` for one place (incl. `toCheck`); `usualLife` and `freshness` (now / check / soon); `describe` for the history |
| `app/js/quickadd.js` | Quick add without AI (pure): "2 aubergines, feta, half a dozen eggs" → items matched to known products; `guessLocation` for new ones |
| `app/js/events.js` | **The event log** (pure): ids, `makeEvent`, `mergeEvents` (union by id), archives (`toArchive`/`readArchive`), reducers (`notesFrom` for the 1a sync test, no longer shown). Ids keep creation order within a millisecond (a per-device counter) |
| `app/js/db.js` | IndexedDB `cupboardcalc`: stores `meta`, `events`, `snapshots`, `secrets` (the API key: `getSecret`/`setSecret`, never synced); numbered additive migrations; snapshots (last 10) |
| `app/js/sync.js` | `syncOnce`: one provider-neutral sync round (download, add what's new, upload only if the cloud lacks something, retry on a clash) |
| `app/js/gdrive.js` | Google Drive as the sync store: sign-in address, reading Google's return, the hidden app-folder file `cupboardcalc.json` |
| `app/js/renew.js` | **When** to renew the Google sign-in (pure, D26): token states, `shouldRenew` |
| `app/js/syncer.js` | **The scheduler**: sync ~3 s after a change, on returning to the app, every 30 s, when back online; silent renewal at safe moments; status and the 1a counters |
| `app/js/ai.js` | **The only file that calls Claude** (D34): key check, cap check, the request (structured output), reply checks, the `ai.usage` ledger event |
| `app/js/prices.js` | Prices per model, dollars → pounds, this month's spend by kind, the cap, cost estimates (pure) |
| `app/js/receipt.js` | Receipts (pure): the prompt and schema, `checkReading` (validates Claude's reply), `receiptKey`, the dictionary, `matchLines`, `receiptEvents`, `seenBefore`, `tiles` (photo pieces) |
| `app/js/cook.js` | Make me a meal (pure): cuisines, models, synced cook settings, the rotation, the stock as Claude sees it, the ideas and recipe requests and their schemas |
| `app/js/checks.js` | **Checks on cooking replies** (pure): vegetarian incl. hidden animal products and rennet, kit, stock and counts, cheap, portions, timers (added if missing), order, taste, lesson; `retryText` |
| `app/js/schedule.js` | When each step happens (pure): order with loop detection, one-cook timing, lanes, cue times |
| `app/js/run.js` | **A cooking session** (pure): the step, next/back/go to, timers as end times (start, +1 min, clear, ring once), cues by plan position, minutes left |
| `app/js/finish.js` | Finishing and the Journal (pure): `levelAfter`, `usedRows` (pre-filled), `leftoverPortions`, `finishEvents`, `journal`, `availability` (Cook again) |
| `app/js/compare.js` | The model comparison (pure): the five requests, typical/at-most estimate, blind order, summary and suggestion |
| `app/js/upkeep.js` | Easy upkeep (pure): "I cooked…" request, schema, `checkCooked`, `handRows`, `cookedEvents`; `shoppingList`; Inspire me request and `checkInspire` |
| `app/js/learn.js` | The map in use (pure): `indexMap`, `exposure`, `teachNext`, `mapLines`, `slotFillings`, `metIds`; answers per idea; **`levels`** (Shown/Named/Yours with drops), `nextStep`, `namedIds`; `cardSchedule`, `dueCards` (Review); plan coaching (`COACH_SYSTEM`, `checkCoach`, `coachEvents`, `planIdea`); reflection replies and ingredient cards (requests, schemas, checks) |
| `app/js/chat.js` | Talking about a meal (D86): the coach's prompt and schema, the conversation text, reply checks, and threads (a meal's reflection reply opens its thread) |
| `app/js/notebook.js` | The friend's notebook (pure): request, schema, `checkMoves`, `notebook` (name, sources, moves), `moveLines` |
| `app/js/foods.js` | The food list (pure): ~190 foods with count word, place, life, basic; `foodFor`, `suggest` (own items first), `countWords` |
| `app/js/config.js` | Public settings: the Google OAuth client id, version, the return address |
| `tests/*.test.js` | Node's test runner (`npm test`): events, sync rounds, renewal rules, Drive helpers, storage safety |
| `tools/serve.mjs` | Local server: `npm run serve` → http://localhost:8732/ |
| `tools/browser-test.mjs` | Headless Chrome on a throwaway profile (`npm run test:browser [-- --shots <dir>]`) |
| `.github/workflows/pages.yml` | On every push to `main`: both test suites, then publish `app/` to GitHub Pages |
| `app/map/*.json` | **The cooking map** (docs/18 §1): principles, bases, techniques, templates, ratios; written by hand, reviewed by the cook. `node tools/map-doc.mjs` regenerates docs/19 |
| `docs/` | These docs; `docs/design/` holds the mockups |

## Core ideas

1. **Everything is an event** (`events.js`). Nothing stored is ever edited: a removal is a new event that
   points at the old one. The current state is worked out from the events by a reducer.
2. **Sync is a union.** Because events never change, merging two devices is adding the events one lacks.
   There's no conflict to resolve at the data level; `syncOnce` only has to avoid overwriting a file that changed
   while it worked (the Drive version check), and starts again if it did.
3. **Per-device versus synced.** `meta` (device name, Drive token, counters) and `secrets` (the API key, from Stage
   2) never leave the device. Only `events` are synced and exported.
4. **Renewal is separate from sync** (`renew.js` decides, `syncer.js` acts), so the rules for not interrupting the
   cook can be tested on their own.
5. **Ids that two devices could both create are worked out, not random**: a product's id comes from its name
   (`p-feta` whether typed "Feta" or "feta" on either device), Home is `home`, places are `pl-<name>`. So doing the
   same thing on both devices before they sync gives one thing, not two.
6. **Undo is an event** (`undo {target}`); the reducer skips undone events. An undo can itself be undone.
7. **The shared origin** (docs/08 §2): every storage name starts `cupboardcalc`; `tests/safety.test.js` and the browser test
   enforce it.
