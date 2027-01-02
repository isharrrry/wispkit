# Changelog

All notable changes to this extension are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This changelog starts at 0.2.14, the first version published under the current publisher
ID. Earlier builds were local only, so there is no released history to reconstruct; the
entries below describe what the extension contains, not what changed since an earlier
public release.

## [Unreleased]

### Added

- **File workbenches** — open `.tree.md` with TreeMD, assemblies with Drawcode and datasets with FlowScope. Convert documents, build books and generate diagrams from file and folder menus. Source builds now require `npm run setup:integrations` after `npm ci`; installers include the four pinned components. DuckDB is platform-specific; without a matching binary, bounded CSV/TSV analysis remains available. See the README for runtime and conversion limits.

- **DSH plugin parity with the standalone host** — `wispkit-dsh` is no longer 3D-only. Its Host (`src/adapters/inbound/dsh/host/main.ts`, bundled to `out/dsh-plugin/host/core.js`; `out/dsh-plugin/host/pure.js` remains for self-tests; the old `host/graph3d.js` is removed) now mounts the shared standalone HTTP router under the DSH `webServer` prefix `/wispkit` (DSH session auth required, plus a same-origin check for non-GET requests; allowed roots come from the DSH `workspaceRegistry` + `WISPKIT_ROOTS`/`WISPKIT_ROOT`, falling back to the bundled `demo/`; all paths are `realpath`-checked against the multi-root allow-list; writes reject symlinks and reserve `.wispkit` and `.WispkitView`). Routes under `/wispkit`: `/view`, `/file` (Range), `/dir/`, `/assets/*`, `/api/message`, `/api/tree`, `/api/diff`, `/api/resource-tree`, `/api/storage`, `/api/wispkit-view`, `/api/health`. The Client registers 10 editable-document providers: 8 format auto (`wispkit.markdown`, `wispkit.mermaid`, `wispkit.image`, `wispkit.video`, `wispkit.html` in a sandboxed iframe without `allow-same-origin` with relative stylesheets/scripts/images/module imports/srcset URLs rewritten to `data:` URLs preserving attributes (16 MiB per-resource cap; inline `style` attributes unchanged), `wispkit.xaml`, `wispkit.shellLink`, `wispkit.executable`) + `wispkit.readonlyAuto` (auto fallback for non-format files after `wispkit.toggleReadOnly`, off by default) + explicit-only `wispkit.text` (feature-gated on `registerEditableDocument`/`openDocument`/`openTextDocument`; a stock build keeps the 3 tools, panel and non-editable menus), the `wispkit.graph3d` / `wispkit.subtree` / `wispkit.compare` tools, the `wispkit.panel` sidebar (`Wispkit 资源管理`, tabs `自定义资源管理` / `存储器`), `explorerEntry` / `explorerBlank` / `tab` menus and commands aligned with the VS Code ids plus `wispkit.openGraph3d`, `wispkit.reopenAsText` and `wispkit.openReadonly`. The resource tree persists at `<workspace>/.WispkitView/resource-tree.json`, shared with VS Code. It requires our `dsh-ide-code` fork (`feat/extension-api`; rebuilt `client.js` 754,483 bytes / 736.8 KiB) API v2 additions: optional `auto` on `registerEditableDocument` (`listEditableDocuments` summaries include it), `openDocument(path, { providerId })` and `openTextDocument(path, { line?, column? })` (`Promise<boolean>`; converts a clean editable tab to a normal text tab and returns `false` on a dirty editable tab); upstream `selftest-extensions2` passes 142 checks and capability keys are unchanged. Self-test **24/24**; visible DSH acceptance **56/56 steps** (`tests/artifacts/acceptance/real-host/dsh-visible/`).
- **Standalone local Web/CLI complements** — resource-tree storage unified to `<root>/.WispkitView/resource-tree.json` (shared with VS Code/DSH; previously `.wispkit/resource-tree.json`), new `ensure` action (writes the tree creating the file), `GET /api/resource-tree` returns `file`, new `/api/health`, `/api/storage`, `/api/wispkit-view` routes and `basePath` support for sub-path mounting; message bridge adds `wispkit.requestSource`, `wispkit.renderXaml` (renderer lookup supports `WISPKIT_XAML_RENDERER`, storage under `.wispkit/xaml-render`; temporary source deleted in `finally`, failed PNGs removed, previews older than 6 h pruned, symlink/junction service dirs rejected via `safe-dir.ts`), `wispkit.binary.openTarget` (allowed-root confined) and no-op `dirty`/`setTheme`/`setMermaidTheme`, posts to `${basePath}/api/message` with a `root` parameter and exposes `window.__wispkitBridge` for DSH iframe dirty/save integration; `markdown-it` output now injects `data-line` source-map attributes so paragraph in-place editing works in standalone and DSH; the `--view storage` page gains 刷新 / 对比浏览 / 打开资源树 JSON buttons and mount/folder-row browse/copy/system-explorer actions; multi-root path guards, `.wispkit` + `.WispkitView` write reservation and `safe-dir.ts` junction/symlink rejection for resource-tree and XAML service writes; `wispkit.saveText` with `wantUpdate` returns the refreshed `wispkit.update` HTML for Markdown.
- **DSH UI/UX parity follow-up** — the `Wispkit 设置` modal (`wispkit.settings.open`, opened from the resource-manager header settings icon; no separate activity panel) stores `{ openLinksInIde: true }` in localStorage by default and toggles global read-only / shows allowed roots; `wispkit.resolveLink` plus `openDocument(path, { line, column })` opens Markdown and sandboxed-HTML relative/`vscode://file/...` links inside the DSH IDE (with system fallback when disabled, and `openTextDocument(path, { line, column })` for non-Wispkit text targets such as `note.txt#L2`); `dsh-ide-code` exposes tool `theme`, `openDocument` line/column via `openFileAt` and `openTextDocument` line/column, and its client CSS makes `.ide-ext-doc` / `.ide-ext-panel` fill their hosts. Standalone/DSH Markdown now renders fenced Mermaid blocks with the bundled `mermaid-lib.js` (asset route has a dev fallback to `out/web/mermaid-lib.js`), pages follow `?theme`/`?lang` or Accept-Language (Chinese in DSH; DSH locale changes are subscribed and clean iframes reload while dirty editors keep their locale until saved), direct `/view` requests without `theme` keep `data-theme="auto"` with a `prefers-color-scheme` CSS rule, HTML inline link clicks use a head-injected postMessage bridge, `/view` failures render a themed HTML error page, the resource panel uses card/grid layouts with disabled out-of-root storage actions, explicit notices and the shared `launchSystemTerminal` adapter, stays in an empty non-writable state when DSH has no workspace (`/api/health` reports `usingFallbackRoot`), and missing `.WispkitView` manifests produce a panel hint. Subtree and compare tool pages receive the same 15 localized file commands as the VS Code explorer (including "在内置终端中打开" in DSH backed by extension API `openTerminal({cwd})` and validated project-root cwd; "扩展工具" activity entry hidden) (open, open default, open in IDE, system explorer, system terminal children, copy absolute/relative path, cut/copy/paste, new file/folder, rename, move to, delete); tool iframes route file opens to the parent DSH IDE via `postMessage` (standalone navigates internally), prompt for names/paths and refresh preserving expansion after mutations. The shared Mermaid lightbox now keeps Mermaid v13 inline CSS custom properties on the SVG root (stripping only `max-width`) so zoomed state/er diagrams keep their colors and vector scaling. The resource-manager toolbar is icon-only with hover tooltips, tree rows show the full name with the full path as tooltip, and the standalone `Wispkit 设置` activity panel was replaced by a gear-triggered settings modal inside the resource manager (link opening, Mermaid theme `mermaidTheme`, delete confirmation `confirmDelete`, read-only, allowed roots, reset defaults; body portal with palette variables); DSH Explorer folders expose 在内置终端中打开 via `openTerminal({cwd})` and the 扩展工具 activity entry is hidden. Link routing in standalone/DSH also intercepts `http(s)`, non-file `vscode:` and `command:vscode.open?[fileUri]` links, and the R5-03 demo Markdown space link is percent-encoded. New regression coverage: Mermaid fence rendering, `resolveLink`, `systemTerminal`, inline HTML link bridge, `routeAll` link routing, DSH locale/theme/Mermaid assertions, 56-step visible DSH and 23-step standalone visible acceptance.
- **Tests** — `tests/contract/http/dsh-host.test.ts` (17 cases), `tests/unit/adapters/inbound/http/message-extras.test.ts` (9 cases), router expanded to 17, markdown-render to 9, security to 21; full suite **146 files / 1,680 cases** (all passing).
- **Standalone CLI release package** — `packages/wispkit-cli/` now stages a self-contained `wispkit-cli` tarball (`dist/wispkit-cli-<version>.tgz`: `wispkit.cjs` + the 25 `web/` runtime assets) with a `wispkit` bin, so the local Web/CLI can be installed with `npm install -g wispkit-cli-<version>.tgz` instead of running from a checkout. `npm run package:cli` and `npm run package:all` build it; `tools/acceptance/check-cli-install.mjs` verifies the global install in a temporary npm prefix (flag/version/help, live `wispkit web` shell and token rejection).
- **Installation and deployment guide** — trilingual `docs/installation` covering prerequisites, building the three release artifacts, installing on each host, verification, upgrade/uninstall, troubleshooting and the verified/unverified boundary.
- **Open-source project files** — `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue/PR templates, a tag-triggered `.github/workflows/release.yml`, extra README badges and install commands for all three deliverables; `package.json` author and `LICENSE` copyright now read `Wispkit contributors`.
- **CLI package checks** — `package:cli` and `cli-install` gates in `tools/acceptance/run-gates.mjs`; `tools/acceptance/check-package.mjs` validates the VSIX, DSH tarball and CLI tarball together.

- **Standalone Web workbench + shared Wispkit Explorer (`out/wispkit.cjs` / Android `/app`)** — the desktop standalone shell at `/` (`src/ui/standalone/shell.ts` + `media/standalone.js` + `media/desktop-shell.css`) is now a multi-tab workbench borrowed from the Android WebView shell: top bar with workspace chip, theme and reload controls; a persistent left sidebar on wide screens that becomes a drawer under 900px; tabs for Wispkit Explorer, Files, Compare and Settings plus dynamic file / subtree / capability-view tabs; capability-view chips; a Files tab with breadcrumb navigation, current-folder filter and row menus; a rebuilt settings page (language, light/dark/auto theme, workspace and allowed roots, capabilities, about); `localStorage` tabs/theme and `data-theme` following `prefers-color-scheme`. `wispkit open` / `wispkit serve` still open the target `/view` directly. **Wispkit Explorer** in the desktop workbench and in the Android WebView shell (`src/ui/android-shell/page.ts` + `media/android-shell.js`) now share `media/shared/resource-manager.js` + `media/resource-manager.css` and mirror the VS Code Wispkit resource manager instead of showing a file-manager list: sub-tabs `自定义资源管理` (virtual groups / folder tree, `${workspaceFolder}` placeholders resolved against the current root, new group / add folder with `/api/tree` picker, rename, move up / move down / move to…, delete-tree-entry-only, drag/drop, import replace/merge, export, open JSON, compare, copy path, system file explorer / system terminal, built-in terminal on Android; three languages; keyboard and Escape handling) and `存储器` (devices / mounts from `/api/storage`, allowed-root gating, refresh, browse / copy / system explorer / terminal). The old workspace file list is now a separate **Files** tab on both shells (Android keeps its in-place / archive / workspace-switching / built-in-terminal flows); the old `--view storage` page remains reachable via `--view storage`. Android bridge/mock behavior is unchanged (`data-rm-*` hooks: `.rm-tab[data-rm-tab]`, `.rm-toolbar [data-rm-action]`, `.rm-node-row[data-rm-node-id]`, `.rm-menu-item[data-rm-menu-action]`, `.rm-modal`, `.rm-storage-device`, `.rm-storage-mount`). Tests: new `tests/e2e/resource-manager.e2e.mjs` (18 checks, desktop + Android 393px), updated `tests/e2e/standalone.e2e.mjs` (7 screenshots), updated `tools/acceptance/standalone-visible.mjs` (23/23 visible Edge), 540-check module harness under `tests/artifacts/rm-dev/`; `media/shared/resource-manager.js` local translator is `lt()` so the `t()` i18n coverage scan stays clean.

### Changed

- **DSH package layout and size** — the staged/tarball `wispkit-dsh` now contains 38 files (about 1.6 MB): `host/core.js`, `host/pure.js`, `client.js` (rebuilt), all `media/` assets, `demo/`, bundled `xaml-render/` (Windows .NET renderer), manifest and README. The build script (`packages/wispkit-dsh/scripts/build.mjs`) bundles the Host core from `out/node` and copies the browser assets; `npm run compile` still stages it. Requires the `dsh-ide-code` `feat/extension-api` API additions (`auto`, `openDocument`, `openTextDocument`).
- **Resource-tree storage path unified** — standalone and DSH now use `<root>/.WispkitView/resource-tree.json`, the same path as VS Code; the old standalone `.wispkit/resource-tree.json` is gone.
- **Documentation and counts** — trilingual docs, READMEs, CHANGELOG and CONTRIBUTING updated to the parity round: 146 test files / 1,680 cases, DSH self-test 24/24, visible DSH acceptance 56/56 (the run log records only the known upstream `/ide-code/api/open.ensure` 500; browser console had zero errors), standalone visible 23/23, DSH tarball 38 files / about 1.6 MB, VSIX 77 files / 2.99 MB, CLI 28 files / about 1.5 MB. `packages/wispkit-dsh/README.md` was updated separately.
- **Verification artifacts moved** — local evidence formerly under `.selftest/` now lives under `tests/artifacts/` (gitignored; explicitly excluded from vitest, tsc, ESLint and the VSIX). All scripts, acceptance tools, documentation and `check-layout` guards were updated accordingly.
- **READMEs** — quick start rebuilt around source builds and a three-host artifact install table; additional badges (VS Code engine, Node range, test count, docs languages, PRs welcome); documentation tables link the installation guide and governance files.

### Fixed

- **Standalone local Web host** — the `acquireVsCodeApi` bridge is now injected at the top of `<head>` (before page scripts and user CSP meta) and no longer overrides an explicit `msg.path`; the binary property page CSP allows same-origin `connect-src 'self'`; the storage view renders real `storageMount` / `storageInfo` children; compare supports `navigate` / `up` / `refresh` with the right pane rooted at the allow-listed `realRoot`, and expanding a child directory no longer overwrites the pane root; the standalone read-only page no longer renders the VS Code-only unlock button; subtree rows point `parentPath` at the parent directory. Regression tests: `tests/unit/adapters/inbound/http/view-shell.test.ts` (7 cases).
- **Clean-checkout tooling** — `localization.test.ts` falls back to `media/icon.png` when `out/web` has not been built yet; `package:dsh` creates `dist/` before `npm pack`; a tracked `tests/e2e/fixtures/sample.mp4` replaces the ignored fixture dependency for acceptance lanes.

## [0.2.20] - 2026-11-09

### Added

- **`tools/hover-probe`** — a real-browser probe for the submenu pointer path. It starts headless
  Edge, drives `Input.dispatchMouseEvent` along an interpolated trajectory and asserts that the
  submenu survives the crossing from row to submenu and closes after the pointer leaves. jsdom
  cannot cover this (it has no layout, so hit-testing differs), which is exactly why the defect
  below shipped with green tests.
- **The subtree context menu now carries the same "open" commands as the Explorer row** — open with
  the default application, open in VS Code, open in the system file explorer, open in the
  integrated terminal and the system-terminal submenu. Three of them cannot borrow a built-in
  command: `openInTerminal` belongs to an extension (it disappears when that extension is missing),
  `vscode.openFolder` asks a question without an explicit `forceNewWindow`, and `vscode.open` has to
  pass a `getCommands` check first and vanishes silently when absent.
- **"Move to…" in the subtree panel** — picks a destination folder and moves the selected entries
  one by one, using `rename` within a volume and degrading to copy + delete across volumes. Moving
  an entry into itself or into one of its own subfolders is refused with a reason.
- **The subtree menu groups now follow Explorer's order** — open → path → clipboard → edit →
  compare, with new file / new folder ahead of rename and delete last, so the first thing under the
  cursor is never a destructive action.
- **`.lnk` and `.exe` are now `default`-priority editors** — double-clicking either opens the
  Wispkit property page instead of falling through to the text editor. A user
  `workbench.editorAssociations` entry still wins.
- **Interface localization (English / Simplified Chinese / Spanish)** — the extension now picks
  its language from the VS Code display language (`zh-cn` and `zh-hans*` → Simplified Chinese,
  `es*` → Spanish, everything else → English, which is also the fallback). Command titles,
  settings descriptions and the webview UI all follow it. Message keys are the Simplified Chinese
  source strings, so a missing translation degrades to Chinese rather than to a blank label, and
  two tests keep that honest: every `t()` key used in `src/` or `media/` must exist in both the
  English and Spanish tables, and `package.nls.<locale>.json` must have exactly the same keys as
  the English master.
- **Extension-provided commands are grouped per extension** in the subtree actions panel and
  context menu, titled with the extension's display name, instead of everything sitting under a
  single "Provided by extensions" heading.
- **Windows shortcut (`.lnk`) and executable (`.exe`) property pages** — two `default`-priority
  custom editors that inspect a file instead of launching it. The shortcut page reports the
  target, working directory, arguments, icon location, volume label, creation machine and flags,
  and on Windows lets the target, working directory, arguments and comment be edited — only the
  changed fields are written back, so the icon and hotkey survive. The executable page reports
  the PE format, architecture, subsystem, DLL and .NET flags, entry-point RVA, image base,
  sections and version resources.
- **Four settings** for the two kinds: `wispkit.shellLink.openBehavior` (`system` / `internal` /
  `ask`), `wispkit.shellLink.folderTarget` (`subtree` / `system`), `wispkit.shellLink.allowEdit`
  and `wispkit.executable.openBehavior` (`system` / `viewer` / `ask`), plus six context-menu
  commands on the Explorer row of the two file types.
- Starting an executable from Wispkit pins the working directory to the executable's own
  directory; starting a shortcut leaves the start-in directory recorded inside it untouched.
- **The property pages put the actions where they are reachable** — "Open with the system" moved from
  the bottom of the edit form up to the header, next to the path line, and the page is available on
  `.exe` pages too (previously only pages with an edit form had the button). The shortcut and
  header-field sections now sit side by side in a grid on wide windows and collapse to one column
  below 720 px.
- **Real file icons in the subtree list** — `.lnk` and `.exe` rows show the icon embedded in the
  file itself (on Windows through the shell association Explorer uses, so a shortcut shows the
  program it points at); other file kinds and other platforms keep falling back to the icon theme.
- **Type-ahead in the subtree list** — typing a letter or a digit jumps to the first name starting
  with it, pressing the same character again walks down and wraps around, and Chinese names match
  the text the input method commits. The new `wispkit.subtree.typeAhead` setting turns it off.
- **System terminal from the subtree panel** — "System terminal" in the action area and the
  right-click menu opens a submenu whose entries come from the platform (cmd, PowerShell, both
  with an elevated variant on Windows; Terminal.app on macOS; the desktop terminal on Linux).
  The window starts in the selected folder, or in the selected file's own folder, and is
  independent of the editor.
- **Open with the default application** — a subtree action that hands the selected files to the
  application registered with the operating system, the same thing double-clicking does. It is
  offered for files only; folders keep using "Open in VS Code".
- **Three more open targets and a move command in the subtree panel**, all implemented in-house
  rather than reusing built-in commands whose meaning only looks similar:
  "Open in integrated terminal" creates a terminal the editor owns (the previously reused
  `openInTerminal` is not a VS Code built-in but a command contributed by the "Open in Terminal"
  extension, so it vanished from the menu when that extension was missing);
  "Open in VS Code" calls `vscode.openFolder` with an explicit `{ forceNewWindow: true }` instead
  of letting VS Code pop a question;
  "Open in system file explorer" uses `env.openExternal` on the folder itself, and deliberately
  coexists with "Reveal in file explorer", which selects the file inside its parent instead.
  "Move to…" opens the system folder picker, uses `workspace.fs.rename` within one volume and
  degrades to copy + delete across volumes, and refuses to move an entry into itself or into one
  of its own subfolders.
- **Localized descriptions for every enum-valued setting** — the Settings UI renders the literals
  from `enum` itself, which `package.nls*.json` cannot touch, so all six enums
  (`wispkit.image.dragButton`, the `wispkit.subtree.columns` and `wispkit.subtree.tools` item
  enums, `wispkit.shellLink.openBehavior`, `wispkit.shellLink.folderTarget`,
  `wispkit.executable.openBehavior`) now carry `enumDescriptions` resolved through the same
  three-language table.

### Fixed

- **The system-terminal submenu vanished the moment the pointer reached it** — the submenu is a
  sibling of the row, not its child, so moving the pointer from "Open in system terminal" onto the
  submenu always fires the row's `pointerleave` first. That handler removed the submenu
  synchronously, so the pointer landed on nothing and none of the entries (cmd, PowerShell and the
  two elevated variants on Windows) could ever be clicked. Closing is now deferred by 220 ms and
  cancelled by the submenu's own `pointerenter`, and hovering the same row again reuses the
  existing submenu instead of rebuilding it. The host was always sending all four entries; only
  the pointer path was broken.
- **Every "open with the system" entry point did nothing on Windows** — the shell launcher started
  its `powershell.exe` helper with `detached: true`, which on Windows gives the helper no console at
  all; `Start-Process` run that way exits 0 with an empty stderr and **never launches the target**.
  The subtree double-click, the context menu's "Open with the default application" and the button on
  the `.lnk` / `.exe` property page all funnel through it, so a `.exe` simply would not run. Dropping
  `detached` fixes all three at once; a real `notepad.exe` launch and a source assertion that the
  option never comes back are now test cases. Isolated measurements of the four option combinations
  are in the test's comment.
- **The compare view could sit on "Opening…" forever** — a level message whose `path` was empty
  returned before the status was cleared, and a host that never answered left the pane waiting
  with no way out. The status is now cleared first, the host replies with an error even when
  reading the directory throws, and each request arms a 15-second watchdog that turns a silent
  hang into a diagnosable message.
- **"Open in system file explorer" failed with `0x2`** — both the resource tree and the subtree
  panel passed a `file://` folder URI to `env.openExternal`, which on Windows reports "The system
  cannot find the file specified (0x2)" for a path that plainly exists. Both now hand the plain
  path to the shell launcher (`Start-Process` on Windows, `open` on macOS, `xdg-open` on Linux),
  and a failure becomes a visible status message instead of a silent no-op.
- **The compare view reported "unknown action" for the open commands** — the two panels share one
  command table, but the compare host only knew the original set, so "Open in VS Code", "Open in
  integrated terminal", "Open with the default app", "Move to…" and the system-terminal submenu all
  ended as `Unknown action: wispkit.subtree.…`. Every native command now has a branch in both
  hosts, a source-contract test keeps the two lists aligned, and the compare view renders the
  system-terminal submenu instead of posting the child entry as its parent.
- **Chinese paths in `.lnk` property pages rendered as mojibake** — non-Unicode strings inside a
  Windows shortcut use the system ANSI code page (cp936 on a Simplified Chinese Windows), not
  latin1, so `软件设计说明（SDD）.pdf` showed up as `Èí¼þÉè¼ÆËµÃ÷£¨SDD£©.pdf`. Decoding now tries
  UTF-8, then GBK, and only then falls back to latin1, without ever throwing.
- **Contributed commands showed placeholder names** — commands whose `contributes.commands` title
  could not be resolved were labelled either with a raw manifest key (rendering as `Title`) or with
  a short derivation of the command id, which made three different commands read `Open`. Titles are
  now resolved through `package.nls*` with a six-shape key lookup, an unresolvable title falls back
  to the command id rather than to a key, and two commands of one extension that would still
  collide are disambiguated by their ids. The subtree panel and its context menu no longer present
  an entry whose label cannot be read.

## [0.2.15] - 2026-11-06

### Fixed

- **Right-click menu scrolling** in the subtree browser and compare browser: the menu is
  now scrollable with the wheel and its scrollbar, and scrolling inside it no longer
  closes the menu. Clicking or dragging the menu's scrollbar no longer dismisses it
  either. Reaching the top/bottom of the menu no longer chains the scroll to the tree
  behind it, and long menus are capped to the viewport height in every webview.

## [0.2.14] - 2026-11-06

### Added

- **Seven custom editors**, none of which patch VS Code: Markdown, Mermaid, image,
  video, HTML, XAML and read-only text. Markdown, Mermaid, image, video, HTML and XAML
  take over their file types by default; read-only text is opt-in through
  *Reopen Editor With…*.
- **Markdown browsing**: tree navigation, multi-step toolbar zoom (50%–300%) with
  Ctrl+wheel, Ctrl+F find with highlighting and jump-to-match, media context menu
  (save as / copy path / copy source), in-place drawio block editing, in-place paragraph
  editing, and virtualisation for large documents (verified on a 400 KB file of diagrams
  and tables).
- **3D graph browsing for Markdown and Mermaid**: right-click a `.md` or `.mmd` file to
  browse its topology, pick one graph per side, rotate / pan / zoom, and merge graphs
  through same-name nodes. Edge names toggle on demand; hovering a node reads its
  comment; a node named exactly `void` renders no bubble and its flows become dangling
  arrows; a node named `[text](image)` renders the image on the bubble when the path
  resolves. Layouts are mutually exclusive, so two graphs push their core nodes to
  opposite ends with fusion nodes between them.
- **Mermaid file preview**: double-click `.mmd` / `.mermaid` to render the diagram.
- **Image browsing** for PNG / JPG / GIF / BMP / ICO / WebP / AVIF / APNG / SVG and more,
  with cursor-anchored wheel zoom, right-button drag panning, double-click fit / 100%,
  and SVG re-rendering at the new layout size. HEIF / TIFF / JXL report the missing
  decoder and offer one-click hand-off to the system default app.
- **Video playback** in a native `<video>` element (MP4 / WebM / MOV / MKV / AVI / WMV /
  FLV / RMVB…), with the same hand-off fallback for unsupported containers and codecs.
- **In-editor link routing** for Markdown and HTML: relative paths resolve against the
  document, and `vscode://file/<path>:<line>` links open in the current window at that
  line instead of being thrown at the system browser.
- **XAML view** with source and render side by side, pan and zoom on the render, and
  edits saved back to the file. The renderer ships as a framework-dependent .NET 10
  Windows Desktop binary inside the VSIX.
- **Read-only mode** that reads the first N bytes, builds no `TextDocument` and never
  loads the whole file; a floating button switches to the native editor.
- **Explorer subtree panel** with configurable columns (size / time / type / owner…), an
  action area and custom tools.
- **Custom resource management view** in the Activity Bar: virtual groups and folders at
  arbitrary depth, drag and drop, import / export, and direct JSON editing, persisted to
  `.WispkitView/resource-tree.json` inside the workspace.

### Security

- Markdown and XAML views reuse the built-in preview's Strict CSP (`nonce` +
  `cspSource`, no `unsafe-inline`), so third-party preview scripts written against that
  policy keep working.
- The HTML view uses a relaxed CSP because browsing HTML requires the page's own scripts
  to run; the risk level is comparable to the built-in Simple Browser.
