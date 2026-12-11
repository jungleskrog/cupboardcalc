// The browser origin is shared with other apps (docs/08 §2, D16): CupboardCalc's code may only name its own storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const files = ["app/sw.js", ...readdirSync("app/js").map(f => `app/js/${f}`)];
const src = Object.fromEntries(files.map(f => [f, readFileSync(f, "utf8")]));

test("only cupboardcalc-prefixed IndexedDB, cache and session keys", () => {
  for (const [f, s] of Object.entries(src)) {
    for (const m of s.matchAll(/(?:indexedDB\.open|caches\.open|sessionStorage\.(?:get|set|remove)Item|localStorage\.(?:get|set|remove)Item)\(\s*["'`]([^"'`]+)/g))
      assert.match(m[1], /^cupboardcalc/, `${f} names "${m[1]}"`);
    assert.ok(!/indexedDB\.(deleteDatabase|databases)/.test(s), `${f} lists or deletes databases`);
    assert.ok(!/localStorage\.clear|sessionStorage\.clear/.test(s), `${f} clears shared storage`);
  }
});

test("the service worker deletes only its own old caches", () => {
  assert.match(src["app/sw.js"], /k\.startsWith\("cupboardcalc-"\) && k !== VERSION/);
});

test("no API key or personal file is in the app", () => {
  for (const [f, s] of Object.entries(src)) assert.ok(!/sk-ant-[A-Za-z0-9]/.test(s), f);
});
