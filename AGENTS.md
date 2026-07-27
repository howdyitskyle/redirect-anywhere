# AGENTS.md

## Project

Chrome extension (Manifest V3) that redirects configured domains to alternatives. Uses `chrome.declarativeNetRequest` + a fallback `webNavigation.onCommitted` listener. No build step, no bundler, no transpilation.

## Structure

- `manifest.json` — MV3 manifest; uses `webNavigation` (not `tabs`) for fallback listener
- `background.js` — service worker: rule CRUD, DNR sync, icon state, tab redirect fallback, messaging API
- `popup.html/js/css` — popup UI; communicates via `chrome.runtime.sendMessage`

## Key quirks

- **No toolchain**: plain JS loaded directly as unpacked extension. `package.json` exists only for `npm test` — zero runtime dependencies.
- **Dual redirect**: DNR rules (`requestDomains` + `redirect.transform.host`, preserves path) handle most redirects. `webNavigation.onCommitted` fallback uses exact + subdomain hostname match. Both stay in sync via `syncDnrRules()`.
- **Default rules**: on `chrome.runtime.onInstalled`, seeds `x.com` + `twitter.com` → `xcancel.com` if no rules exist.
- **Rule storage**: `{ enabled, rules: [{id, source, target, enabled}], nextRuleId }` in `chrome.storage.local`.
- **Import/export**: `{ version: 1, rules: [{id, source, target, enabled}] }`. IDs reassigned on import (never trusted). Domains normalized via `cleanDomain()`. Merge modal: Replace All (re-indexes from 1) or Skip Duplicates (by source domain).
- **Import flow**: popup validates + deduplicates within file (by source), shows merge modal if conflicts with existing rules, sends `importRules` action. Background mutates storage + syncs DNR atomically.
- **Icons**: `icon_enabled_*` / `icon_disabled_*` at 16/48/128px.
- **Popup**: 360px fixed width. Dark-only theme; light CSS vars are identical to dark.
- **Messaging**: background wraps handler in async IIFE + `return true` to keep port alive (required for service workers).

## Loading / testing

1. `chrome://extensions` → Developer Mode → Load unpacked → select this directory
2. `background.js` changes: click service worker's "Restart" link
3. Popup changes: next popup open (no restart needed)

## Unit tests

Node built-in runner (`node --test`), zero dependencies.

```bash
npm test                                         # all tests
node --test test/popup.test.mjs                  # single file
node --test --test-name-pattern="cleanDomain" test/*.test.mjs  # by name
```

- `test/extract.mjs` — vm-based helper that extracts pure functions from non-module source files
- `test/popup.test.mjs` — tests `cleanDomain`, `isValidDomain`, `validateImportedRules`
- `test/background.test.mjs` — tests `getRedirectTarget`, `makeDnrRule`, `importRules`

Only pure functions are unit-testable. Functions calling `chrome.storage` / `chrome.declarativeNetRequest` need integration tests against a real extension context.
