// When CupboardCalc may renew its Google sign-in (D26). Google gives a browser app an access token for
// about an hour; renewing means a quick round trip to Google's page and back. To keep the phone
// and Mac in step (D22) without interrupting the cook, the round trip only happens when it can't
// get in the way. Pure functions, tested under Node.

export const EARLY_MS = 10 * 60e3;        // renew up to 10 minutes before the token runs out
export const IDLE_MS = 45e3;              // "idle": no tap, click or key for 45 seconds
export const SILENT_GAP_MS = 5 * 60e3;    // never try a silent renewal more than once in 5 minutes

/** none | valid | expiring | expired */
export function tokenState(token, now) {
  if (!token || !token.access) return "none";
  if (now >= token.expiresAt) return "expired";
  if (now >= token.expiresAt - EARLY_MS) return "expiring";
  return "valid";
}

/**
 * Should CupboardCalc go to Google now to renew silently?
 *   state       — tokenState
 *   justOpened  — the app has only just loaded (a round trip is barely noticed then)
 *   idleMs      — time since the cook last touched the app
 *   visible     — the app is on screen
 *   busy        — a screen that must never be left (cooking, unsaved input)
 *   lastSilent  — when the last silent attempt was made (ms) or 0
 *   connected   — the cook has connected Drive on this device
 */
export function shouldRenew({ state, justOpened, idleMs, visible, busy, lastSilent, now, connected }) {
  if (!connected || busy || !visible) return false;
  if (state === "valid") return false;   // "none" while connected (token lost) renews like "expired"
  if (lastSilent && now - lastSilent < SILENT_GAP_MS) return false;
  if (justOpened) return true;
  return idleMs >= IDLE_MS;
}
