# 14: Stage 1 plan: Kitchen

> Status: **built, in the cook's hands** · go given 2026-12-09. Steps 1a–1d built and published 2026-12-10; sync testing runs alongside real use (D33). Stage 1 ends with the cook's sign-off.

**Goal:** by the end of Stage 1, the cook keeps their kitchen stock by hand in CupboardCalc on the iPhone and the
Mac, and the two are always in step (D22). There's no AI in this stage, so it costs nothing to run.

It's built in four steps. Each ends with something the cook tries on their own devices.

## Step 1a: sync first, on the real devices

Sync is the riskiest part, so it's proven before anything is built on it.

- A bare CupboardCalc shell is published at `https://jungleskrog.github.io/cupboardcalc/`: install on both devices, a Settings
  screen, "Connect Google Drive", and a test list where anything typed on one device appears on the other.
- It starts from Tsundoku Tracker's `sync.js` / `gdrive.js` (provider-neutral sync; Drive's private app
  folder). Those modules are written and tested, but **not yet proven between the cook's own two devices**,
  and their last fix (silent sign-in renewal, when Chrome holds several Google accounts) is unconfirmed.
- Google signs CupboardCalc in for an hour at a time. Always-in-step sync needs that renewed quietly and reliably:
  in the background on the Mac, and when the home-screen app opens on the iPhone. This is tested
  specifically: leave both devices for two hours, then change something.
- **Cook's setup (about 5 minutes, steps written out when we get there):** in Google Cloud, add CupboardCalc's two
  addresses to the existing OAuth client that Tsundoku uses (`https://jungleskrog.github.io/cupboardcalc/` and
  `http://localhost:8732/`). The origin is already there.
- **Chosen (D26): Google Drive.** Renewal only at safe moments (`app/js/renew.js`); Settings shows counters
  (syncs, quiet renewals, times Google needed a tap, errors) so the test has numbers, not impressions.
- **If Drive sync can't be made reliable**, stop and decide with the cook. The fallbacks, best first:
  (1) a tiny free sync endpoint (Cloudflare Workers with its free storage, one more outside service,
  docs/09), (2) the camino-style server (the existing free Google server is short on memory), (3) Dropbox
  (Tsundoku had a working Dropbox version before).

**The cook checks:** both devices installed; a word typed on the phone shows on the Mac within about 30
seconds, and the other way round; airplane mode on the phone, add things, back online, and they arrive;
still syncing after two hours idle.

## Step 1b: the stored data

- IndexedDB `cupboardcalc` with stores `meta`, `events`, `snapshots`, `secrets` (empty until Stage 2).
- **Everything is an event**, appended, never edited (docs/08): `place.add`, `product.add`, `product.edit`,
  `stock.add`, `stock.set` (level or count), `stock.remove`, `undo`, each with an id, device, time and source.
- The current kitchen is worked out from the events (a reducer), with a cached copy for speed.
- Migrations `001-initial`; snapshots before migrations, restores and merges (last 10).
- Export / restore (one JSON file); restore takes a snapshot first.
- Fields that later stages need are stored from day one so nothing has to be rewritten: fresh life,
  vegetarian yes/check, always-there, map ingredient id (empty for now).

## Step 1c: the Kitchen, phone and Mac

Built to the approved mockups (docs/13, D24):

- **Kitchen** (phone 1 / Mac M1): place picker; the four locations; level bars and count badges; "use soon"
  shown for items given a fresh life (the fridge check card itself comes in Stage 4).
- **Changing stock:** swipe left on the phone (or right-click on the Mac) for low / out / used / edit; tap a
  count to change it; every change shows a small "Undo" for 8 seconds, and the History screen can undo anything.
- **Quick add** without AI: type "2 aubergines, feta" and CupboardCalc splits it into items, fills in location and
  pack size for known products, and asks location once for new ones. Products are remembered.
- **First run:** a short checklist of always-there items (salt, oil, pepper, common spices, stock cubes),
  ticked in one go.
- **Places:** Home plus a second kitchen to start; add or rename in Settings. The second kitchen can be kept
  rough.
- **Settings** (fifth tab on the phone, D25; the foot of the sidebar on the Mac): places, kit list
  (fan oven, gas hob, air fryer, rice cooker, scales; no blender), sync status and connect, export/restore,
  snapshots, about.
- **Cook / Map / Journal** tabs are present but say which stage brings them.
- The sync status sits in the Mac sidebar and in phone Settings (docs/05 §2).

## Step 1d: tests and docs

- `npm test`: Node's test runner for the reducer, migrations, merge, quick-add parser and snapshot rules.
- `npm run test:browser`: headless Chrome runs the screens on a throwaway database (`cupboardcalc-test-*`), checking
  that only `cupboardcalc*` storage is touched (docs/08 §2).
- A GitHub Actions workflow runs both on every push and publishes to Pages only when they pass.
- Docs: `11-code-map.md` and `12-running-it.md` written; 00, 01, 07 and 09 updated.

## Not in Stage 1

Receipts and the API key (Stage 2), recipes (3), "I cooked…", fridge check and decay (4), and everything
in the learning layer (5–6).

## Done when

The cook has used it for a few days on both devices and says go for Stage 2, and the definition of done in
docs/06 is met.
