# 09: Outside services

> Status: **living register** · from 2026-12-08. Anything new CupboardCalc comes to rely on (a service, a library, a font)
> is added here the same day (CLAUDE.md), with its lock-in and what would replace it.

| Company / tool | What for | Lock-in | What replaces it |
|---|---|---|---|
| **Anthropic** | Receipt reading (live, Haiku 5.5), later recipes, coaching, cards | Medium: one module (`app/js/ai.js`) with plain HTTP calls. With the AI off, the app still works (docs/10) | Another model provider behind the same module; or no AI (docs/10) |
| **Google Drive** | Syncing the phone and Mac | Low: one module (`gdrive.js`) behind a provider-neutral `sync.js`; export/restore works without it | Dropbox (Tsundoku had a Dropbox version), iCloud Drive via file export, or manual export |
| **Google Cloud (OAuth client)** | Signing in to Drive | Low: the client from Tsundoku with CupboardCalc's address added | A new OAuth client; or another sync provider |
| **GitHub** | Code backup; maybe hosting (Pages) | Low: git works with any remote; the static files can be hosted anywhere | Cloudflare Pages, Netlify, or any static host |
| **Aldi** | Receipts are read in Aldi's format | None: the receipt reader works on any printed receipt; the dictionary is per printed line | Other shops' receipts work the same way |
| **Apple / Google browsers** | The app runs in Safari (iPhone) and Chrome or Safari (Mac) | Low: standard web features only. iPhone limits on background timers are noted in docs/04 §5 | — |

## Libraries and tools

**None in the app.** No third-party code is loaded into CupboardCalc (plain JavaScript), which also keeps the shared origin
safe (08 §2).

| Tool | What for | Replaces it |
|---|---|---|
| Node.js (built-in test runner) | `npm test` | Any JavaScript runtime with a test runner |
| Google Chrome (headless) | `npm run test:browser` and screenshots | Any Chromium |
| GitHub Actions | Tests and publishing on every push | Run the tests locally and copy `app/` to any static host |
