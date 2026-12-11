# 05: Tech and cost

> Status: **draft for the cook** · 2026-12-08. Proposals P2–P5 in 00 until the cook agrees.
> Prices: Anthropic API list prices from the Claude API reference cached 2026-11-03. Re-check before relying on them.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| App | A **web app installed to the home screen** (PWA) on iPhone and Mac | No app store, one code base for both devices |
| Code | Plain **JavaScript modules**, HTML, CSS; **no build step** | Same as Tsundoku Tracker (`~/antilibrary`), which already runs on both devices; easy to maintain by hand |
| Storage | **IndexedDB** (database `cupboardcalc`) on each device | Works offline; holds everything (08) |
| Sync | The cook's **Google Drive app folder** (`drive.appdata`), one merged file | Starts from Tsundoku's `sync.js` / `gdrive.js` and its merge logic: written and tested, but not yet proven between the cook's two devices, so Stage 1 proves it first (docs/14, step 1a) |
| AI | **Anthropic API** called from the browser with the cook's key; structured outputs; prompt caching for the stable part of each prompt | No server needed; the checks run in the app (04 §4) |
| Hosting | **GitHub Pages** from the public repo (D20), at `https://jungleskrog.github.io/cupboardcalc/` | Free |
| Tests | **Node's test runner** for logic; a **headless Chrome** run for the screens; both on a throwaway database | Same as Tsundoku; data-safety code must be tested |

```
iPhone / Mac browser
 ├─ CupboardCalc app (static files)
 ├─ IndexedDB "cupboardcalc": products, stock events, journal, map levels, notebook, settings, usage ledger, API key
 ├─ Google Drive app folder: one synced file (everything except the API key)
 └─ Anthropic API (the cook's key, £5 cap)
```

**Why not a server:** nothing here needs one. Storage, sync and the AI calls can all
happen in the browser, which keeps CupboardCalc free and leaves nothing to look after.

## 2. Storage and sync

**The phone and Mac are always in step (D22).** A change on one appears on the other within seconds, with
no button to press:

| When | What happens |
|---|---|
| Any change (stock, cooking, a card) | Saved on the device at once; uploaded to Drive about 3 seconds later (changes close together are sent together) |
| The app is opened or comes back to the front | Downloads and merges anything new from the other device |
| While the app is open | Checks Drive for changes about every 30 seconds |
| No signal | Changes queue on the device; they go up when the connection is back |
| Both devices changed the same thing offline | The event log keeps both; for a level or count, the later change wins and the earlier one stays in the history (undoable) |

The status is always visible: "● Synced · just now" in the Mac sidebar and on the phone's Settings screen,
saffron "Waiting to sync" when offline, and red only if sync has failed for over an hour (with the reason).

How it differs from camino: camino keeps **one copy on a server**. CupboardCalc keeps **a full copy on each device**
and merges them through Drive, so it needs no server and works offline. The cost is that two devices can
briefly differ (seconds while both are online).

The full rules are in docs/08. In short: stock is an append-only **event log**, so the phone and Mac can
merge without losing anything; there are snapshots before every risky change; there's an export and
restore; and migrations are additive.

## 3. The API key

- The cook creates an Anthropic API key in the Console and pastes it into Settings once on each device.
- It's stored only in that device's IndexedDB: **never synced, never in git, never in an export**.
- The browser calls the API directly, which Anthropic allows with a browser-access header. That's fine
  for one person's own devices, but would not be acceptable for an app other people use.
- **Set a monthly spend limit in the Anthropic Console as well**, as a second safety net behind the
  app's own cap.

## 4. Models and what they cost

| Model | Model ID | Input / output, per million tokens |
|---|---|---|
| Haiku 5.5 | `claude-haiku-5-5` | $0.10 / $0.50 |
| Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 |
| Opus 5.5 | `claude-opus-5-5` | $4 / $20 |

Cost per action. These are **estimates**: token counts are guessed, and thinking is counted as output.
Stages 2 and 3 replace them with measured figures.

| Action | Tokens in / out (est.) | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |
|---|---|---|---|---|
| Read a receipt photo | 3k / 1.5k | **$0.001** | — | — |
| "I cooked…" → stock changes | 3k / 0.5k | **$0.0006** | — | — |
| Ingredient card | 1.5k / 0.6k | **$0.0005** | — | — |
| Mid-cook question | 4k / 0.3k | **$0.0005** | — | — |
| Three meal ideas | 5k / 1k | $0.001 | $0.02 | $0.04 |
| Full recipe | 6k / 4k | $0.003 | $0.05 | $0.10 |
| **One meal (ideas + recipe)** | | **$0.004** | **$0.07** | **$0.14** |
| Coach a plan / Freestyle | 5k / 2k | $0.0015 | $0.03 | $0.06 |

**A heavy month**: 25 meals from CupboardCalc, 10 coaching sessions, 8 receipts, 30 "I cooked…" notes, 30 cards and
10 questions.

| Recipes and coaching on | Month (est.) | Share of £5 (≈ $6.30) |
|---|---|---|
| Haiku 5.5 | ≈ $0.15 | 2% |
| Sonnet 5.5 | ≈ $2.10 | 33% |
| Opus 5.5 | ≈ $4.20 | 67% |

Opus fits, but leaves little room for a busy month. Prompt caching will bring all three down a little.

**Choosing the recipe model (Stage 3, D17).** Recipe quality *is* the teaching, so the choice is tested,
not assumed. Five of the cook's real stock situations are run through all three models, about $1.10 in
total, asked first. The cook compares the recipes **blind**, and the cheapest model that's good enough
becomes the default. A "think harder" button can use a stronger model for a single meal.

## 5. The budget in the app (D13)

- Every call records its token `usage` in a ledger, priced from one table in the code
  (`app/js/prices.js`), so a price change is a one-line edit.
- Settings › Budget shows this month's spend against £5, by kind of use (receipts, recipes, coaching,
  cards).
- At 80% a quiet notice appears on the home screen.
- **At the cap, AI features stop until the 1st of next month**, and a notice says so, with the date they
  come back. Every AI button shows the same notice instead of failing. What still works is in docs/10.
- The cap can be changed in Settings. That's the cook's choice, never the code's.
- Before each AI call the app estimates its cost; a call that would cross the cap isn't made.

## 6. Conventions (from Stage 1)

- Code in `app/` (`app/js/*.js` modules, `app/css/`), tests in `test/`, the cooking map as data in `app/map/`.
- Timestamps are ISO-8601 UTC strings; "today" uses the device's local date.
- Every AI call goes through one module (`app/js/ai.js`): it holds the key lookup, the ledger, the cap
  and the retries. No other file calls the API.
- Every check on AI output lives in `app/js/checks.js`, with a test for each check built from real
  examples.
