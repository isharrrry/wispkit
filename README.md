# Wispkit

[![CI](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/isharrrry/wispkit)](https://github.com/isharrrry/wispkit/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-install-007ACC)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.71-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![Node](https://img.shields.io/badge/Node-%5E22.22.2%20%7C%20%5E24.15%20%7C%20%3E%3D26-339933?logo=nodedotjs&logoColor=white)](docs/installation.md#requirements)
[![Tests](https://img.shields.io/badge/tests-1%2C672%20passing-brightgreen)](docs/test-and-quality.md)
[![Docs](https://img.shields.io/badge/docs-EN%20%7C%20ZH--CN%20%7C%20ES-blue)](docs/index.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

**English** | [中文](README.zh-CN.md) | [Español](README.es.md)

> Browsing enhancements for VS Code. It **never patches VS Code or modifies a single file of it** — twelve custom editors carry TreeMD / Drawcode / FlowScope / Markdown / Mermaid / images / videos / HTML / XAML / read-only text / Windows shortcuts / executables, plus a custom resource management view in the Activity Bar, an Explorer subtree panel and a 3D graph browser for Markdown and Mermaid.

The extension host is plain TypeScript (`engines.vscode: ^1.71.0`), developed and verified on Windows. The XAML view ships a framework-dependent .NET renderer and needs the .NET 10 Windows Desktop runtime.

The same repository also builds a **standalone local Web/CLI tool**: `out/wispkit.cjs` (bin `wispkit`) serves a loopback-only local Web UI with a multi-tab workbench and Wispkit Explorer (custom resource tree + storage, aligned with the VS Code views and shared with the Android WebView shell) via `wispkit open <file>`, `wispkit web [--root …]` or `wispkit serve <file|dir>`, and can be run with `node out/wispkit.cjs --help` after `npm run compile`. It reuses the shared front end but is not the VS Code extension: VS Code-ecosystem integrations are not available there. `npm run package:cli` also packages it as an installable tarball (`dist/wispkit-cli-0.2.20.tgz`, `npm install -g …`). A separate package under [`packages/wispkit-dsh/`](packages/wispkit-dsh/README.md) (package name `wispkit-dsh`, Chinese README) brings Wispkit into DSH through the `dsh-ide-code` API v2: its Host mounts the shared standalone Web routes under `/wispkit`, and its Client opens TreeMD / Drawcode / FlowScope / Markdown / Mermaid/image/video/HTML/XAML/`.lnk`/`.exe` with Wispkit by default (read-only text stays explicit-only), provides the conversion / 3D / subtree / compare tools, a `Wispkit 资源管理` panel (custom resource management + storage) and aligned context menus/commands. It requires our `dsh-ide-code` fork (`feat/extension-api`; `auto`, `openDocument`, `openTextDocument`) and reuses the shared `.WispkitView/resource-tree.json`. See [Architecture → Multi-host architecture](docs/architecture.md#multi-host-architecture), [Views and interaction → DSH plugin interaction](docs/views-and-interaction.md#dsh-plugin-interaction-wispkit-dsh) and the [host capability matrix](docs/architecture.md#host-capability-matrix-implementation-and-verification-status).

## What problem it solves

| Problem | What Wispkit does |
|---|---|
| The Markdown preview is a read-only dead page | Tree navigation + multi-step toolbar zoom (50%–300%, Ctrl+wheel) + **Ctrl+F find with highlighting and jump-to-match** + media context menu + in-place drawio editing + **in-place paragraph editing** (edit the paragraph under the cursor — no split pane, no second editor); large (400 KB) documents full of diagrams and tables are virtualized so TOC jumps stay responsive |
| Mermaid / ASCII tree diagrams in docs are flat and static | **One-click 3D graph browsing for Markdown**: right-click `.md` → "3D visualization browsing", pick one graph per side, rotate / pan / zoom, and merge graphs through same-name nodes; the mutex layouts then push each graph's core node to opposite ends with fusion nodes in between; toggle edge names, and hover a node bubble to read its comment; a Mermaid node labelled exactly `void` (the "other side not created" placeholder) draws no bubble and its flows become dangling arrows placed around uncrowded positions; when a node name is `[text](image path)` and the image is valid, the bubble shows the image itself (corners on the bubble sphere) |
| A `.mmd` file is just source with no graphical preview | **Mermaid file browsing**: double-click `.mmd` / `.mermaid` to render the diagram; right-click the same file to browse its topology in 3D |
| Zooming an image needs Ctrl+wheel, and you cannot drag it | Image browsing covers PNG / JPG / GIF / BMP / ICO / WebP / AVIF / APNG / SVG and more; plain wheel zoom anchored at the cursor + hold-right-button pan + double-click fit/100%, with SVG re-rendered at the new layout size so it stays crisp. HEIF / TIFF / JXL have no decoder in the runtime, so they show the reason and offer one-click hand-off to the system default app |
| A video file is just binary inside VS Code | Double-click common videos (MP4 / WebM / MOV / MKV / AVI / WMV / FLV / RMVB…) to play them in a native `<video>`; unsupported containers or codecs get the same “open in system player” fallback |
| Relative links and `vscode://file/<path>:<line>` links from docs do not open (or get thrown at the system browser) | Both Markdown and HTML views route links: relative paths resolve against the document, while `vscode://file` and `#L<line>` open **in the current window** at that line |
| You want to see what a WPF view actually looks like | XAML source and render **side by side**; the render pans and zooms; edits save back to the file |
| You only want to read, without loading the whole document | Global read-only mode: reads the first N bytes, **creates no `TextDocument`** |
| The Explorer shows you one column of names | Subtree panel: configurable columns (size/time/type/owner…), an action area, custom tools |
| Frequently used folders are scattered and need a click path every time | **Custom resource management**: organise them with virtual groups + folders (arbitrary depth) in the Activity Bar, with drag and drop, import/export and direct JSON editing |
| The command palette is translated but every page the extension draws is not | **Three interface languages** — English, Simplified Chinese and Spanish — covering the pages as well as the manifest: toolbars, column headers, prompts and confirmations all follow the host's display language, and a missing translation falls back to readable text instead of showing a key |

## Open files and generate documents

Open the file directly in Wispkit; the embedded workbench receives the selected path.

On the standalone Web desktop, click the workspace name → **Open Folder as Workspace…**, browse to a folder and choose **Set as Current Workspace**, or right-click a folder. Reloading retains the selection, and returning restores its tabs and location. Switching does not expand `--root` or `WISPKIT_EXTRA_ROOTS` permissions or change other windows.

| File or folder | Action |
|---|---|
| `.tree.md` | **TreeMD** — Edit the selected tree, validate and save; external changes trigger conflict checks. |
| `.dll` `.so` `.out` `.a` `.o` | **Drawcode** — Inspect metadata and module links. Export Drawio, Mermaid, Markdown or JSON. |
| `.csv` `.tsv` `.parquet` `.mat` `.mf4` | **FlowScope** — Plot fields, filter rows, inspect statistics and export a selection. Charts and tables follow the host’s light or dark theme without reopening the dataset. |
| `.md` `.markdown` `.docx` `.doc` | **Convert or generate…** → mdbook: Markdown → Word or HTML; Word → Markdown. Extract a style profile from DOCX. |
| Folder / `book.yaml` / `book.yml` | **Convert or generate…** → mdbook: Batch-convert a folder, or use a book manifest for one HTML book or combined DOCX. |
| `.c` `.h` `.cpp` `.hpp` `.cc` `.hh` `.cs` | **Convert or generate…** → Drawcode: Generate a `.drawio` diagram from C, C++ or C# files or a folder. |

Right-click one file or folder. In VS Code select **Convert Documents or Generate Diagram…**. Conversion uses the saved version on disk; save edits first. Relative outputs start at the workspace root.

PE/CLI inspection needs the packaged metadata tool and .NET 10 or later. Full FlowScope requires DuckDB binaries for the host OS and CPU. MAT v5 also needs Python, NumPy and SciPy. The portable fallback reads only UTF-8 CSV/TSV (4 MiB, 50,000 rows, 200 columns, 250,000 cells maximum).

## Quick start

### Build from source

For a full source build use Git, Node.js **24.24.0** (CI), npm, pnpm **12.4.1** and the **.NET 10 SDK**.

```bash
npm ci
npm run setup:integrations
npm run compile        # tsc + esbuild + staging: out/integrations, out/web, out/extension.cjs, out/wispkit.cjs, out/dsh-plugin, out/wispkit-cli
npm run test:integrations
npm test               # compile + vitest
npm run test:e2e       # standalone local Web + system Edge (headless), 11 stages / 6 screenshots
npm run verify
npm run package:all    # build all three release artifacts into dist/
```

See the [Windows CI sequence](docs/build-and-verify.md#ci).

### Install a release artifact

| Host | Artifact | Install |
|---|---|---|
| VS Code extension | `dist/wispkit-0.2.20.vsix` or the [Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) | `code --install-extension harrrry.wispkit`, or `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| Standalone local Web/CLI | `dist/wispkit-cli-0.2.20.tgz` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz`, then `wispkit --help` |
| DSH plugin `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | `dsh plugin --profile web add <path>\dist\wispkit-dsh-0.1.0.tgz` (needs `dsh-ide-code` API v2) |

Prerequisites, verification steps, upgrade/uninstall and troubleshooting are in **[Installation and deployment](docs/installation.md)**. Try the standalone tool from a checkout without installing:

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.md
node .\out\wispkit.cjs web --root . --open
```

Build and self-test the DSH plugin from the repository root (it reuses the root `node_modules`): `node packages\wispkit-dsh\scripts\build.mjs` then `node tests\dsh\selftest.mjs` → `24 passed, 0 failed` (or `npm run compile` to compile `out/node` first and stage `out/dsh-plugin` including `host/core.js`).

The XAML view ships its renderer as prebuilt binaries: `tools/xaml-render/bin/Release/net10.0-windows/` is committed and packaged into the VSIX as a **runtime dependency, not a build artifact**. Do not delete or regenerate it for a release; rebuild only after changing the renderer source:

```powershell
cd tools\xaml-render
dotnet build -c Release
```

## Core concepts

1. **Custom editors, not patches** — `*.tree.md` is associated with `wispkit.treemd` ahead of ordinary Markdown. To switch, use *Reopen Editor With…* or `workbench.editorAssociations`.
2. **The host owns paths, the webview owns interaction** — resource URLs inside a webview are `vscode-webview://` and **cannot be reverse-mapped to a real path**. So the media context menu reports only "index + kind", and the host re-reads the path and source from the Markdown text; images get an extra `alt` cross-check. See [architecture](docs/architecture.md).
3. **Render through the built-in pipeline** — the extension calls the built-in `markdown.api.render` command, so third-party `markdown.markdownItPlugins` (mermaid, katex) apply automatically, then dispatches `vscode.markdown.updateContent` on `window` so front-end scripts re-render. See [views and interaction](docs/views-and-interaction.md).
4. **Read-only means "not loaded", not "editing disabled"** — the preview reads only the first N bytes, truncates by line, builds no `TextDocument` and never loads the whole file; a floating "unlock editing" button switches to the native editor. See [configuration](docs/configuration.md).
5. **Assertions must bite the result, not "the rule exists"** — the repo has been burned by tests that verified "a CSS rule was written" while the real bug slipped through; current tests prefer to assert what happened after the click. See [build and verify](docs/build-and-verify.md).
6. **3D browsing parses topology; it does not port Mermaid's renderer** — the host extracts nodes / edges from Markdown or a standalone `.mmd` and the front end draws a 3D scene with three.js plus its own layout. It trades pixel parity with Mermaid themes for offline operation (three.js ships in a local bundle), a unit-testable layout and zero CDN. Fixtures live in [`demo/R8-graph3d/`](demo/R8-graph3d/README.md).
7. **Custom resource management is a plain JSON file inside the workspace** — virtual groups only name and group things and have no disk counterpart; folders are stored with `${workspaceFolder}` placeholders; every add/rename/move/delete is written immediately to `.WispkitView/resource-tree.json` (temporary sibling file + rename), and external edits reload with Refresh. See [views and interaction](docs/views-and-interaction.md#custom-resource-management-wispkitresourcetree); fixtures live in [`demo/R9-resource-tree/`](demo/R9-resource-tree/README.md).

## Safety

- **Markdown and XAML views reuse the built-in preview's Strict CSP** (`nonce` + `cspSource`, no `unsafe-inline`), so third-party preview scripts written against that policy work unchanged.
- **The HTML view uses a relaxed CSP** (inline scripts and http(s) resources allowed) — browsing HTML inherently requires the page's own scripts to run; the risk level is comparable to the built-in Simple Browser. **Do not open untrusted HTML with it.** In DSH the HTML provider additionally embeds the page in a sandboxed iframe without `allow-same-origin`, so page scripts cannot use same-origin DSH APIs or the session (same-origin HTML remains in the standalone host).
- "Save as" for media and "save" for XAML only write to a **path you picked** — nothing outside the target file is touched.

## Documentation

| To learn about | Read |
|---|---|
| What is promised, and how each promise is judged | [Requirements and acceptance criteria](docs/requirements.md) |
| Quality objectives, test levels and their blind spots, the merge gate, defect grading | [Test and quality constraints](docs/test-and-quality.md) |
| Layered core, module responsibilities, the three hosts (VS Code, standalone local Web/CLI, DSH plugin), one complete data flow, capability matrix | [Architecture](docs/architecture.md) |
| Interaction, gestures and message contracts of the custom editors, custom resource management, the subtree panel and 3D graph browsing; standalone pages and the DSH plugin | [Views and interaction](docs/views-and-interaction.md) |
| Field-level reference for the 19 settings, `Wispkit.json`, tool placeholders | [Configuration](docs/configuration.md) |
| Installing, upgrading and troubleshooting any of the three deliverables | [Installation and deployment](docs/installation.md) |
| Build, tests, standalone Edge E2E, DSH plugin self-test and isolated real-DSH evidence, real-machine probes, packaging | [Build and verify](docs/build-and-verify.md) |
| Using the standalone local Web/CLI tool, the DSH plugin, and what each host can and cannot do | [Architecture → Multi-host architecture](docs/architecture.md#multi-host-architecture); [`packages/wispkit-dsh/README.md`](packages/wispkit-dsh/README.md) (中文) |
| What it cannot do, what was never verified | [Known limitations](docs/limitations.md) |
| How it was built step by step, and every pitfall hit | [Development notes](docs/development-notes.zh-CN.md) (中文) |

**Documentation rule**: every topic under `docs/` exists in English, Chinese and Spanish — **any edit updates all three in the same change** (variants are faithful translations, not summaries). The only exceptions are two internal engineering records kept in Chinese only: `docs/development-notes.zh-CN.md` and `docs/nodejs-spec-refactor.zh-CN.md` (excluded from the VSIX). Unverified items are labelled explicitly in [Known limitations](docs/limitations.md) instead of being presented as guarantees.

## Maintaining this repository

**[Requirements and acceptance criteria](docs/requirements.md) is the single authoritative statement of what this extension promises and how each promise is judged.** Where any other document disagrees with it, the requirements page wins and the other document is defective.

| If you change | You must also update | Because |
|---|---|---|
| Any user-visible behaviour | The matching `R` / `AC` entry in [Requirements](docs/requirements.md) | Requirements precede implementation; a document that trails behaviour is a defect, not a backlog item |
| Any view's interaction or gesture | [Views and interaction](docs/views-and-interaction.md) and that view's `demo/R<n>-*/` fixture | A criterion is only worth writing if the next reader can replay it |
| Any setting | [Configuration](docs/configuration.md) and every `package.nls*.json` bundle | A setting key is an external contract; renaming one silently breaks users' configurations |
| A test count, a VSIX size or any measured result | [Test and quality constraints](docs/test-and-quality.md) **and** [Build and verify](docs/build-and-verify.md) | A number must come from a command that was actually run, never from an estimate; the gate and the figure are recorded in two files that have to move together |
| Any document | The Chinese and Spanish variants, **in the same change** | A single-language document is a defect in its own right |
| A new view or capability | An `R` number allocated in [Requirements](docs/requirements.md) **first**, then the implementation | The number is the requirement's identity; allocating it afterwards makes the fixture mapping retroactive |
| A host's capability, a standalone page or a DSH registration | The [host capability matrix](docs/architecture.md#host-capability-matrix-implementation-and-verification-status), the matching [limitations](docs/limitations.md) entry, and the internal refactor record | A "complete / basic / not implemented" status is only worth writing if it names the evidence, and the three lists must not diverge |

The topic table above and the one in the [documentation index](docs/index.md) must be revised together: the index may break a topic into finer-grained rows, but no topic may appear in one table and be missing from the other.

## Build and measured environment

> Measurements below are historical baselines, not test results or package sizes for the new integrations.

| Item | Value |
|---|---|
| Node / npm | `^22.22.2 / ^24.15.0 / >=26` · Windows CI: Node 24.24.0, pnpm 12.4.1, .NET SDK 10 |
| TypeScript | 5.7 |
| esbuild | 0.24 (12 webview bundles + CJS `out/extension.cjs` + self-contained CJS `out/wispkit.cjs`; `graph3d` is minified separately; copies `out/web/mermaid-lib.js`) |
| Typecheck | `npm run typecheck` = `tsc --noEmit && tsc -p tsconfig.tests.json` — **0 errors** in both `src/` and `tests/` (measured); `npm run typecheck:tests` is the standalone alias and also exits 0. The historical 363 fixture type errors were repaired; test typings are now part of the main gate |
| Tests | vitest + jsdom, **1,680 passing**, **146 test files**, 0 failed (unit: application 30/192, adapters 29/180, ui 7/32, composition 2/10, regression 72/1,202; contract 6/64) |
| Standalone E2E | `npm run test:e2e` — exit 0, **11 stages**, **6 screenshots refreshed** in `tests/e2e/artifacts/` (random loopback port); subtree asserts real rows (`rows > 0`), resource tree asserts the full `addGroup → rename → export → import → remove` flow, theme asserts a real `emulateMedia({ colorScheme: 'dark' })` response; `/favicon.ico` is answered 204, the script prints any 404 response URL list (none this run) and asserts every non-favicon console/page error is 0 |
| DSH plugin | `wispkit-dsh` self-test **24 passed / 0 failed** (shared pages/roots, DSH auth + same-origin POST checks, `host/core.js` + `host/pure.js` + all `media/`, 10 editable providers, 3 tools, one sidebar panel (with in-panel settings modal)), isolated visible DSH + Edge + UIA acceptance **56/56 steps** covering 10 providers, default-open formats, `note.txt` not hijacked, resource CRUD/explorer-add/storage cards, 3D/subtree/compare tools, menus, reopen-as-text then reopen-with-Wispkit, Markdown edit save via host bridge, internal Markdown/HTML link opening, settings panel defaults, full-height themed Chinese pages, Mermaid-in-Markdown, command palette, reload and UIA; the run log records only the known upstream `open.ensure` 500 (all steps passed; browser console errors zero). Fork API additions verified by upstream `selftest-extensions2` (142 checks); historical v2 summary 16/16 + editable probe 16/16 — see limitations for what is not automated |
| 3D bundle | `out/web/graph3d.js`, about 837 KB (856,982 bytes; three.js included, minified) |
| Interface languages | English / Simplified Chinese / Spanish, **958 message keys** in each non-Chinese table (EN and ES key sets identical); manifest bundles 92 keys each |
| Lint | eslint 9, **0 errors, 6 warnings** (`curly`, in tests) |
| VSIX | **77 archive files / 2.99 MB** (`npm run package` → `dist/wispkit-0.2.20.vsix`; `docs/` 33, `out/` 27 = `extension.cjs` + `wispkit.cjs` + 25 files under `out/web/`, `tools/` 5, `resources/` 1; `packages/`, `media/`, `tests/` and `src/` are excluded) |
| CLI package | **28 files / about 1.5 MB** (`npm run package:cli` → `dist/wispkit-cli-0.2.20.tgz`; `wispkit.cjs` + 25 files under `web/` + manifest + README; global install into a clean temporary npm prefix is verified by `tools/acceptance/check-cli-install.mjs`) |
| DSH package | **38 files / about 1.6 MB** (`npm run package:dsh` → `dist/wispkit-dsh-0.1.0.tgz`; `host/core.js` + `host/pure.js` + `client.js` + all `media/` assets + `demo/` + `xaml-render/` + manifest + README) |
| Standalone visible Edge | `node tools/acceptance/standalone-visible.mjs` — **23/23** (video/Range, HTML, XAML PNG, `.lnk` save, `.exe`, subtree, storage/resource-tree UI, compare, auth/UIA, console/404 hygiene) |
| Measured VS Code | **1.151.1, 1.137.0 and 1.71.2** — fourth-round real GUI acceptance (`tools/acceptance/vscode-gui.mjs`) passed **21/21 steps** on each: 9 custom editors + 2 views, readonly associations and native interception after reload, 13 CDP screenshots + Windows UIA snapshots per edition (`tests/artifacts/acceptance/real-host/vscode-*`); the pre-refactor 1.137.0 probes remain as historical evidence |

## Screenshots

Captured from a real VS Code 1.137.0 Extension Development Host, using the `demo/` folder shipped in this repository.

**Markdown view** — drawio block rendering, table of contents, edit toggle and the "Wispkit Markdown" badge:

![Wispkit Markdown view: drawio block rendering, table of contents and edit toggle](docs/images/wispkit-markdown.png)

**XAML view** — highlighted source next to the rendered result; the status line reports root type, size and hosting mode:

![Wispkit XAML view: highlighted source beside the render](docs/images/wispkit-xaml.png)

**Image view** — wheel zoom by default (no Ctrl needed), right-drag to pan, ruler to check the zoom ratio:

![Wispkit image view: wheel zoom and drag to pan](docs/images/wispkit-image.png)

**Read-only text view** — only the head of the file is loaded (64 KB / 800 lines by default); "Unlock editing" switches back to the native editor:

![Wispkit read-only text view: header-only load with an unlock control](docs/images/wispkit-readonly.png)

**Subtree browser** — multiple columns (name / size / type / modified / created), draggable widths, and per-selection file actions on the right. Drag and drop is supported: dropped files ask **copy / move**, while holding **Ctrl** when dragging a row inside the tree (including between two side-by-side subtree panels) moves it directly with no prompt; text / HTML / images ask for a **storage type and name**; entries can be dragged out to the desktop or Explorer (files dragged in from the OS work directly, no **Shift** needed):

![Wispkit subtree browser: multi-column view with file action groups](docs/images/wispkit-subtree.png)

## Measured behaviour

The first block of rows (through custom resource management) are historical recordings from real VS Code 1.137.0 windows **before** the architecture refactor; they were not re-run against the refactored CJS bundle. The following rows were measured for the new hosts on 2026-12-26 and in the 2026-12-28 parity round:

| Verification | Result |
|---|---|
| Markdown media context menu | 4 items for images / 3 for mermaid / 4 for drawio; the clipboard receives the exact source text |
| 3D graph browsing (real VS Code 1.137.0 + packaged-VSIX re-check) | context-menu / command-palette entry, re-open only reveals, title count, 15%–85% split panes, merge and `Esc`, spacing 0.25×–3×, refresh, reset view, left-drag rotate / right-drag pan / wheel zoom and window resizing all passed; 0 extension-host or webview exceptions |
| Mermaid file browsing (real VS Code 1.137.0, extension development host) | Double-clicking `demo/R8-graph3d/04-standalone.mmd` opens `wispkit.mermaid` and renders an SVG; status shows `流程图 · 6 节点 · 6 边`; the Explorer context menu contains "3D visualization browsing"; Refresh still renders an SVG; Source opens an ordinary text editor beside the preview; opening 3D from the preview yields `订单处理 · 流程图 · 6 节点 / 6 边` |
| In-place drawio editing | Code block → temp file → save re-locates by content and writes back byte-identically |
| XAML rendering (real `Common.Resources` controls with `x:Class` and `Binding`) | **6/6 rendered**; `Work.xaml` visually confirmed as the "▶ ⏸ ⏹" button row |
| XAML end-to-end in the webview | 3 assemblies discovered → `ok:true` → image loaded 102×49 → 27 source lines → 0 CSP violations / 0 script errors |
| Subtree icons vs Explorer | Real-machine CDP comparison of 6 files (`.md`/`.json`/`.mjs`) — **all identical**; 3 of them were the generic `file.svg` before the fix |
| Enter inside an editable paragraph | A single Enter is padded to a blank line and renders a new paragraph; `Shift+Enter` stays a soft break |
| Image / video browsing (real VS Code 1.137.0 + CDP probe) | SVG / WebP / AVIF decode; SVG wheel zoom changes the layout size (400→440px) without blurring; HEIC shows the decode-failure panel; MP4 loads metadata at 160×90 / 2s and `currentTime` advances during playback; a corrupt MKV shows the error-code-4 fallback; "Copy path" reaches the clipboard; probe **17/17** |
| Markdown zoom / find / large-document performance (real VS Code 1.137.0 dev host + CDP probe 12/12) | A 243 KB document with 400 headings, 100 tables and 27 mermaid diagrams virtualizes automatically; all 27 diagrams render correctly and are not skipped by virtualization; toolbar step zoom and Ctrl+0 reset work; Ctrl+F finds 2416 matches through the CSS Highlight API (0 `<mark>` in the DOM) and previous/next counts are correct; a far TOC jump lands within 0.04 px, and within 0.75 px at 200% zoom |
| Custom resource management (real VS Code 1.137.0 + packaged-VSIX re-check) | Activity Bar / empty-tree hints, the six title-bar entries, adding from the Explorer context menu, arbitrary-depth add/rename/move/delete, internal and external drag and drop, cycle rejection, opening the subtree panel, the virtual-group click notice, the three warning states, refresh state preservation, external-deletion warnings, configuration switching, refresh after an external edit, invalid JSON not overwritten, and import / export / open JSON all passed; 0 extension-host or webview exceptions |
| Standalone local Web/CLI (Node v24.24.0 + system Edge headless, `npm run test:e2e`) | Launch `out/wispkit.cjs web` on a random loopback port; shell + file tree; Markdown heading/body/toolbar; `POST /api/message` `wispkit.save` returns `ok: true` and the file on disk is really rewritten (API-level, not a UI click); image `naturalWidth > 0`; read-only text; 3D canvas created; Mermaid library loaded; **subtree table rendered with real rows (`rows > 0`)**; **resource-tree full `addGroup → rename → export → import (replace) → remove` round-trip via `/api/resource-tree`** (the following export no longer contains the imported node, store at `<root>/.WispkitView/resource-tree.json`); theme switch after `page.emulateMedia({ colorScheme: 'dark' })` reads back `dark`. Exit 0, 11 stages, 6 screenshots refreshed; output includes `404 URL 列表: (无)` and `控制台非 favicon 错误数: 0` — `/favicon.ico` is fulfilled with 204, any 404 response URL would be printed (none here), and every non-favicon console/page error is asserted to be 0. Parity-round complements (not asserted by this headless script, covered by contract/unit tests where applicable): `data-line` Markdown injection → working paragraph editing, `wispkit.requestSource`, `wispkit.renderXaml`, `wispkit.binary.openTarget`, `/api/health`, `/api/storage`, `/api/wispkit-view`, `basePath` mounting, `window.__wispkitBridge`, storage-page toolbar/row actions; visible Edge remains **23/23** |
| Standalone security hardening (21 contract cases + source review) | `tests/contract/http/security.test.ts` **21/21**: `delete` absolute/`../` escape rejected with file intact; `rename` names with `../` or absolute paths rejected; `moveTo`/`drop`/`cut`/`copy` outside-root sources rejected; system open outside root rejected; a `tools.json` written under the root plus a `label`/`command` tool request is still refused with nothing executed; `saveText` through a root-internal file symlink pointing outside is refused; `newFile` with a symlink target is refused; `saveText`/`newFile` into the reserved `.wispkit` or `.WispkitView` directories are refused; a `.WispkitView` or `.wispkit` junction/symlink is refused for resource-tree and XAML service writes (`safe-dir.ts`, 403 / `UnsafePath`) without creating outside files; reserved dirs/files are also refused as `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` sources; `newFile`/`newFolder` create `root/dir1` and `root/dir1/child` inside the root; an outside-root directory is rejected; `/view` outside root rejected; an in-root image loads while an outside image is rejected; `</script>` and `<img>` are escaped on the Mermaid page. Every `subtree.fileAction` source/target, `saveText`/`newFile`/`newFolder` parents, `graph3d.refresh` `filePath`, `systemTerminal` folder and local `openExternal`/`copyPathToClipboard` paths are `realpath` + root checked; entry names reject separators/`..`/absolute/NUL; writes refuse symbolic-link targets; `newFile`/`newFolder` refuse existing targets; JSON bodies capped at 2 MiB → 413; **standalone custom tool execution is disabled** — `wispkit.subtree.tool` always returns `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no tools file is read and no tool process is launched |
| Standalone `.lnk` save (Windows real-machine smoke + `tests/unit/adapters/inbound/http/binary-save.test.ts`, 5 cases) | On Windows a temporary `.lnk` TargetPath changed from `notepad` to `calc` and was read back successfully. Unit cases: a clear non-Windows error (`只有 Windows`), outside-root rejection, malformed shortcut bytes, Windows success where `ShortcutWriter` receives the target-path edit, and the no-change `info` result without invoking the writer. Reuses `PowerShellShortcutWriter` / `diffShortcutEdits`; the path goes through the root `realpath` whitelist. Not a browser-E2E click-through; non-Windows is unit-tested only |
| DSH plugin `wispkit-dsh` (self-test + isolated visible DSH with Edge + UIA, `tests/artifacts/acceptance/real-host/dsh-visible/`) | Self-test **24/24** (shared pages/roots, DSH auth + same-origin POST checks, `host/core.js` + `host/pure.js` + all `media/`, 10 editable providers, 3 tools, resource panel, menus/commands, custom API use). Isolated visible DSH acceptance **56/56 steps** (`tools/acceptance/dsh-visible.mjs`): 8 format auto providers + `wispkit.readonlyAuto` (fallback under the global read-only toggle) + explicit-only `wispkit.text` registered; default opening of markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe`; `note.txt` not hijacked; old 3D-only panel removed; resource CRUD + Explorer add + `.WispkitView/resource-tree.json`; storage device enumeration; 3D/subtree/compare tools; Explorer and tab menus; reopen-as-text then reopen-with-Wispkit; Markdown edit save through the DSH Host bridge; command palette; reload; UIA window + descendants. The run log records only the known upstream `open.ensure` 500; all steps passed and the browser console had zero errors. Legacy isolated DSH v2 summary 16/16 + upstream editable probe 16/16 remain historical; Electron native shortcuts (no Electron host in the web form) and installation outside the isolated profile remain not automated |

No row is an estimate. Unverified items, including what the new hosts do not cover, are listed in [Known limitations](docs/limitations.md).

## Known limitations (summary)

1. **No editor↔preview scroll sync** (no scroll-sync protocol); TOC highlighting does not depend on it, and `data-line` is used only to locate the paragraph being edited in place.
2. **Simple Browser cannot be taken over** — it is a command-created webviewPanel and never enters customEditors competition.
3. **XAML is a static snapshot**: no DataContext, no event handlers, no message loop; `App.xaml` and `BlazorWebView` hosts have no visual content (a blank Blazor host is **correct**).
4. **The paragraph edit box has no syntax highlighting** — it is a plain `<textarea>`, trading highlighting for alignment with the text and zero dependencies.
5. **Subtree `atime` and POSIX permission bits are always `-`** — VS Code's `FileStat` does not expose them.
6. **Font-based icon themes (e.g. Seti) do not fall back** — subtree icons use a self-drawn sprite; only SVG-based themes are parsed.
7. **3D browsing is topology only**: it does not reproduce Mermaid themes or styling; unsupported diagram types fall back to chaining lines; each Markdown file is capped at 200 graph elements and each graph at 600 nodes; WebGL is required.
8. **Custom resource management**: virtual groups have no disk counterpart; absolute paths outside the workspace break on another machine; there is no file watcher, so external edits need a manual refresh and the last writer wins; symlinks and broken links were verified on a real machine on 2026-10-26, while the permission-denied boundary (stat still succeeds on local NTFS) is documented on the limitations page; multi-root workspaces were verified on a real machine on 2026-10-26 (see the limitations page); for remote / virtual file systems, this machine has no Remote-SSH / WSL / Dev Containers / Remote Tunnels environment, so atomic writes were only checked on an SMB loopback share (see unverified item 13 on the limitations page).
9. **HEIF / HEIC and some video containers cannot be decoded in place**: decoding is delegated to VS Code's Chromium runtime; HEIF needs libheif (several MB), and TIFF / JXL / MKV / AVI / WMV / FLV / RMVB mostly have no runtime decoder. Following the "no large dependencies" rule, those formats only get the "open in system app / player" fallback; MP4 (H.264/AAC) and WebM (VP8/VP9) really play.
10. **The standalone local Web/CLI host is a subset, not a VS Code replacement**: VS Code-ecosystem integrations (`markdown.api.render` / third-party preview scripts / drawio, `vscode://` links, extension commands, drag-out to Explorer, save-as / drawio host actions) are not available; Markdown/Mermaid-in-Markdown lacks contributed scripts; HTML is a relaxed-CSP page served same-origin with no iframe sandbox — open only trusted HTML and never expose the session token to untrusted content; the read-only page truncates the preview after reading the file; `.lnk` rewriting works only on Windows (non-Windows returns a clear error; the path is confined by the root `realpath` whitelist); XAML renders only on Windows with the shipped `.NET` renderer; storage lists devices/mounts read-only and the resource tree/storage pages are basic with no placeholders, folder-state warnings, drag/drop or external-edit watching, no OS mount/unmount, and the new toolbar buttons are not individually clicked by the 23/23 visible script (items 35–40). What does work includes in-place paragraph editing (injected `data-line` + `wispkit.requestSource`), XAML re-render via `wispkit.renderXaml`, shared `.WispkitView/resource-tree.json`, `/api/health`, `/api/storage`, `/api/wispkit-view`, `basePath` and `window.__wispkitBridge`. Server-side hardening: every file-action path and `/view`, `graph3d.refresh`, `systemTerminal`, `wispkit.binary.openTarget`, local open/copy are `realpath` + allowed-root(s) checked (multi-root supported), rename/new names reject separators/`..`/absolute/NUL, writes refuse symbolic-link targets, the server-reserved `.wispkit` and `.WispkitView` directories reject user file writes, `newFile`/`newFolder` refuse existing targets, JSON bodies are capped at 2 MiB → 413, and Mermaid title/source are escaped. **Custom tool execution is disabled in the standalone host**: `wispkit.subtree.tool` always returns `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no tools file is read, no template is expanded and no process is launched (item 40).
11. **The DSH plugin is at standalone parity, with DSH-specific limits**: `wispkit-dsh` mounts the shared standalone router under `/wispkit` (DSH session auth required; non-GET same-origin `Origin`/`Sec-Fetch-Site` checks; allowed roots from DSH `workspaceRegistry` + `WISPKIT_ROOTS`/`WISPKIT_ROOT` with `demo/` fallback; multi-root realpath checks; writes reserve `.wispkit` and `.WispkitView`) and registers 13 editable-document providers: 11 format auto (`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`, `wispkit.mermaid`, `wispkit.image`, `wispkit.video`, `wispkit.html` in a sandboxed iframe without `allow-same-origin`, `wispkit.xaml`, `wispkit.shellLink`, `wispkit.executable`) + `wispkit.readonlyAuto` (auto, priority 50; only matches non-format files after `wispkit.toggleReadOnly` enables the global read-only toggle; off by default) + explicit-only `wispkit.text`, 4 tools (`wispkit.convert`, `wispkit.graph3d`, `wispkit.subtree`, `wispkit.compare`), the `Wispkit 资源管理` panel (`自定义资源管理` / `存储器`), and aligned `explorerEntry` / `explorerBlank` / `tab` menus and commands. Settings live inside the `Wispkit 资源管理` panel header (gear button opens a `Wispkit 设置` modal; `wispkit.settings.open` opens the same modal): internal link opening is on by default and routes Markdown/HTML relative links and `vscode://file/...` links (with line targeting) inside the DSH IDE through `wispkit.resolveLink` and `openDocument(path, { line, column })`, falling back to the system opener when toggled off; the same panel toggles global read-only and lists allowed roots. Standalone/DSH Markdown renders fenced Mermaid blocks with the bundled Mermaid library, pages follow the selected theme and DSH/browser locale (Chinese UI), document/tool/panel iframes fill the host height, and the panel uses a 2-column storage card layout with out-of-root mount buttons disabled and explicit notices; system terminals launch through the shared launcher adapter. It requires our `dsh-ide-code` fork (`feat/extension-api`; `auto`, `openDocument`, `openTextDocument`; upstream `selftest-extensions2` 142 checks); a stock `dsh-ide-code` without `openDocument`/`openTextDocument` still gets the 4 tools, resource-manager panel and 3D/`.lnk`/`.exe` menus; editable providers/commands/menus are feature-gated off. Remaining limits: HTML sandbox loses same-origin APIs/cookies/localStorage; no third-party Markdown preview/drawio (math/code highlighting/extension scripts are not bundled); editable documents have no autosave/draft/session/LSP/AI/external reload and `openTextDocument` returns `false` on dirty tabs; resource tree lacks placeholders/folder-state warnings/external watch and drag-in from DSH Explorer; storage has no OS mount/unmount; custom tools remain disabled; no VS Code integrated terminal/editor-title/inline icons/Open in VS Code; the Wispkit settings modal covers common options (not the full VS Code settings UI). Self-test **24/24**; visible DSH acceptance **56/56** (the log records only the known upstream `open.ensure` 500; all steps passed and browser console errors were zero); Electron native shortcuts and installation outside the isolated profile remain unautomated (items 41–42).
12. **Verification boundaries**: the refactored VSIX was installed in real VS Code 1.151.1 / 1.137.0 / 1.71.2 GUIs and opened 9 custom editors, 2 views and readonly mode (21/21 steps each); standalone visible Edge acceptance passed 23/23; isolated visible DSH acceptance passed 56/56 (see [Build and verify](docs/build-and-verify.md)). Still missing: real Linux/macOS hosts, some deep interactions (see unverified items 24–29), and individual clicks on the standalone storage toolbar buttons. Typecheck is no longer a gap: `npm run typecheck` includes both `src/` and `tests/` and reports 0 errors.

All 42 capability-limit items plus the 29 unverified items are in [Known limitations](docs/limitations.md).

## License

MIT, see [LICENSE](LICENSE). Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md); security reports follow [SECURITY.md](SECURITY.md); community expectations are in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
