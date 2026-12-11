// Small shared UI helpers: escaping, times, the bottom sheet and the undo notice.

export const $ = (s, el = document) => el.querySelector(s);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function ago(iso, now = Date.now()) {
  if (!iso) return "";
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const SPROUT = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18V9" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M10 10C10 5 6.5 3 3 3c0 4 2.5 7 7 7zM10 9c0-3.5 2.6-5.5 6.5-5.5 0 3.4-2.3 5.5-6.5 5.5z" fill="currentColor" opacity=".75"/></svg>`;

/** The bottom sheet (phone) / panel (Mac). One at a time. */
export function createSheet(root) {
  root.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheetup" role="dialog" aria-modal="true"><div class="grab"></div><div class="sheet-body"></div></div>`;
  const body = root.querySelector(".sheet-body");
  let onClose = null;
  const api = {
    open(html, { closed } = {}) { body.innerHTML = html; root.classList.add("open"); onClose = closed || null; const f = body.querySelector("[autofocus]"); if (f) setTimeout(() => f.focus(), 50); },
    update(html) { body.innerHTML = html; },
    close() { root.classList.remove("open"); body.innerHTML = ""; const f = onClose; onClose = null; f?.(); },
    get isOpen() { return root.classList.contains("open"); },
    body,
  };
  root.addEventListener("click", e => { if (e.target.closest("[data-close]")) api.close(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && api.isOpen) api.close(); });
  return api;
}

/** The undo notice: "Feta → low · Undo", for 8 seconds. */
export function createToast(root) {
  let timer = null, action = null;
  root.addEventListener("click", e => { if (e.target.closest("[data-undo]") && action) { const a = action; hide(); a(); } });
  function hide() { root.classList.remove("show"); action = null; clearTimeout(timer); }
  return {
    show(text, undo) {
      action = undo || null;
      root.innerHTML = `<span>${esc(text)}</span>${undo ? `<button data-undo>Undo</button>` : ""}`;
      root.classList.add("show");
      clearTimeout(timer); timer = setTimeout(hide, 8000);
    },
    hide,
  };
}
