import { PAGE_A } from "./ui-a.js";
import { PAGE_B } from "./ui-b.js";
import { VERSION } from "./shared.js";
// Admin + upload SPA. All DOM built with textContent/createElement (no innerHTML).
// Served with a per-request CSP nonce; no unsafe-inline.
export function renderPage(nonce, config) {
  return PAGE.replaceAll("__VERSION__", VERSION).replaceAll("__NONCE__", nonce)
    .replace("__CONFIG__", JSON.stringify(config).replaceAll("<", "\\u003c"));
}

const PAGE = PAGE_A + PAGE_B;
