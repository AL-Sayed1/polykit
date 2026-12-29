# CLAUDE.md — PolyKit Engineering Rules for AI Coding Sessions

These rules are **permanent and binding** for every AI coding session in this repository. They exist so that PolyKit stays secure, private, offline-capable, campus-agnostic, and modular as new features land.

Companion document: `handover.md` — architecture reference, repository map, IPC/MCP inventories, playbooks.

---

## 0. Public PolyKit Core & Addon Architecture

- **AL-Sayed1/polykit** (public build, GPL-3.0-only): **LMS-, campus- and addon-agnostic**. Since 4.0 it has no Moodle, Canvas or other portal client; learning platforms and campus systems connect through `.pkaddon` packages (the official ones live in their own repositories). With no addon installed the app is complete and shows nothing that needs one: no coursework pages, keys, switches or Help pages, and zero institutional branding or scrapers.
- Every commit is a new commit on top of `main` (never amend, squash, or force-push `main`), authored by `AL-Sayed1` with no co-author or `"Generated with"` lines.

Rules:
- Learning-platform and campus integrations live in separate `.pkaddon` packages built against the public addon API (`src/main/addonHost.js`, `src/renderer/core/addons.js`, `src/renderer/core/addonSlots.js`). Never bake platform- or campus-specific state, expressions, CSS or copy into core.
- A stable addon API member is never removed or re-typed (`tests/node/m116`, `tests/shared/snapshots/addon_api.json`); add a new one and mark the old `deprecated`. Every screen, content entity and IPC namespace has a row in `docs/addon-coverage.json`.
- If an external integration needs a general capability the public API lacks, design a **general hook** in core following `handover.md` §10 Playbook 7, document it on the Help guide pages (`src/renderer/features/help/pages/addons.js`, `addonHooks.js`), add it to `scripts/addon-skill/apiCatalog.js` and `ai-skill/skills/polykit-addon/scripts/lib/harness.js`, run `npm run docs:sync`, and cover it in `tests/node/m90_addon_hooks.test.js`, `m92_addon_skill.test.js`, and `tests/e2e/tier3_addon_hooks.test.js`.
- Addon additions must behave like built-in ones: shortcuts in Settings and Help with conflict checks (a key that works on one page only uses a manifest shortcut with `when`), settings rows in standard sections, help pages in the rail and search, themes in the picker, and Today cards and addon hub tabs following the same layout rules.
- Addons work with each other through named capabilities: a manifest lists what it offers in `provides`, others link with `api.capabilities.when`. Core documents only the capabilities core itself calls (`coursework-hub`), and neither core nor the addon skill names a particular addon's.
- Updates: `src/main/updates.js` and `src/services/updates.js` read the newest published, non-pre-release `vX.Y.Z` release of `AL-Sayed1/polykit` (from `repository` in `package.json`).

---

## 1. Non-Negotiable Invariants

A change that weakens any invariant below is rejected regardless of test results.

| # | Invariant | What it means in practice |
| --- | --- | --- |
| **I-1** | **Core stays LMS-, campus- and addon-agnostic.** | Never hardcode LMS or campus domains, web-service calls, grading scales, scrapers, or addon-only UI states and wording inside `src/`. Core features take their data from the user or from the generic addon hooks (`api.coursework`, `api.fileSources`, shared data, named capabilities), never from a field only one platform or school fills (teachers and emails come from coursework data `teachers`). Moodle question-type names in `src/shared/questionTypes.js` are a file format core reads, not a connection. All third-party integrations use the documented public addon API (`api.*` / `opts.*`). |
| **I-2** | **Zero personal data in the repo or `dist/`.** | No real student IDs, names, passwords, LMS tokens, `.env` contents, `config.json`, `moodle_downloads/`, or screenshots of real portals. Fixtures are synthetic (`tests/e2e/fixtures/syntheticData.js`). `tests/e2e/helpers/privacyAudit.js` must stay green. Never commit `.env`. |
| **I-3** | **Electron security boundary.** | Every `BrowserWindow` keeps `contextIsolation: true`, `nodeIntegration: false`. The renderer reaches the OS only via `window.polykit.*` (`src/main/preload.js`) → explicit `ipcMain.handle()` channels. Never enable `webviewTag`, `nodeIntegrationInSubFrames`, `plugins`, or `sandbox: false` for new windows. Never `eval`, `new Function`, or inject `<script>` (the one exception is `features/notebook/editor/loader.js` loading bundled `./vendor/` files on first use, enforced by `m49`). |
| **I-3b** | **Path confinement.** | Any IPC/protocol that opens, reveals, reads or serves a local file resolves the target through `src/main/fileConfinement.js` and only accepts paths inside the allowed roots (`preview_cache`, `offline_vault` + custom vault dir, `read_cache`, `notes/assets`), and `addonHost.js` confines `api.data` to `api.dataDir` and resolves `polykit-addon://` paths via `realpathSync`. Never scan or open arbitrary user folders. |
| **I-4** | **100% offline bundled assets + CSP.** | No CDN `<script>`, `<link>`, `@import url(http…)`, web fonts, or remote images in app chrome. Fonts live in `assets/fonts/*.woff2`. Third-party browser libraries are **vendored** under `src/renderer/vendor/<lib>/`. The CSP `<meta>` in `src/renderer/index.html` (`script-src 'self'`, no inline scripts, `object-src 'none'`, `base-uri 'none'`) may only be tightened unless an explicit stage documents why. |
| **I-5** | **Polite portals / `DownloadManager` routing.** | Every course-file transfer from an addon's file source goes through `src/services/downloadManager.js` (`fetchToCache`, `downloadToPath`, `materializeToDest`, `startJob`; addons reach it as `api.downloads`). `client.downloadFile(` is only allowed inside `downloadManager.js` and the documented fallback in `offlineVault.js` (`m17`). Keep the concurrency limits (`maxConcurrent = 2`, down to 1 for 60 s after errors). Spacing a platform's API requests is its addon's job (the Moodle addon keeps 250 ms). |
| **I-6** | **Guarded submissions.** | Submitting or saving coursework on a platform is possible only in the desktop app: an addon's own renderer-to-main channel that requires an explicit `confirm: true` after the person confirms (Moodle: `moodle:submitAssignment` behind `#submit-confirm-sheet`; Canvas: `submitAssignment` behind `api.ui.confirm`). MCP is read-only on learning platforms and timetables: core has no tool that reaches a platform, the official addons' tools only read, and an addon tool that runs PolyKit's tools (`opts.polykit.call`) goes through the same checks. In PolyNotebooks and Study Hub decks, PolyKit's own MCP tools may create new notebooks, pages and decks, but read or edit existing ones only by explicit ID. An addon's MCP tools get the content API, which can list and change all notes, decks and tasks, limited by the tool's annotations (read-only reads; writing and removing need the write and destructive annotations). |
| **I-7** | **Test isolation.** | No test, probe or script touches the developer's real `%APPDATA%\PolyKit` / `~/Library/Application Support/PolyKit`. Always pass `dataDir: tmp` or set `POLYKIT_DATA_DIR` / `POLYKIT_CONFIG_PATH`. |
| **I-8** | **Untrusted content never runs with app privileges.** | MCP- or user-supplied markup is sanitized before `innerHTML`; always `esc()` interpolated text (`src/shared/escape.js`). AI widget code runs inside `<iframe sandbox="allow-scripts">` with frame CSP `connect-src 'none'`, data through the scoped read-only `postMessage` bridge after approval, and `pk.fetch` restricted to `https` GET on exact approved public hostnames. Core personal scopes (`grades`, `timetable`, `assignments`, `deadlines`, `tasks`) and addon scopes `<addonId>:<name>` (personal by default unless marked `personal: false`) require explicit `shareDataWithDomains` opt-in before combining with external domains. |
| **I-9** | **Windows and macOS parity.** | Features must work on both Windows and macOS cleanly, with OS-aware UI text via `src/shared/platform.js` (`Ctrl` on Windows/Linux, `⌘` on macOS). |

### No Stubs, No Dead Code & Visual/Addon Verification

1. **No silent stubs or swallowed breakages:** Never replace deleted or refactored code with no-op stubs (e.g. `function foo() {}`), silent `?.` fallbacks, or broad `.catch(() => null)` handlers just to keep `npm test` green. If a core feature still references a removed module, CSS selector, or IPC channel, restore/migrate the real implementation or fail loudly.
2. **No orphaned files:** Do not copy files into a repo/addon unless they are actually wired up and loaded. Either integrate them or delete them.
3. **Baseline regression check on refactors:** Before reporting completion on any refactor or extraction, check `git diff --stat` against the previous release tag and list every deleted shared CSS selector, JS helper, or IPC channel still referenced by core.
4. **Live Electron verification for UI & addon changes:** Unit tests passing is not enough to declare UI or multi-addon work done. Boot Electron cleanly with the relevant addons loaded together (e.g., both `moodle` and `canvas`), check for console/init errors, and visually confirm affected views and Spotlight have no CSS leaks or layout regressions.

---

## 2. Architecture Boundaries — Where New Code Lives

**Entry points are fixed:** `package.json` `main` = `src/main/main.js`; `bin.polykit-mcp` = `src/mcp/mcpServer.js`; `asarUnpack` covers `package.json`, `src/mcp/**`, `src/services/**`, `src/shared/**`, `src/main/**`, `node_modules/**` (`m137`). Never move these files; add modules beside them.

| You are adding… | It goes in… | Rules |
| --- | --- | --- |
| **IPC handler** | `src/main/ipc/<namespace>.js`, registered from `src/main/ipc/index.js` | Validate every argument; add matching `ipcRenderer.invoke` in `src/main/preload.js`. Only `main.js` and `preload.js` may `require('electron')`. **Never add handlers to `main.js`.** |
| **Main-process helper** | `src/main/<name>.js` | Inject dependencies; no module-scope side effects. |
| **Backend service** | `src/services/<name>.js` (storage helpers in `src/services/storage/`) | Pure Node, no Electron imports; take `{ dataDir }`; unit-testable in `node --test`. |
| **MCP tool** | `src/mcp/tools/<domain>.js` (`register(server, ctx)` + `TOOL_NAMES`), `src/shared/mcpCatalog.js`, listed in `src/mcp/toolManifest.js` | Follow §4. Reuse `ctx.deps.*`. `tests/shared/contracts.js` derives `EXPECTED_MCP_TOOL_NAMES` from `src/shared/mcpCatalog.js`. |
| **Renderer view** | Feature factory `src/renderer/features/<view>.js` + `src/shared/views.js` + `src/main/topbar.js` + `index.html` | Register via `appCtx.views.registerView({ id, onShow, onHide, lazyLoad })`. Wire script between `<!-- features:begin -->` / `<!-- features:end -->`. |
| **Today widget** | `src/renderer/features/today/widgets/<id>.js` | Register with `TODAY_WIDGETS.registerWidget` + `mount`. Use `w.timers` and `{ signal: w.signal }`. |
| **Addon store** | `src/main/addonStore.js`, `src/services/addonSources.js`, `src/renderer/features/store/`, `site/addons.mjs` | Keep the website's filter the app's own (`filter.js`). Categories stay the short list in `src/shared/addonCategories.js`; anything more exact is a tag. Everything an addon's maker wrote goes through `esc()`. |
| **Addon hook** | `src/renderer/core/{addonSlots.js, addons.js}`, `src/main/addonHost.js`, `src/mcp/createServer.js` | Follow `handover.md` §10 Playbook 7; run `npm run docs:sync -- --check --check-site`. |
| **CSS** | `src/renderer/styles/NN-<feature>.css` | Use `--*` tokens and `--z-*` scale only; no raw hex in Today/Study partials; **no `@layer`**; no new inline `style=` in `index.html` (`m19` enforces). |

### File-size rules (monoliths must not grow back)
- New `src/main/ipc/**`: hard cap 400 lines. `src/main/main.js`: hard cap 1,100 lines.
- New `src/mcp/tools/**`: hard cap 700 lines. `src/renderer/app.js`: hard cap 1,500 lines (`m18`).
- Renderer feature/widget: hard cap 900 lines. New service: hard cap 1,000 lines. New CSS partial: hard cap 900 lines.

---

## 3. Storage Guidelines

All persistent state lives under `getUserDataDir()` (`src/services/configStore.js`):
- Use `src/services/storage/atomicJson.js` (`writeJsonAtomic`, `readJsonStrict`, `renameWithRetry`, `atomicCopyFile`) — never raw `fs.writeFileSync`/`fs.renameSync` on state files.
- Never recover corrupt user stores silently to empty (`StoreReadError` + quarantine `.corrupt-<ts>.json`).
- Lock concurrent desktop + stdio MCP writers with `storage/revisionedFile.withLock`.
- Never write secrets into caches, exports, logs or backups (`safeStorage` `enc:` in `configStore.js`, log redaction in `src/main/log.js`).
- Addons never write `config.json` or any other core state file. Settings an older build left in `config.json` are read with `api.store.legacyConfig(key)` and removed with `api.store.clearLegacyConfig(keys)`, which removes only the named keys through the config store (locked, atomic, `0o600`). A renamed Today card moves with `api.widgets.register(spec, { formerIds })`, never by editing `dashboard/layout.json`. Addon data in the renderer goes in `api.storage` (removed with the addon), not a bare `localStorage` key.

---

## 4. MCP Tool Contracts

1. Self-contained `description` naming every input parameter, action, and return shape.
2. Complete `.strict()` `inputSchema` with `.describe()` on every field, enums for closed sets, `snake_case` inputs.
3. Actionable validation errors showing the offending path and expected keys.
4. Explicit annotations (`READ_ONLY_ANNOTATIONS`, `downloadAnnotations`, `DESTRUCTIVE_WRITE_ANNOTATIONS`).
5. Reuse injected `ctx.deps.*` stores; update `src/shared/mcpCatalog.js` + `tests/shared/snapshots/mcp_tools.json` when changed.

---

## 5. Security Checklist

- [ ] No new `require('electron')` outside `main.js` / `preload.js`.
- [ ] File paths validated through `fileConfinement.js` (or `confinedDataPath` in `addonHost.js`).
- [ ] Media/deck ingestion validates magic bytes and rejects renderer-supplied local `filePath`.
- [ ] Live LMS tokens are sent only to their own site (`fileSources.js` drops `Authorization` on a cross-origin redirect; an addon's client does the same).
- [ ] External links go through `window:openExternal` (`http:`, `https:`, safe `mailto:`).
- [ ] `innerHTML` uses `esc()` or allowlist sanitizer; CSP not widened unexpectedly.
- [ ] Course-file downloads are routed through `DownloadManager`.
- [ ] No secrets in logs, caches, exports, fixtures, or commit messages.
- [ ] No MCP tool runs a person's code or a command from a card.

---

## 6. Verification Commands (Windows PowerShell 5.1)

```powershell
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm run docs:sync -- --check --check-site
npm test
node tests/e2e/run.js --tier=all
```
Never use `&&` or `||` in PowerShell 5.1 (chain with `;` and check `$LASTEXITCODE`). Never redirect native command stderr with `2>&1` as an error source. Never use `window.confirm()`; use `PolyKitSheet.confirm({ danger: true })`.
