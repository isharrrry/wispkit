---
type: Guide
title: Build and verify
description: Environment, the npm commands, test layout, the 3D bundle, the standalone Web/CLI and DSH plugin verification, real-machine probes, packaging and installation
tags: [build, test, verification, packaging]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# Build and verify

**English** | [中文](build-and-verify.zh-CN.md) | [Español](build-and-verify.es.md)

## Environment

| Item | Requirement |
|---|---|
| Node.js / npm | **^22.22.2 / ^24.15.0 / >=26** (the range accepted by `jsdom@30`); used by tsc, esbuild, vitest and vsce. This pass was measured on Node **v24.24.0** / npm **11.21.3** |
| TypeScript | 5.7 (pinned in `devDependencies`) |
| VS Code | `engines.vscode: ^1.71.0`; fourth-round real GUI acceptance installed the VSIX in **1.151.1, 1.137.0 and 1.71.2** (Windows) and opened 9 custom editors / 2 views (21/21 steps each — see "Real-host acceptance" below) |
| .NET | needed by the XAML view only: the **.NET 10 Windows Desktop runtime** (the renderer is framework-dependent) |
| Browser for E2E | system Microsoft Edge at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, driven by `playwright-core` (devDependency, headless) |
| Platform | the extension itself is cross-platform; the XAML renderer and the real-machine probes were verified on Windows |

## Commands

```bash
npm install
npm run compile          # deletes out/ first, then tsc (ESM to out/node/) + esbuild (out/web browser assets, out/extension.cjs, out/wispkit.cjs) + staging out/dsh-plugin/
npm run typecheck        # tsc --noEmit (src) && tsc -p tsconfig.tests.json (tests) — 0 errors each
npm run lint             # eslint . — 0 errors, 6 curly warnings in tests (measured this pass)
npm run check:arch       # depcruise src — 0 violations (227 modules, 686 dependencies)
npm test                 # compile first, then vitest run
npm run test:e2e         # esbuild, then tests/e2e/standalone.e2e.mjs (standalone local Web + Edge)
npm run package          # vsce package → dist\wispkit-0.2.20.vsix
node tools/docs-check.mjs  # trilingual docs / links / anchors / frontmatter
```

| Command | What it actually does |
|---|---|
| `compile` | first removes the previous `out/` directory (`node -e "require('node:fs').rmSync('out',{recursive:true,force:true})"`), so stale tsc shards from older trees cannot survive. Then three stages: `tsc -p ./` compiles `src` as **ESM** into `out/node` (for tests / Node hosts and DSH build inputs); `node esbuild.mjs` emits 12 webview bundles and static assets under `out/web` plus `out/extension.cjs` and `out/wispkit.cjs`; `node packages/wispkit-dsh/scripts/build.mjs` stages `out/dsh-plugin`. **12 webview bundles** (`markdown` / `mermaid` / `html` / `image` / `video` / `xaml` / `readonly` / `binary` / `graph3d` / `compare` / `subtree` / `standalone`): format `iife`, `platform: browser`, `target: es2020`, no sourcemap; only `graph3d` enables `minify`. **`out/extension.cjs`**: CJS, `platform: node`, `target: node18`, bundle, `external: ['vscode']`, entry `src/adapters/inbound/vscode/entry.ts`; `package.json#main` points at it. **`out/wispkit.cjs`**: CJS, `platform: node`, `target: node18`, bundle, entry `src/main.ts`, with a `#!/usr/bin/env node` banner; `markdown-it`, `diff` and `mermaid` are inlined, so the file is self-contained and `package.json#bin.wispkit` points at it. Finally `node_modules/mermaid/dist/mermaid.min.js` is copied to `out/web/mermaid-lib.js` for the standalone `.mmd` page |
| `typecheck` | `tsc --noEmit && tsc -p tsconfig.tests.json`. The first pass checks `src/**` against the root `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, NodeNext); the second checks `tests/**/*.ts` with `tsconfig.tests.json` (`extends` the root config, `noEmit`). **Both measured exit 0**; test type errors now fail the main gate and CI |
| `typecheck:tests` | standalone alias for the second half, `tsc -p tsconfig.tests.json`; measured exit 0. The historical strict-type errors in test fixtures (fake `vscode` objects etc., 363 at the Phase B snapshot) have been repaired to 0; this check is now also included in `npm run typecheck` |
| `lint` | `eslint .`, configured in `eslint.config.mjs` (typescript-eslint 9; `src/application/**` and `src/ui/**` keep the strictTypeChecked core rules). Measured exit 0: **0 errors, 6 warnings** (`curly`, in tests) |
| `check:arch` | `depcruise src --config .dependency-cruiser.cjs`; fails on any forbidden dependency direction or circular dependency. Measured: `✔ no dependency violations found (227 modules, 686 dependencies cruised)` |
| `test` | runs `compile` first, then `vitest run`. vitest 3.2.4 runs the TypeScript test sources directly (`tests/**/*.test.ts`), config `vitest.config.ts`: node environment, `pool: 'forks'`, `globals: true`, `setupFiles: ['./tests/setup.ts']`, baseline locale Simplified Chinese. **Plain Node, no VS Code instance** |
| `test:unit`, `test:contract` | subsets: `vitest run tests/unit`, `vitest run tests/contract` |
| `test:e2e` | `node esbuild.mjs && node tests/e2e/standalone.e2e.mjs`: starts `out/wispkit.cjs web` on a random loopback port over a temporary fixture directory and drives the system Edge (headless) through `playwright-core`. Writes 6 screenshots to `tests/e2e/artifacts/` |
| `package` | `vsce package --baseContentUrl … --baseImagesUrl …`, producing `wispkit-<version>.vsix` |

**An easy pitfall**: every front-end entry — including `media/subtree.js` and `media/standalone.js` — is bundled by esbuild into `out/web/*.js` during `npm run compile` (which clears `out/` first) and pages reference only `out/web/*.js`; do not point pages back at `media/` sources. After editing any front-end entry, re-run `npm run compile` (or `npm run test:e2e`, which runs esbuild first) or the old copy stays in `out/web/`.

## CI

`.github/workflows/ci.yml` (GitHub Actions) runs for every push and pull request on `windows-latest`, with the steps in this fixed order:

| Step | Command |
|---|---|
| 1 | `npm ci` |
| 2 | `npm run lint` |
| 3 | `npm run typecheck` |
| 4 | `npm run check:arch` |
| 5 | `npm run compile` |
| 6 | `npm test` |
| 7 | `npm run docs:check` |
| 8 | `npm run check:layout` |
| 9 | `npm run package:all` |
| 10 | `node tools/acceptance/check-package.mjs` |
| 11 | `node tools/acceptance/check-cli-install.mjs` |

On tag pushes `.github/workflows/release.yml` re-runs the same gates on `windows-latest`, uploads the three `dist/` artifacts as a workflow artifact and attaches them to the GitHub Release.

`lint`, `typecheck` and `check:arch` must stay before `test`: `npm test` runs `compile` again and then `vitest run` directly over the TypeScript test sources, so a lint, type or dependency-boundary error discovered after the test step would look like a test failure. `npm ci` is used instead of `npm install` so the committed lockfile is enforced. `test:e2e` is not a CI step; the test typings are already checked inside step 3 (`npm run typecheck`).

Node **22.22.2** is the lowest supported version, and the CI pins exactly that. ESLint 9 declares `^20.9.0` and `@vscode/vsce` declares `>=20`, but `jsdom@30` (and its `undici`) accepts only `^22.22.2 || ^24.15.0 || >=26`; on Node 20 the test run dies while loading jsdom (`Cannot read properties of undefined (reading 'bind')`).

The runner is Windows on purpose: several test contracts assert Windows path semantics (drive letters, UNC paths, `\` separators). A POSIX runner currently fails them even though the extension itself is cross-platform.

To check the gate's negative path locally: add an unused local variable under `src/` and run `npm run lint` — it must exit non-zero before `compile` / `test` run.

## Test layout

- Framework: **vitest 3.2.4** + **jsdom** (both in devDependencies; `mocha`, `@types/mocha` and `.mocharc.json` have been removed). One runner for all tests; no `node:test` or dual-runner mode.
- Location and coverage: **only `tests/**/*.test.ts`** is listed in `vitest.config.ts`. `tests/unit/application/**`, `tests/unit/adapters/**`, `tests/unit/ui/**`, `tests/unit/composition/**` are the per-layer tests of the new tree; `tests/unit/regression/**` holds the 72 regression files migrated from the old suite and reorganised by domain; `tests/contract/**` holds the shared contracts (HTTP router + three storage-probe contracts); `tests/helpers/**` and `tests/setup.ts` support them. `src/test/**` no longer exists and `out/` test output is no longer executed.
- Character: **pure logic tests and in-process servers, no VS Code instance started**. Anything touching the `vscode` API sits in inbound/outbound adapters behind ports; application models and use cases do not import `vscode`, so they run directly under vitest. `tests/helpers` provides fake `vscode` objects and `tests/setup.ts` fixes the baseline locale to Simplified Chinese.
- Current (measured this pass with `npx vitest run --reporter=json --outputFile=…`): **144 test files / 1,647 cases, 144 files passed, 1,647 passed, 0 failed, exit 0**.

| Area | Files | Cases |
|---|---:|---:|
| `tests/unit/application` (compare, executable, graph3d, markdown, readonly, resource-tree, shared, shell-link, standalone, storage, subtree, xaml) | 30 | 192 |
| `tests/unit/adapters` (inbound cli/http/vscode, outbound storage/system/vscode/xaml/fs) | 28 | 168 |
| `tests/unit/ui` | 7 | 32 |
| `tests/unit/composition` | 2 | 10 |
| `tests/unit/regression` (migrated legacy suite, reorganised by domain) | 72 | 1,201 |
| `tests/contract` (`http/router.test.ts` 16 + `http/security.test.ts` **19** + three storage-probe contracts 3 each) | 5 | 44 |
| **Total** | **144** | **1,647** |

Migration note: the old mocha suite was 75 files / 1,225 cases. 72 files were migrated to `tests/unit/regression/**` (1,201 cases after the cleanup recorded below); 3 duplicate files (`render`, `shellLinkPolicy`, `shellLinkRewrite`) were retired because the new-tree tests cover the same behaviour (`tests/unit/application/markdown` / `tests/unit/application/shell-link` etc.). One old Buffer contract for the deleted shim was dropped. Nothing is skipped.

The five cases in `tests/unit/adapters/inbound/http/binary-save.test.ts` cover the standalone `wispkit.binary.save`: a clear non-Windows error, outside-root rejection, malformed shortcut bytes, Windows success (the `ShortcutWriter` receives the target-path edit) and the no-change `info` result without calling the writer. A Windows real-machine smoke additionally changed a temporary `.lnk` target from `notepad` to `calc` and read it back successfully; the browser E2E itself does not exercise the shortcut form.

The 19 security contract cases in `tests/contract/http/security.test.ts` cover: `delete` absolute-path outside the root and `../` escape rejected with the file intact; `rename` names containing `../` or absolute paths rejected; `moveTo` / `drop` / `cut` / `copy` outside-root sources rejected; system open outside root rejected; a `tools.json` written under the root plus a `label`/`command` tool request is still refused and nothing executes; `saveText` through a root-internal file symlink pointing outside is refused; `newFile` with a symlink target is refused; `saveText` / `newFile` into the reserved `.wispkit` directory are refused; `newFile` / `newFolder` create `root/dir1` and `root/dir1/child` inside the root; an outside-root directory is rejected; `/view` on an outside-root file is rejected; an in-root image loads while an outside-root image is rejected; and `</script>` / `<img>` are escaped on the Mermaid page. Writes also refuse symbolic-link targets, `newFile` / `newFolder` refuse existing targets, and the 2 MiB JSON body cap → HTTP 413 is implemented in `router.ts` / `handlers/message.ts`. Browser E2E logs the list of any 404 response URLs (none in this run) and asserts every non-favicon console / page error is 0.

### Cases per file

The per-file split is not duplicated here. It used to be a hand-maintained table and had drifted to 39 of 62 files with several stale counts — exactly the failure that the recording rules in [Test and quality](test-and-quality.md) exist to prevent. Regenerate it when you need it:

```bash
npm test && npx vitest run --reporter=json --outputFile="$env:TEMP\wispkit-vitest.json"
```

The totals in [Test and quality](test-and-quality.md) are the contract; the per-file split is a diagnostic.

## 3D bundle and end-to-end probes

| Item | Value |
|---|---|
| Output | `out/web/graph3d.js` |
| Source entry | `media/graph3d.js` (`import * as THREE`, `OrbitControls` and the shared graph3d sources in `src/application/graph3d/**`) |
| Minification | esbuild `minify: true`; the only minified webview bundle |
| Current size | **856,982 bytes (about 837 KB)**; three.js dominates and the size changes with the code. Historical docs saying about 835 KB were measured before the refactor |
| Standalone Mermaid library | `out/web/mermaid-lib.js`, copied from `node_modules/mermaid/dist/mermaid.min.js`, **2,661,855 bytes**; used only by the standalone `.mmd` page |
| Packaging check | the VSIX should contain `extension/out/web/graph3d.js`, `extension/out/web/mermaid-lib.js`, `extension/out/web/graph3d.css`, `extension/out/extension.cjs` and `extension/out/wispkit.cjs`; there are no per-module `out/graph3dProvider.js` or `out/graph3d/*.js` shards in the package. Verify with `npx vsce ls \| Select-String 'extension.cjs\|wispkit.cjs\|graph3d'` |

The **3D real-machine end-to-end probes** live in `tests/artifacts/e2e-graph3d/` (ignored by `.gitignore`, not shipped in the VSIX or the npm package). They start VS Code 1.137.0 with isolated `--user-data-dir` / `--extensions-dir` and drive real right-clicks, clicks and drags over CDP. They are **historical evidence produced before the refactor** and were not re-run against the refactored CJS bundle in this pass:

- Probes: `probe-entry.mjs`, `probe-layout.mjs`, `probe-toolbar.mjs`, `probe-camera.mjs`, `probe-packaged.mjs`, `probe-packaged-palette.mjs`, `probe-console.mjs`, and others;
- Results: `probe-*.result.json`, `console-errors.json`; screenshots `03`–`42`; the item-by-item write-up is `detail.md` in the same directory;
- Coverage: context-menu / command-palette entry, re-opening the same file only reveals, title count, left/right selects, 15%–85% split panes, merge / `Esc`, spacing slider, refresh, reset view, left-drag rotate / right-drag pan / wheel zoom, window resizing, and an isolated install of the packaged VSIX (of the pre-refactor package).

### Standalone local Web / CLI end-to-end suite

`npm run test:e2e` rebuilds with esbuild and then runs `tests/e2e/standalone.e2e.mjs`. The script creates a temporary demo directory (`hello.md` with a mermaid fence, `pic.png`, `note.txt`, `graph.mmd`), launches `node out/wispkit.cjs web --root <demo> --port 0 --token e2e-token`, waits for the printed loopback URL, and drives system Edge (headless, 1280×800) through `playwright-core`. Measured in this rerun against the final source: **exit 0, `E2E 全部通过 ✓`**, server listening on a random loopback port (this rerun: `http://127.0.0.1:<port>/?token=e2e-token`), **6 screenshots refreshed** under `tests/e2e/artifacts/` (`1-shell.png`, `2-markdown.png`, `3-image.png`, `4-graph3d.png`, `5-subtree.png`, `6-storage.png`). Output also contained `404 URL 列表: (无)` and `控制台非 favicon 错误数: 0`: `/favicon.ico` is fulfilled with HTTP 204 by `page.route` to avoid browser favicon noise, the script collects every 404 response URL in `notFoundUrls` and prints it (none this run), collects `console.error` / `pageerror`, filters out messages whose text contains `favicon`, and asserts that the remaining count is zero.

| Stage | What the script actually asserts |
|---:|---|
| 1 | shell loads, `.sidebar` appears, title contains `Wispkit` |
| 2 | file tree loads and contains `hello.md` and `pic.png` |
| 3 | Markdown view renders the heading `验收标题` and body `正文`, toolbar exists |
| 4 | `POST /api/message` with `wispkit.save` returns `ok: true` and the file on disk really contains `已保存的正文` (API-level save, not a click in the editor) |
| 5 | image view: `#wispkit-image` exists and `naturalWidth > 0` |
| 6 | read-only view shows `hello e2e` inside `.wispkit-readonly-text` |
| 7 | 3D view: `.wispkit-3d-app` appears and at least one `<canvas>` exists after 2.5 s |
| 8 | Mermaid file view: `#stage` exists and `window.mermaid` is defined |
| 9 | subtree view: `.wispkit-subtree-shell` appears **and the rendered `.wispkit-subtree-rows` has real children (`rows > 0`)**; the refreshed `5-subtree.png` shows the rows |
| 10 | resource tree (on the storage page): `POST /api/resource-tree` `addGroup` `E2E组` → `GET` confirms it → `rename` to `E2E改名` → `GET` confirms → `export` text contains `E2E改名` → `import` with `mode: "replace"` `导入组` → `GET` confirms it → `remove` the imported node → `GET` confirms removal and a following `export` no longer contains `导入组`; the refreshed `6-storage.png` is taken afterwards |
| 11 | theme switch: reloads the shell, calls `page.emulateMedia({ colorScheme: 'dark' })`, waits 300 ms and asserts `document.documentElement.dataset.theme === 'dark'` (a real prefers-color-scheme response) |

What the E2E does **not** cover (evidence for these is limited to the listed level): video playback and Range UI (Range is covered by the HTTP contract tests), the HTML view happy path, XAML rendering or fallback (Windows .NET renderer measured separately — see architecture matrix), `.lnk` / `.exe` property pages and system open, the `.lnk` save form (covered by five unit cases plus a Windows real-machine smoke, not by the browser E2E), subtree file-operation clicks / system terminal (custom tool execution is disabled in the standalone host, not merely untested), storage device list, compare panes and diff UI (the `/api/diff` endpoint is covered by contract tests), auth/Host/Origin rejection paths, and the new security rejections (root escape, entry-name validation, `.wispkit` reserved-directory writes, symbolic-link write targets, existing-target refusal, 2 MiB body cap, Mermaid injection) — these are covered by unit / contract tests rather than by browser attacks. The full status is in the capability matrix in [Architecture](architecture.md#host-capability-matrix-implementation-and-verification-status). Note: this list is for the headless `npm run test:e2e`; the fourth-round visible Edge lane (`tools/acceptance/standalone-visible.mjs`, 22/22) additionally covers video playback/Range, HTML, rendered XAML PNG, the `.lnk` save form, `.exe` properties, subtree refresh, storage sub-rows, compare navigation and auth rejection (see "Real-host acceptance").

### DSH plugin (`packages/wispkit-dsh/`, `wispkit-dsh`)

The plugin is built and checked from the Wispkit repository root; it reuses the root `node_modules` esbuild and needs no separate `npm install`:

```powershell
node packages\wispkit-dsh\scripts\build.mjs        # host/pure.js + media/graph3d.{js,css} + client.js
node tests\dsh\selftest.mjs     # measured: 23 passed, 0 failed (exit 0)
```

The self-test covers graph parsing of `tests/dsh/fixtures/demo.mmd` and `demo.md` (fence branch), page rendering (payload meta, `/wispkit/asset/graph3d.js`, `/wispkit/asset/graph3d.css`, `acquireVsCodeApi` stub, theme class), the security boundary (default root is the staged `demo/` directory, path outside roots rejected, non-source extension rejected, **`/wispkit/api/list?root` rejects an outside root and skips symlink / junction escapes**) and the built `client.js` (module wrapper, tool id, `ideCode` injection, v2 `registerCommand` / `registerSidebarPanel` / `registerMenu` markers). Measured: **23 passed, 0 failed**.

Recorded real-DSH evidence lives in `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (and the older `tests/artifacts/acceptance/dsh/legacy-verify/`), produced against an **isolated DSH profile (`DSH_HOME` under `%TEMP%`) plus system Edge driven by Playwright**, never the user's live profile. Both directories are now listed in `.gitignore`, but they remain on disk as local evidence artefacts for this pass (not shipped in the VSIX):

| Artefact | Result |
|---|---|
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` | **16 steps, 16 ok, 0 failed, `consoleErrors: []`**: `apiVersion=2`; `capabilities` `{tool, sidebarPanel, command, menu, shortcuts, editableDocument}` all `true`; panel `wispkit.panel`, command `wispkit.openGraph3d`, menu `wispkit.openGraph3d.menu@explorerEntry` registered; IDE overlay appears; activity-bar Wispkit entry appears; opening the panel shows the file list `["demo.md","demo.mmd"]`; clicking `demo.md` in the panel opens the 3D tool tab; iframe contains a canvas; `__wispkitGraph3dSelftest` reports `available: true, totalNodes: 6, layouts: [{side:"left", nodes:6}]`; `executeCommand` opens the tool |
| `tests/artifacts/acceptance/dsh/legacy-verify/selftest.json` (the separate `__wispkitGraph3dSelftest` dump) | `webgl: true`; 3 canvases (one visible 692×592, two 0×0); one layout `{side:"left", strategy:"layered", algorithm:"auto", nodes: 5, edges: 5, danglingEdgeCount: 0}`; 5 label plans |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json` | **16 steps, 16 ok, 0 failed, `consoleErrors: []`** (updated): upstream `dsh-ide-code` `editableDocument` probe plugin: `listEditableDocuments` contains `v2editable.probe`, `capabilities.editableDocument === true`, editable tab appears, renders `probe v1` with `revision=r1`, then `markDirty` yields `probe v2` + `dirty=true`; two new checks wait 1200 ms and confirm no auto-save happened (`saveCalls` still 0) and `dirty` is still true; `saveDocument` receives revision `r1` then `r2` for `probe.wprobe`; the disk sentinel stays `"probe v1\n"` before and after; closing leaves no editable tab and calls `disposeDocument` |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/close-confirm.json` | closing the dirty editable probe shows the unsaved-changes dialog text `关闭probe.wprobe未保存取消不保存关闭保存并关闭` and leaves `docCount: 0` |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/*.png` | 8 screenshots of the run (IDE, panel, tool from panel, canvas, command palette attempt, editable probe, after save, close confirm); refreshed by the updated probes |

Boundaries that must not be read as verified:

- The editable-document result belongs to the **upstream `dsh-ide-code` API v2** and its probe plugin, not to `wispkit-dsh`; the Wispkit plugin registers only the read-only 3D tool, command, sidebar panel and menu.
- **Round-4 update**: `tools/acceptance/dsh-visible.mjs` used the real keyboard in the isolated `DSH_HOME` + visible Edge to type and execute the command palette entry (`Ctrl+Shift+P` → type `wispkit` → Enter) and clicked the real Explorer context menu, both opening the 3D tool (25/25); still not automated are Electron native shortcuts (no Electron host in the web form), installation outside the isolated profile and other DSH builds. The older `legacy-verify` v1 record (10 steps, 9 ok, 1 failed) is superseded by v2 and is not claimed as a clean run.
- The older `tests/artifacts/acceptance/dsh/legacy-verify/summary.json` recorded 10 steps with 9 ok and 1 failed (`再次 openTool 复用同标签`, detail `count=3`). It is superseded by `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` (16/16); the v1 artefact is kept as history and is not claimed as a clean run.
- No standalone DSH package installation outside this isolated profile was verified, and `packages/wispkit-dsh/` is not part of the VSIX.

### Resource-tree tests and packaging check

The nine resource-tree test files hold **94 cases** in total (already included in the 1,201 regression cases); they now live under `tests/unit/regression/resource-tree/` (plus layer tests under `tests/unit/application/resource-tree`, `tests/unit/ui/resource-tree`, `tests/unit/adapters/...`):

| Test file (`tests/unit/regression/resource-tree/…`) | Cases | Covers |
|---|---:|---|
| `resourceTreeStorage.test.ts` | 19 | storage location resolution, UTF-8 BOM, temporary paths, atomic-write success and three failure-protection paths |
| `resourceTreeModel.test.ts` | 16 | node model, parsing / sanitising, serialisation, id reassignment, over-limit / over-depth truncation |
| `resourceTreeSystemTerminal.test.ts` | 12 | the "open in system terminal" menu per platform and its launch plan (Windows elevation, macOS / Linux argv) |
| `resourceTreeExplorerSelection.test.ts` | 11 | command-argument normalisation for the Explorer context menu and the batch add plan for a multi-selection |
| `resourceTreeFolderStateCache.test.ts` | 9 | folder state cache: TTL, invalidation, LRU cap, concurrency limit and request de-duplication |
| `resourceTreePresentation.test.ts` | 9 | folder state, description / tooltip text, group and folder click commands |
| `resourceTreePaths.test.ts` | 8 | `${workspaceFolder}` / by name / by index, absolute paths outside the workspace, case handling |
| `resourceTreeProviderContract.test.ts` | 5 | the folder-state IO contract: cached `getTreeItem`, async prefetch, registered commands |
| `resourceTreeTransfer.test.ts` | 5 | import planning, invalid-file rejection, warning summary, export / import round-trip |
| **Total** | **94** | |

The real-machine end-to-end probes live in `tests/artifacts/e2e-resource-tree/` (ignored by `.gitignore`, not shipped in the VSIX): `probe-final.mjs` (60 checkpoints), `probe-focused.mjs` (internal drag / cycle detection / subtree) and `probe-persistence.mjs` (32 checkpoints). They cover the Activity Bar and empty-tree hints, the six title-bar entries, adding from the Explorer context menu, arbitrary-depth add/rename/move/delete, internal and external drag and drop, cycle rejection, opening the subtree panel, the virtual-group click message, the three warning states, refresh state preservation, external-deletion warnings, configuration switching, refresh after an external edit, invalid JSON not being overwritten, import / export / open JSON, and atomic-write failure protection, with 0 errors; screenshots 01–32. These probes are historical evidence from the pre-refactor build. Multi-root workspaces were verified on a real machine on 2026-10-26 (probes under `tests/artifacts/e2e-resource-tree-multiroot/`; see limitations item 12). Remaining known gap: under Session 0 the native file pickers were verified with extension-host API stubs (the command path and disk writes still use the real code).

**Packaging check**: the VSIX no longer contains `extension/out/resourceTreeProvider.js` or `extension/out/resourceTree/*.js`; the resource-tree code is inlined into `extension/out/extension.cjs`. Verify that `extension/out/` holds at top level only `extension.cjs`, `wispkit.cjs` and `web/` (25 browser/static files; neither `out/node` shards nor the staged DSH directory are present in the package), and that the unpacked `extension/package.json` still declares the `wispkit.resourceTree` view, the 13 `wispkit.resourceTree.*` commands and the `onView:wispkit.resourceTree` activation event:

```powershell
npx vsce ls | Select-String 'out/extension.cjs|out/wispkit.cjs'
```

`demo/**` is still excluded by `.vscodeignore`, so the `demo/R9-resource-tree` fixtures are not shipped with the extension.

## Real-machine self-test extension (`archive/selftest`)

`archive/selftest` is not a script directory but a **temporary self-test extension** (`wispkit-selftest`, `private: true`, **not shipped in the VSIX**):

- `activationEvents: ["*"]`; it runs its probes as soon as it activates.
- **Render checks**: calls `markdown.api.render` directly and asserts the return type, the length, and whether it contains `class="mermaid"` / `class="mxgraph"` / `command:` links.
- **Page probes**: for the `wispkit.markdown` / `wispkit.image` / `wispkit.html` views it injects a `<script>` with a nonce before `</head>` and reports results a while after `load` (layout and theme probes).
- **Configurable**: the environment variables `WISPKIT_SELFTEST_FIXTURE` / `WISPKIT_SELFTEST_IMAGE` / `WISPKIT_SELFTEST_HTML` choose the fixtures, and `WISPKIT_SELFTEST_PROBE_MS` controls the wait (default 10000 ms, leaving time for large mermaid/drawio diagrams).

It covers the blind spot of unit tests: **real rendering inside the webview, whether the CSP lets things through, and whether third-party scripts actually run**. The tool targets the pre-refactor CJS outputs and is archived under `archive/selftest/` and excluded from the VSIX; any old paths in it are historical and no longer apply to the current ESM outputs. **The current real-host entry point is `tools/acceptance/`** (next section).

## Real-host acceptance (`tools/acceptance/`, fourth round)

`tools/acceptance/` is the reusable acceptance entry point added by the fourth-round final layout pass; evidence stays under `tests/artifacts/acceptance/<stage>/` (gitignored): `before/` is the pre-move gate baseline, `after/` the post-move gates and `real-host/` the three-host real-machine evidence.

| Entry | Command | Measured this round |
|---|---|---|
| Automated gates | `npm run verify` (same as `node tools/acceptance/run-gates.mjs after`) | 14/14 green: compile, typecheck, lint (0 error / 6 existing warnings), check:arch (227 modules / 686 dependencies), vitest (**144 files / 1,647 cases**), test:e2e (11 stages), docs-check (**29 docs / 9 topics × 3 languages**), tests/dsh/selftest (23/23), check-layout, package (**77 files / 2.93 MB** VSIX), package:dsh (**11 files / 288 KB**), package:cli (**28 files / 1.5 MB** CLI tarball), package-check, cli-install (global install into a temp prefix + `wispkit web` shell/auth smoke); logs in `tests/artifacts/acceptance/after/` |
| Real VS Code GUI | `node tools/acceptance/vscode-gui.mjs --edition all` | **21/21 steps on each of 1.151.1 / 1.137.0 / 1.71.2**: isolated `--user-data-dir` / `--extensions-dir`, VSIX + driver extension; all 9 custom editors (markdown, mermaid, image, video, html, xaml, shellLink, executable, text) and both views (resource tree / storage) open and render; `wispkit.subtree.open` opens its panel; readonly toggle writes `workbench.editorAssociations` and after reload a native `vscode.open` is intercepted by `wispkit.text`. Evidence: 13 CDP screenshots per edition, `probe-result*.json`, `report.json`, `uia-views.json` / `uia-markdown.json` / `uia-readonly-intercept.json` (Windows UIA tree). 1.71.2 uses the raw CDP fallback because Playwright `connectOverCDP` does not support its Electron, so it has raw CDP screenshots + main-frame DOM only, UIA exposes window-level nodes only, and its Mermaid 2D degrades to source (with an in-page notice) because no built-in preview extension exists |
| Standalone visible Edge | `node tools/acceptance/standalone-visible.mjs` | **22/22**: visible system Edge (not headless): video metadata + Range 206 + muted playback, HTML inline script, XAML rendered PNG, real click on the `.lnk` form saves to disk, `.exe` readonly property page, subtree real rows + refresh, storage devices with mount/info sub-rows, resource-tree UI add/remove round-trip, compare dual panes + typed-path navigation, auth and cross-origin rejection, UIA sees the Edge window, 0 console errors / 0 404s. Evidence: 14 screenshots, `summary.json`, `uia-window.json`, `api-diff.json` under `tests/artifacts/acceptance/real-host/standalone-visible/` |
| DSH visible window + UIA | `node tools/acceptance/dsh-visible.mjs` | **25/25**: isolated `DSH_HOME` + temp `USERPROFILE`, real UI enters the IDE, activity-bar Wispkit panel click on `demo.md` opens the 3D tool (canvas + `__wispkitGraph3dSelftest` totalNodes=6), real `Ctrl+Shift+P` command palette typed and executed by keyboard, real Explorer context menu, reload then reopen, UIA reads the window plus panel/3D text. Evidence: 11 screenshots, `summary.json`, `uia-window.json` under `tests/artifacts/acceptance/real-host/dsh-visible/` |

Real-host acceptance found and fixed four standalone defects (see internal record §6.8): page bridge script after runtime scripts and overriding `msg.path` (`view.ts`), binary page CSP missing `connect-src 'self'`, storage child types not matching the storage model, and compare `navigate/up/refresh` missing with the right pane root outside the whitelist; code review then added fixes for `compare.read` on child directories not rewriting the pane root, the HTML-view bridge sitting before user head scripts / user CSP meta, the standalone readonly page no longer rendering a dead unlock button, and subtree rows using the parent directory for `parentPath`; regression tests were added in `tests/unit/adapters/inbound/http/view-shell.test.ts` (7 cases). Remaining boundaries: no real Linux / macOS host, deep VS Code interactions (edit-save, drawio, drag and drop) not exercised item by item, and the web DSH form has no Electron native shortcuts. These acceptance lanes do not replace the daily `tests/unit`, `tests/contract` and `tests/e2e` gates.

**Fourth-round visual review** (all 64 screenshots checked individually with the UIA/JSON evidence) confirms the core screens really render on all three hosts with no black/error pages or duplicated shots. Non-blocking observations recorded: 1.71.2 lacks a built-in Mermaid preview extension, so `.mmd` degrades to source with an in-app notice and Mermaid in Markdown shows as a code block, and its UIA exposes only window-level nodes (content evidence relies on raw CDP screenshots); the VS Code `.mmd` 2D view renders the sample `graph TD; A-->B; B-->C;` correctly while its badge says `Flowchart · 0 nodes` (the one-line semicolon sample is not parsed by Wispkit's own parser and does not affect the VS Code Mermaid rendering); on the standalone host, after `.lnk` save the status line and disk are updated while the header fields need a page refresh; standalone compare shows the same directory on both panes when the left root equals the allowed root; on DSH the upstream `open.ensure` occasionally returns 500 on the landing page (non-blocking), the 3D demo graph has overlapping node labels and low path-input contrast on the light theme; mixed Chinese/English labels appear across hosts.

## XAML renderer (`tools/xaml-render`)

A separate .NET project whose output ships in the VSIX:

```powershell
cd tools\xaml-render
dotnet build -c Release
```

- **framework-dependent** (a few hundred KB); needs the .NET 10 Windows Desktop runtime at run time.
- The extension and the renderer are separated by a **process boundary**; the contract is frozen as:
  ```text
  <renderer> render <in.xaml> <out.png> [--assembly <dll>]...
  ```
- The rendering strategy and coverage are documented in [xaml-render/README.md](../tools/xaml-render/README.md) and [results-real.md](../tools/xaml-render/results-real.md).
- After changing the renderer you must `dotnet build -c Release` again before packaging, otherwise the VSIX still carries the old binary. The standalone host looks for `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` relative to its working directory and renders through the same process contract.

## Packaging and installation

```bash
npm run package
```

> **The package script rewrites relative links to absolute GitHub URLs**: the trilingual READMEs contain **relative links** such as `README.zh-CN.md` and `docs/architecture.md`; `package.json` points `repository` at `https://github.com/isharrrry/wispkit.git` and the script passes `--baseContentUrl https://github.com/isharrrry/wispkit/blob/master --baseImagesUrl https://github.com/isharrrry/wispkit/raw/master`, so those links stay clickable on the extension details page. Change both together if the repository moves. Earlier revisions of this page mentioned Gitee flags; that is no longer what the script does.

`.vscodeignore` excludes the following (which directly determines the VSIX contents):

| Excluded | Reason |
|---|---|
| `src/**`, `tests/**`, `out/node/**`, `out/dsh-plugin/**`, `out/wispkit-cli/**`, `**/*.map` | sources, tests, tsc ESM shards and the staged DSH / CLI packages do not go into the VSIX; at runtime VS Code only needs the esbuild `out/extension.cjs` and the browser assets under `out/web/`, the CLI needs `out/wispkit.cjs` |
| `packages/**`, `media/**`, `dist/**`, `archive/**`, `tools/*.mjs`, `tools/acceptance/**` | the DSH release shell (`wispkit-dsh`) is not part of the VSIX; `media/` keeps hand-written source only; release artefacts, archive material and acceptance/gate scripts stay out of the package |
| `docs/nodejs-spec-refactor.zh-CN.md` | internal engineering record, Chinese only, not shipped |
| `.vscode/**`, `.github/**`, `.agent/**`, `archive/**`, `tests/artifacts/**`, `.WispkitView/**`, `ws/**` | development-time assets (including the archived pre-refactor selftest extension) |
| `eslint.config.mjs`, `esbuild.mjs`, `tsconfig.json`, `tsconfig.tests.json`, `vitest.config.ts`, `.dependency-cruiser.cjs`, `*.vsix`, `tools/*.mjs` | build and gate configuration (the test tsconfig is now excluded from the VSIX) |
| `tools/xaml-render/{obj,bin/Debug,publish,samples,out}/**`, `*.ps1`, `*.md`, `Program.cs`, `*.csproj` | only the Release output of the renderer is kept |
| `demo/**` | demo data (about 5 MB) does not go into the package |
| `panzoom.bak`, `contrib.bak` | historical backups |

Current output (measured with `npm run package`, which writes `dist/wispkit-0.2.20.vsix`; the tracked historical VSIX files under `archive/vsix/` are untouched): **77 archive files, 2.93 MB** (`DONE Packaged: … (77 files, 2.93 MB)`; vsce summary: `docs/` 33 files, `out/` 27 files, `resources/` 1 file, `tools/` 5 files). `docs/` holds 28 shipped Markdown files (9 topics × 3 languages + the Chinese-only development notes) plus 5 screenshots; the count grows as documentation is added. `out/` holds `extension.cjs`, `wispkit.cjs` and 25 browser/static files under `out/web/`; `packages/`, `out/node/`, `out/dsh-plugin/`, `media/`, `tests/`, `src/`, the internal refactor record and `tsconfig.tests.json` are absent. `npm run package:all` writes all three release artifacts into `dist/`: `wispkit-0.2.20.vsix` (77 files / 2.93 MB), `wispkit-cli-0.2.20.tgz` (28 files / about 1.5 MB: `wispkit.cjs` + 25 files under `web/` + manifest + README) and `wispkit-dsh-0.1.0.tgz` (11 files / about 288 KB); `CONTRIBUTING.md`, `SECURITY.md` and `CODE_OF_CONDUCT.md` at the repository root are excluded by `.vscodeignore` too.

Installing locally:

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
```

After installing you **must reload the window** (or restart VS Code) for it to take effect. To verify the installation really updated, do not trust timestamps alone — read the installed files and confirm the change is inside:

```powershell
$ext = "$env:USERPROFILE\.vscode\extensions\harrrry.wispkit-0.2.20"
Test-Path "$ext\out\extension.cjs"
Test-Path "$ext\out\wispkit.cjs"
```

In the fourth round (final layout pass), `tools/acceptance/vscode-gui.mjs` installed the refactored VSIX into isolated `--user-data-dir` / `--extensions-dir` profiles of real VS Code 1.151.1, 1.137.0 and 1.71.2 GUIs, opened all 9 custom editors and 2 views, and verified readonly mode plus native interception after reload; results and screenshots live in `tests/artifacts/acceptance/real-host/vscode-*`.

Using the standalone CLI from the repository checkout (after `npm run compile`):

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.md
node .\out\wispkit.cjs web --root .
```

The package declares `"bin": { "wispkit": "./out/wispkit.cjs" }`, so a global or `npm link` install exposes the same commands as `wispkit`.

## Verification discipline

1. **Run `lint` + `typecheck` + `check:arch` + `test` for any source change**; when only CSS class rules change, watch that the esbuild output stays in sync (`out/web/`).
2. **Assertions must bite the result, not "the rule exists"**. The repo has a real lesson here: an assertion that "a CSS rule was written into the file" passed while the actual rendering bug slipped through; later assertions were changed to "what happened in the scene after the click" (for example `clicking Save really sends the change`, `the slider's top and bottom margins must be equal`).
3. **Prefer the real-machine self-test** (`archive/selftest`) for webview-related changes instead of only running jsdom — jsdom neither executes CSP nor loads third-party scripts. For the standalone host, run `npm run test:e2e`; for the DSH plugin, run its `selftest.mjs` and, when the host integration changes, the isolated real-DSH probe.
4. **After installing, read the files to verify**, do not rely on `vsce package` succeeding.
5. **Watch both the bundle and the probes for 3D changes**: after editing `media/graph3d.js` or `src/application/graph3d/**`, re-run `npm run compile`, confirm `out/web/graph3d.js` was updated (and run `npm run build:dsh` to re-stage `out/dsh-plugin/` so it copies the new bundle), then re-run the `tests/artifacts/e2e-graph3d/` probes for entry, split panes, merge and camera.
6. **Do not copy numbers from this page into code or gates**; all counts here were measured on 2026-12-26 in this working tree with `npx vitest run --reporter=json`, `npm run typecheck`, `npm run lint`, `npm run check:arch`, `npm run test:e2e`, `node tests/dsh/selftest.mjs`, `node tools/docs-check.mjs` and `npx vsce package --out <TEMP>`.
