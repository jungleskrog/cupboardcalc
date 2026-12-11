# 08: Data safety

> Status: **draft for the cook** · 2026-12-08. Built in Stage 1; checked again at every stage that touches storage.

**Goal:** the cook's kitchen, journal, receipt dictionary, the friend's notebook and their learning
levels are never lost. Code changes (including by Claude), a broken phone, a bad sync or a mistake must
all be survivable.

## 1. Where things live

| What | Where | In git? |
|---|---|---|
| Code, docs, the cooking map (`app/map/`) | `~/cupboardcalc` on the Mac; GitHub `jungleskrog/cupboardcalc` (public, D20) | Yes |
| **The cook's data** (live) | IndexedDB database `cupboardcalc` in each device's browser (iPhone home-screen app, Mac browser/app) | **Never** |
| API key | IndexedDB `cupboardcalc`, store `secrets`, on each device separately | **Never**, and never synced or exported |
| Synced copy | Google Drive app folder (`drive.appdata`, hidden from the Drive UI), file `cupboardcalc.json` | Never |
| Snapshots | IndexedDB `cupboardcalc`, store `snapshots` (the last 10) | Never |
| Exports | Wherever the cook saves them (`cupboardcalc-export-YYYY-MM-DD.json`) | **Never** (git-ignored; the pre-commit hook refuses them) |
| Private words (the friend's name and the like) | `~/.config/cupboardcalc/private-words.txt` on the Mac | Never; read by the pre-commit hook |
| Test data | IndexedDB `cupboardcalc-test-*`, wiped by the tests | Never |

## 2. The shared browser origin

Every GitHub Pages site under the cook's account is served from **one origin**, `jungleskrog.github.io`.
To the browser, CupboardCalc, Tsundoku Tracker and any future Pages app are the same site, so they share
IndexedDB, localStorage and caches.

- CupboardCalc uses only names prefixed `cupboardcalc` (D16): IndexedDB `cupboardcalc` and `cupboardcalc-test-*`, localStorage `cupboardcalc.*`,
  cache `cupboardcalc-v<N>`, and a service worker scoped to `/cupboardcalc/`.
- CupboardCalc never lists, opens or deletes anything else (Tsundoku's database is `antilibrary`). The rule runs both ways:
  Tsundoku's offline worker used to delete every other cache on the origin; since 2026-12-10 it deletes only its own. A test checks
  that the app's code only names `cupboardcalc*` stores.
- The cost of sharing an origin: any page on the origin could read CupboardCalc's API key. All the pages there
  are the cook's own, so this is acceptable, but no third-party script is ever loaded into CupboardCalc. Moving CupboardCalc
  to its own host later would give it its own origin.

## 3. Backups and snapshots

| Trigger | What |
|---|---|
| Every change | Appended to the event log (never edited in place); the Drive copy is updated after a short pause |
| Before every migration, restore or bulk action (receipt import, "I cooked…"); before sync merges at most once an hour (D27) | A snapshot in the `snapshots` store; the last 10 are kept |
| Weekly, if the cook allows | A reminder to download an export (Settings › Download everything) |
| Any time | Settings › Download everything / Restore from file (restoring takes a snapshot first) |

## 4. Changing the stored shape

- Each IndexedDB schema change is a new numbered migration (`app/js/migrations/NNN-name.js`), run
  in order on open, after a snapshot.
- **Additive only**: add stores, indexes and fields. Never delete or rename a store or field, and never
  rewrite old events. A field that's no longer wanted is left in place and ignored.
- A shipped migration is never edited. A test runs every migration from an empty database and from
  sample old-version data.

## 5. Sync between phone and Mac

The cook-facing behaviour (timings, status) is in docs/05 §2. Underneath:


- Both devices hold the full event log. Sync merges the two logs by event id (union) and keeps
  tombstones for deletions, as in Tsundoku Tracker (`mergeArchives`).
- Uploads are version-checked: if the Drive file changed since the last read, the app merges again
  and retries; it never overwrites blindly.
- A merge that would shrink the data by more than a little stops and asks the cook.

## 6. Layers of protection against code mistakes (including Claude's)

1. **CLAUDE.md rules** (data sacred, nothing personal in git, never touch other apps' storage).
2. **`.githooks/pre-commit`** (enabled with `git config core.hooksPath .githooks`): refuses a commit that
   contains a private word, an export file or anything that looks like an API key (`sk-ant-`).
3. **`.claude/settings.json`**: denies Claude reads and edits of `~/.config/cupboardcalc/` and of the browsers'
   IndexedDB folders.
4. **In the app**: append-only events, snapshots before risky actions, additive migrations, merge
   checks (§5), and tests on a throwaway database.
