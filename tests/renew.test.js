import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenState, shouldRenew, EARLY_MS, IDLE_MS, SILENT_GAP_MS } from "../app/js/renew.js";

const now = 10_000_000;
const base = { state: "expired", justOpened: false, idleMs: 0, visible: true, busy: false, lastSilent: 0, now, connected: true };

test("token states", () => {
  assert.equal(tokenState(null, now), "none");
  assert.equal(tokenState({ access: "x", expiresAt: now + EARLY_MS + 1 }, now), "valid");
  assert.equal(tokenState({ access: "x", expiresAt: now + 1000 }, now), "expiring");
  assert.equal(tokenState({ access: "x", expiresAt: now }, now), "expired");
});

test("renews on opening, and when idle, but never while busy or hidden", () => {
  assert.equal(shouldRenew({ ...base, justOpened: true }), true);
  assert.equal(shouldRenew({ ...base, idleMs: IDLE_MS }), true);
  assert.equal(shouldRenew({ ...base, idleMs: IDLE_MS - 1 }), false);
  assert.equal(shouldRenew({ ...base, justOpened: true, busy: true }), false);
  assert.equal(shouldRenew({ ...base, justOpened: true, visible: false }), false);
});

test("renews early when idle, never with a good token, never when not connected", () => {
  assert.equal(shouldRenew({ ...base, state: "expiring", idleMs: IDLE_MS }), true);
  assert.equal(shouldRenew({ ...base, state: "valid", justOpened: true }), false);
  assert.equal(shouldRenew({ ...base, justOpened: true, connected: false }), false);
  assert.equal(shouldRenew({ ...base, state: "none", justOpened: true }), true);
});

test("no more than one silent try in five minutes (no reload loops)", () => {
  assert.equal(shouldRenew({ ...base, justOpened: true, lastSilent: now - 1000 }), false);
  assert.equal(shouldRenew({ ...base, justOpened: true, lastSilent: now - SILENT_GAP_MS }), true);
});
