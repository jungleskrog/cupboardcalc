// Keeps this device in step with the other one (D22): sync ~3 s after a change, when the app comes
// back to the front, every 30 s while it's open, and when the connection returns. Renews the
// Google sign-in only when it can't get in the way (renew.js, D26). Counts what happens so
// Stage 1a can measure how often the cook is asked to reconnect.
import { syncOnce, SignedOut } from "./sync.js";
import { driveStore, signInUrl, parseReturn, whoAmI } from "./gdrive.js";
import { tokenState, shouldRenew } from "./renew.js";
import { GOOGLE_CLIENT_ID, redirectUri } from "./config.js";

const DEBOUNCE_MS = 3000, POLL_MS = 30e3;
const SS = { state: "cupboardcalc.oauthState", back: "cupboardcalc.returnTo", silent: "cupboardcalc.lastSilent" }; // sessionStorage, this tab only

export function createSyncer({ store, onPulled, isBusy = () => false }) {
  let drive = null;                 // { access, expiresAt, hint, fileId, connected }
  let stats = null;                 // counts for Stage 1a
  let status = { state: "off", text: "Not connected", at: null };
  let timer = null, running = false, again = false, lastActivity = Date.now();
  const openedAt = Date.now();
  const listeners = new Set();

  const set = s => { status = { ...status, ...s }; listeners.forEach(f => f(status)); };
  const saveDrive = () => store.setMeta("drive", drive);
  const count = async (k, extra = {}) => { stats[k] = (stats[k] || 0) + 1; Object.assign(stats, extra); await store.setMeta("syncStats", stats); };

  function goToGoogle(silent) {
    const { url, state } = signInUrl(GOOGLE_CLIENT_ID, redirectUri(), { silent, hint: drive?.hint });
    sessionStorage.setItem(SS.state, state);
    sessionStorage.setItem(SS.back, location.hash || "#/kitchen");
    if (silent) sessionStorage.setItem(SS.silent, String(Date.now()));
    location.assign(url);
  }

  /** Called once on load: finishes a return from Google's page, if this is one. */
  async function finishReturn() {
    const ret = parseReturn(location.hash);
    if (!ret) return;
    const expected = sessionStorage.getItem(SS.state);
    const back = sessionStorage.getItem(SS.back) || "#/kitchen";
    const wasSilent = !!sessionStorage.getItem(SS.silent) && Date.now() - +sessionStorage.getItem(SS.silent) < 120e3;
    sessionStorage.removeItem(SS.state);
    history.replaceState(null, "", location.pathname + back);
    if (!expected || ret.state !== expected) { set({ state: "error", text: "Sign-in didn't match: try Connect again." }); return; }
    if (ret.error) {
      if (ret.needsYou) { await count(wasSilent ? "silentNeedsYou" : "interactiveFailed"); set({ state: "reconnect", text: "Tap to reconnect Google Drive" }); }
      else set({ state: "error", text: `Google said: ${ret.error}` });
      return;
    }
    drive = { ...(drive || {}), access: ret.access, expiresAt: ret.expiresAt, connected: true };
    if (!drive.hint) drive.hint = await whoAmI(ret.access);
    await saveDrive();
    await count(wasSilent ? "silentOk" : "interactive");
  }

  async function runOnce(reason) {
    if (!drive?.connected) { set({ state: "off", text: "Not connected" }); return; }
    const now = Date.now();
    const ts = tokenState(drive, now);
    if (ts === "expired" || ts === "none" || ts === "expiring") {
      const go = shouldRenew({ state: ts, justOpened: now - openedAt < 5000, idleMs: now - lastActivity, visible: document.visibilityState === "visible",
        busy: isBusy(), lastSilent: +sessionStorage.getItem(SS.silent) || 0, now, connected: true });
      if (go) { set({ state: "syncing", text: "Renewing the Google sign-in…" }); goToGoogle(true); return; }
      if (ts !== "expiring") {
        if (status.state !== "reconnect") set({ state: "waiting", text: "Sync resumes when you pause (renewing the Google sign-in)" });
        return;
      }
    }
    if (!navigator.onLine) { set({ state: "waiting", text: "Offline: changes are saved here and will sync" }); return; }
    set({ state: "syncing", text: "Syncing…" });
    try {
      const ds = driveStore(drive.access, { fileId: drive.fileId });
      const r = await syncOnce({
        store: ds,
        local: () => store.allEvents(),
        accept: async fresh => { await store.maybeSnapshot("before sync"); await store.addEvents(fresh); onPulled?.(fresh); },
      });
      if (ds.fileId !== drive.fileId) { drive.fileId = ds.fileId; await saveDrive(); }
      await count("syncs", { lastOk: new Date().toISOString() });
      set({ state: "ok", text: "Synced", at: Date.now(), pulled: r.pulled });
    } catch (e) {
      if (e instanceof SignedOut) { drive.expiresAt = 0; await saveDrive(); set({ state: "waiting", text: "Renewing the Google sign-in…" }); return; }
      const offline = !navigator.onLine || e instanceof TypeError;
      await count(offline ? "offline" : "errors", offline ? {} : { lastError: `${new Date().toISOString()} ${e.message}` });
      set(offline ? { state: "waiting", text: "Offline: changes are saved here and will sync" } : { state: "error", text: `Sync failed: ${e.message}` });
    }
  }

  async function run(reason) {
    if (running) { again = true; return; }
    running = true;
    try { await runOnce(reason); } finally { running = false; }
    if (again) { again = false; run("again"); }
  }

  return {
    async start() {
      drive = await store.getMeta("drive", null);
      stats = await store.getMeta("syncStats", { since: new Date().toISOString() });
      await finishReturn();
      for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run("visible"); });
      addEventListener("online", () => run("online"));
      setInterval(() => { if (document.visibilityState === "visible") run("poll"); }, POLL_MS);
      if (drive?.connected) run("open"); else set({ state: "off", text: "Not connected" });
    },
    /** After any local change: sync ~3 s later (changes close together go together). */
    changed() { clearTimeout(timer); timer = setTimeout(() => run("change"), DEBOUNCE_MS); },
    syncNow() { return run("button"); },
    connect() { goToGoogle(false); },
    async disconnect() { drive = null; await store.setMeta("drive", null); set({ state: "off", text: "Not connected" }); },
    onStatus(f) { listeners.add(f); f(status); return () => listeners.delete(f); },
    get status() { return status; },
    get stats() { return stats; },
    get account() { return drive?.hint || null; },
  };
}
