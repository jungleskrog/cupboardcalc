import { test } from "node:test";
import assert from "node:assert/strict";
import { signInUrl, parseReturn, NAME, SCOPE } from "../app/js/gdrive.js";

test("the sign-in address asks only for CupboardCalc's hidden Drive folder", () => {
  const { url, state } = signInUrl("cid", "https://jungleskrog.github.io/cupboardcalc/", { silent: true, hint: "a@b.c" });
  const q = new URL(url).searchParams;
  assert.equal(q.get("scope"), SCOPE); assert.match(SCOPE, /drive\.appdata$/);
  assert.equal(q.get("prompt"), "none"); assert.equal(q.get("login_hint"), "a@b.c"); assert.equal(q.get("state"), state);
  assert.equal(q.get("redirect_uri"), "https://jungleskrog.github.io/cupboardcalc/");
  assert.equal(NAME, "cupboardcalc.json");
});

test("reads Google's return, and spots when Google needs the cook", () => {
  const ok = parseReturn("#access_token=t&expires_in=3599&state=s");
  assert.equal(ok.access, "t"); assert.equal(ok.state, "s"); assert.ok(ok.expiresAt > Date.now());
  const no = parseReturn("#error=interaction_required&state=s");
  assert.equal(no.needsYou, true);
  assert.equal(parseReturn("#/kitchen"), null);
});
