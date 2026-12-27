---
type: Guide
title: Architecture
description: The layered architecture shared by the VS Code extension, the standalone local Web/CLI host and the DSH plugin, the responsibility of every module, one complete data flow, the host/webview split of 3D visualization and the key design trade-offs
tags: [architecture, vscode-extension, webview]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# Architecture

**English** | [中文](architecture.zh-CN.md) | [Español](architecture.es.md)

> This page reflects the finished `refactor/nodejs-spec` tree: `src/` top level holds only `application/`, `adapters/`, `composition/`, `ui/` and `main.ts`. The old root `*Provider.ts`, the old domain directories, the compatibility shims and `src/test` are gone. For the decision record and exception ledger see the internal [NodeJS refactor notes](nodejs-spec-refactor.zh-CN.md) (Chinese only).

## Layers

Wispkit is one core with three hosts. The VS Code extension and the standalone local Web/CLI tool are built from the same `src/` tree into two different CJS bundles; the DSH plugin host/client source lives in `src/adapters/inbound/dsh/`, its release package shell is `packages/wispkit-dsh/` (staged into `out/dsh-plugin/`), and it reuses the graph3d pure logic and front-end bundle but is not part of the VSIX.

```text
src/
  main.ts                         standalone entry: composes the runtime and calls the CLI adapter
  adapters/
    inbound/vscode/entry.ts       VS Code entry (14 physical lines: 4 comment lines + 8 code lines): delegates to composition/vscode.ts
    inbound/vscode/**             VS Code inbound adapters: 9 editors, panels, tree views, commands, settings
    inbound/cli/**                argument parser, help/version presenters, run loop and exit codes
    inbound/http/**               loopback HTTP server, router, auth / path-guard / Range middleware, view handlers
    inbound/dsh/**                DSH Host/Client source (Cordis plugin + browser client); staged into out/dsh-plugin/
    outbound/**                   VS Code, node:fs, node:child_process, system, storage probes, .NET renderer, clipboard
  application/
    <domain>/                     use cases, models, DTOs, ports and errors; no vscode, no Node built-ins, no npm packages
    shared/                       bytes, pathOps, system-terminal planning, media formats/parse, i18n tables
    standalone/                   view routing and root-guard use cases shared by the CLI and HTTP adapters
  composition/                    vscode.ts, standalone.ts, domains/* factories, container.ts, config.ts
  ui/                             browser-safe page builders and shell templates; no vscode, no Node built-ins, no npm packages
media/                            hand-written webview front ends, shared components, server-rendered pages' scripts and CSS (source only; esbuild bundles go to out/web/)
packages/wispkit-dsh/             release shell of the separate package wispkit-dsh (DSH / dsh-ide-code host); excluded from the VSIX
```

The layers and the direction that is allowed to point:

| Layer | Where | May depend on | Must not depend on |
|---|---|---|---|
| Application core | `src/application/**` | other application packages through their public `index.ts` (use-case layer only), `application/shared/**` | `vscode`, Node built-ins, any npm package, `adapters/`, `composition/`, `ui/` |
| UI page builders | `src/ui/**` | `application` public indexes and `application/shared/**` | `vscode` or `@types/vscode`, Node built-ins, npm packages, `adapters/`, `composition/` |
| Inbound adapters | `src/adapters/inbound/**` | `application` public indexes, `application/shared/**`, outbound ports' types | outbound implementations directly; `composition/` (sole exception: the thin VS Code `entry.ts`) |
| Outbound adapters | `src/adapters/outbound/**` | ports and DTOs declared by `application` | `composition/` |
| Composition and entries | `src/composition/**`, `src/main.ts`, `src/adapters/inbound/vscode/entry.ts` | every layer | nothing forbidden. These are the central cross-host assembly points: `composition` is the only cross-host composition root, but adapters may still `new` lightweight helpers they own internally and may reference same-direction adapters (the rule is direction, not a ban on every internal `new`) |

`npm run check:arch` (dependency-cruiser, `.dependency-cruiser.cjs`) scans the whole `src/` tree and fails on a violation or a cycle; the measured run is **0 violations, 227 modules, 686 dependencies**. The rules are mechanical, not a runtime sandbox: they complement the ESLint strict rules on `src/application/**` and `src/ui/**`, and the vitest layer below. See [NodeJS refactor notes](nodejs-spec-refactor.zh-CN.md) for the exception ledger (EX-01 through EX-06).

## Entry points and build formats

Source is ESM everywhere: `package.json` declares `"type": "module"`; `tsconfig.json` uses `module: NodeNext`, `moduleResolution: NodeNext`, `verbatimModuleSyntax: true`, `strict: true` and `noUncheckedIndexedAccess: true`; relative imports carry `.js`.

| Output | Built from | Format | Consumer |
|---|---|---|---|
| `out/extension.cjs` | `src/adapters/inbound/vscode/entry.ts` via esbuild | CJS, `platform: node`, `target: node18`, bundled, `external: ['vscode']`, no sourcemap | VS Code extension host; `package.json#main` points here |
| `out/wispkit.cjs` | `src/main.ts` via esbuild | CJS, `platform: node`, `target: node18`, **self-contained** (runtime dependencies `markdown-it`, `diff`, `mermaid` are bundled), shebang banner, no sourcemap | standalone `bin.wispkit` entry in Node |
| `out/**/*.js` | `tsc -p ./` | ESM | tests and Node hosts only; not shipped in the VSIX (`out/**/*.js` is ignored, `out/node/**` too) |
| `out/web/*.js` | 12 front-end entries via esbuild | IIFE, `platform: browser`, `target: es2020`; only `graph3d` is minified | `<script src>` inside the VS Code webviews and the standalone pages |
| `out/web/mermaid-lib.js` | copied from `node_modules/mermaid/dist/mermaid.min.js` | browser UMD library | the standalone `.mmd` page (`window.mermaid.render`) |

`npm run compile` runs both stages. The standalone page assets are served by the HTTP adapter from the `out/web` directory next to the bundle (`mediaRoot = path.join(__dirname, 'web')`).

## Application packages and their UI counterparts

| Domain | Application package (`src/application/…`) | UI / presentation (`src/ui/…` or `media/…`) | Notes |
|---|---|---|---|
| Markdown | `markdown/` — contributions aggregation, `RenderMarkdown` use case and renderer port | `ui/markdown/{page,theme,mermaid-theme}.ts`, `media/markdown.js` | VS Code renders through the `markdown.api.render` port; standalone renders through `markdown-it` in the HTTP handler and reuses the same front end |
| Mermaid | `graph3d/model/mermaid.ts` topology parser reused for status | `ui/mermaid/{page,status}.ts`, `media/mermaid.js` | the `.mmd` 2D preview in VS Code uses the host's built-in Mermaid preview script; standalone loads `mermaid-lib.js` |
| Images / video | `shared/media/formats.ts` only (format classification) | `ui/image/page.ts`, `ui/video/page.ts`, `media/image.js`, `media/video.js` | host-specific URL and message handling stays in adapters |
| HTML | none beyond shared link rewriting | `ui/html/page.ts` (CSP wrapper), `media/html.js` | relaxed CSP by design; link routing in `ui/shared/links/**` |
| XAML | `xaml/` — render use cases, output parser, renderer port, errors | `ui/xaml/{page,highlight}.ts`, `media/xaml.js` | actual renderer is the outbound `.NET` process; Windows-only in practice |
| Read-only text | `readonly/` — preview/truncation, associations, use cases, ports | `ui/readonly/{page,highlight}.ts`, `media/readonly.js` | VS Code adapter reads only the prefix through `FsTextPrefixReader`; the standalone prefix reader reads the file and then truncates the preview |
| Graph 3D | `graph3d/` — `model/{markdown-elements,ascii,mermaid,mermaid-file,merge,layout,selection,sources,types,text-layout,node-image}.ts`, use cases, node-image reader port | `ui/graph3d/page.ts`, `media/graph3d.js` | the same model and bundle are reused by the standalone server and by `wispkit-dsh` |
| Subtree | `subtree/` — `model/{columns,sort,config,explorer-commands,file-actions,drop,path,types,wispkit-view}.ts`, use cases, ports | `ui/subtree/{page,icon-theme}.ts`, `media/subtree.js` | VS Code host port wraps `workspace.fs`, terminals, tools and icon themes |
| Compare | `compare/` — defaults, transfer, DTO, use cases | `ui/compare/page.ts`, `media/compare.js` | VS Code adapter drives `vscode.diff` and commands; standalone serves `/api/diff` and two directory panes |
| Resource tree | `resource-tree/` — `model.ts`, `paths.ts`, `storage-core.ts`, `transfer.ts`, `folder-state-cache.ts`, use cases, ports | `ui/resource-tree/presentation.ts` | VS Code view is a native TreeView (no webview); standalone renders its own CRUD page |
| Storage | `storage/` — `ListStorage` use case, model, storage-probe port | none (TreeView in VS Code) | probes: outbound `storage/{windows,darwin,linux}-storage-probe.ts` |
| Shortcut / executable | `shell-link/` — model, policy, rewrite, ports, use cases; `executable/` — PE model, use cases | `ui/binary-view/{describe,page}.ts`, `media/binary.js` | parsing is portable; shortcut rewriting and real icons exist only on Windows |
| Standalone host | `standalone/` — view routing (`model.ts`), root guard, runtime ports, DTO/errors | `ui/standalone/{shell,theme}.ts`, `media/standalone.js` | shared by `adapters/inbound/cli/**` and `adapters/inbound/http/**` |
| Shared | `shared/{bytes,path-ops,system-terminal}.ts`, `shared/i18n/**`, `shared/media/{formats,parse}.ts` | `ui/webview/{csp,i18n}.ts`, `ui/shared/{html,links/target,links/rewrite}.ts` | smallest cross-domain primitives; `shared` may not depend on any business package |

## Adapters and composition

**Inbound, VS Code (`src/adapters/inbound/vscode/`):**

| File | Responsibility |
|---|---|
| `entry.ts` | 14 physical lines (4 comment lines + 8 code lines; still ≤ 30): type-only `vscode` import and delegation to `activateVscode` / `deactivateVscode`. No business logic |
| `markdown/markdown-editor-provider.ts`, `markdown/media-actions.ts` | `CustomEditorProvider` of the Markdown view; renders through the injected use case, handles render / save / media actions / drawio messages; host side of the media context menu |
| `mermaid/mermaid-editor-provider.ts` | `.mmd` / `.mermaid` custom text editor; hands the source to the built-in Mermaid preview script and routes source / 3D entries |
| `html/html-editor-provider.ts`, `image/image-editor-provider.ts`, `video/video-editor-provider.ts` | HTML wrapper with relaxed CSP and link router; image view (webview URI, decode-failure fallback, open external / copy path); video view (`<video>`, system-player fallback) |
| `xaml/xaml-editor-provider.ts`, `xaml/render-session.ts` | reads and writes the XAML source, invokes the renderer use case, returns the PNG and status |
| `readonly/{readonly-editor-provider,intercept,state,read-preview}.ts` | read-only editor provider, native-tab interceptor, global mode state and status bar, preview read path |
| `subtree/{subtree-panel,wispkit-view-command}.ts` | subtree webview panel (lazy reads, sorting, file operations, tools, terminal launches); `wispkitView.open` command |
| `graph3d/provider.ts` | 3D webviewPanel `wispkit.graph3d`: reads source, builds payload, refresh; re-opening the same URI only reveals the existing panel |
| `resource-tree/provider.ts` | `TreeDataProvider` + `TreeDragAndDropController` for `wispkit.resourceTree`; commands, listeners, atomic commits through the use case |
| `storage/storage-tree-provider.ts` | `wispkit.storage` TreeView fed by `ListStorage` |
| `binary-view/{binary-editor-provider,binary-presenter,commands,view-types}.ts` | `.lnk` / `.exe` property pages, save-shortcut flow (Windows), open policy, context commands |
| `commands/open-with.ts`, `config.ts` | `wispkit.openWith` command; reads and normalises every `wispkit.*` setting (whole object never sent to a webview) |
| `webview/{nonce,link-open}.ts`, `media/webview-host.ts` | CSP nonce, link-opening bridge, shared host helpers for media roots and clipboard paths |

**Outbound (`src/adapters/outbound/`):**

| Directory | Implementations |
|---|---|
| `vscode/` | `markdown-renderer.ts` (calls the hidden `markdown.api.render`), `binary-file-gateway.ts`, `subtree-file-system.ts`, `compare-file-system.ts`, `compare-vscode-io.ts`, `graph3d-node-image-reader.ts`, `icon-theme-source.ts`, `resource-tree-storage.ts`, `windows-explorer-drop.ts` |
| `xaml/` | `dotnet-xaml-renderer.ts` — spawns the `.NET` process `<renderer> render <in.xaml> <out.png> [--assembly <dll>]...` |
| `fs/`, `node-fs/`, `node-process/` | `text-prefix-reader.ts`; `NodeFileSystem`; `NodeProcessRunner` (standalone host) |
| `clipboard/` | `PowerShellClipboard` and its testable script builder |
| `storage/` | `windows-storage-probe.ts`, `darwin-storage-probe.ts`, `linux-storage-probe.ts` |
| `system/` | `node-path-ops.ts`, `system-open.ts`, `shell-link-open.ts`, `powershell-shortcut-writer.ts`, `system-terminal-launcher.ts`, `windows-file-icon-extractor.ts`, `resource-tree-node-runtime.ts` |

**Composition (`src/composition/`):**

- `vscode.ts` is the single VS Code composition root. `activateVscode(context)` fixes the UI locale from `vscode.env.language` first, builds the subtree and binary domains, creates the read-only mode, and pushes every disposable onto `context.subscriptions`: Markdown domain, Mermaid, XAML, image, video, HTML, read-only editor and interceptor, subtree panel and `wispkitView` command, graph 3D, resource tree, storage view, the shortcut and executable editors plus their commands, and `openWith`.
- `domains/*.ts` are per-domain factories (`markdown`, `html`, `image`, `video`, `xaml`, `readonly`, `graph3d`, `resource-tree`, `subtree`, `compare`, `binary`); they wire use cases to outbound ports and inbound providers. `composition` is the single cross-host assembly root; adapters still instantiate lightweight self-owned objects internally and may reference same-direction adapters (for example outbound system helpers), which is a controlled, checked direction rather than a claim that no adapter ever calls `new`.
- `standalone.ts` builds the `StandaloneRuntime` used by the CLI and HTTP adapters: `NodeFileSystem`, `NodeProcessRunner`, `openPathWithSystem`, `PowerShellClipboard`, `shortcutWriter: new PowerShellShortcutWriter()`, platform `pathOps`, `ResolveView`, `GuardPath`, `ListStorage`.
- `container.ts` picks the storage probe by platform; `config.ts` validates and freezes runtime configuration.
- `main.ts` (27 lines) creates the standalone runtime from the current working directory and process platform and maps `UsageError` to exit code 2, any unexpected error to 1.
- **Known runtime-binding exception (EX-07)**: the `resource-tree` application core keeps module-level injection points `setPathOps`, `setIdGenerator` and `setTempNameFactory`; `configureNodeResourceTreeRuntime(platform)` (called from `composition/domains/resource-tree.ts` and `compare.ts`) binds the Node implementations at startup. This is safe for the current single-host, single-process, single-platform runtimes, but two platforms or two differently configured instances in one Node process would overwrite each other's binding. It is recorded as a controlled residual risk in the internal [NodeJS refactor notes](nodejs-spec-refactor.zh-CN.md), not as eliminated.

## One complete data flow: opening a `.md` in VS Code

1. **VS Code decides who opens it**: `.md` matches the selector of `wispkit.markdown` in `package.json`, `priority: default`, so the host hands it to `MarkdownEditorProvider` from `adapters/inbound/vscode/markdown/`.
2. **The composition root already wired the domain**: `createMarkdownDomain(context)` built `RenderMarkdown` with `VsCodeMarkdownRenderer`; `adapters/inbound/vscode/config.ts` reads `wispkit.toc.*`, typography and the minimal front-end configuration on resolve.
3. **The host aggregates third-party contributions**: `application/markdown/contributions.ts` scans `contributes["markdown.previewScripts"]` / `["markdown.previewStyles"]` of every extension as flat dotted keys and merges each `extensionUri` into `localResourceRoots`.
4. **The host renders the body**: the `RenderMarkdown` use case calls its renderer port; `VsCodeMarkdownRenderer` executes the built-in `markdown.api.render` with a document object (`{ uri, getText }`), so third-party `markdownItPlugins` (mermaid, katex) apply.
5. **The host builds the page**: `ui/markdown/page.ts` assembles the HTML (injected nonce scripts, styles, CSP meta, initial body); `adapters/inbound/vscode/webview/nonce.ts` generates the random nonce.
6. **The webview loads**: `media/markdown.js` receives the body, builds the TOC tree (`media/shared/toc.js`), applies body zoom, wires Ctrl+F find, binds the media context menu and lightbox, and initialises panzoom.
7. **Third-party scripts re-render**: the front end dispatches `vscode.markdown.updateContent` on `window`; the built-in mermaid script draws `<div class="mermaid">` as SVG. The Mermaid theme select is persisted through host messages.
8. **User interaction → message back**: "Copy source" reports only `{ action: 'copyText', kind, index }`; the provider resolves the source through `application/shared/media/parse.ts` and writes the clipboard.
9. **Saving (edit mode)**: the front end sends the text; the host replaces the whole document through a `WorkspaceEdit`, landing on the normal undo stack.

The same `media/markdown.js` bundle also runs in the standalone host, but there the HTTP handler supplies the body HTML from `markdown-it` (with `html: false` and relative images rewritten to `/file`) and passes **empty** contribution lists — see the multi-host sections below for what that changes.

## The host/webview split of 3D visualization

The 3D panel is deliberately built as "the host only provides data, the front end only draws":

| Layer | Does | Does not |
|---|---|---|
| Host / application (`application/graph3d/**`, `ui/graph3d/page.ts`, `adapters/inbound/vscode/graph3d/provider.ts`) | reads the Markdown or Mermaid source; calls `extractElementsForSource` to get the graph elements (id, name, kind, language, start line, source, nodes, edges, groups, degradation notes); attaches node images through the reader port; serialises `{ fileName, filePath, elements }`, HTML-escapes it into `<meta id="wispkit-3d-data">` | does not touch three.js, does not lay out, does not build script strings |
| Webview (`media/graph3d.js`, `out/web/graph3d.js`) | reads the payload from `<meta>`; selects / merges left and right; calls the pure layout functions for coordinates; draws bubbles, text sprites, edges and arrows with three.js + OrbitControls | does not read files directly, does not access the `vscode` API |

The graph3d model imports neither `vscode` nor three nor the DOM, so the VS Code host, the standalone HTTP handler, the DSH host and the webview all share it, and it is unit-tested in plain Node with **vitest**. Diagram parsing, ASCII tree parsing, same-name merging, text layout and layout strategy live in `src/application/graph3d/model/`; the front end only handles selection, camera and drawing.

**Bundling three.js**: `media/graph3d.js` imports `* as THREE` and `OrbitControls`; esbuild bundles three.js, OrbitControls and the shared graph3d sources into `out/web/graph3d.js`. It is the only webview bundle with `minify: true`; the measured output is **856,982 bytes (about 837 KB)**. The other 8 webview bundles stay unminified. There is no CDN or network request at runtime. The standalone `.mmd` view additionally serves `out/web/mermaid-lib.js` (2,661,855 bytes, copied from the `mermaid` runtime dependency) to draw 2D Mermaid.

**CSP / nonce**: the page reuses the strict policy from `src/ui/webview/csp.ts` (the same policy as the built-in Markdown preview): `default-src 'none'`; `script-src 'nonce-<random>'` with no `unsafe-inline`; `style-src` / `img-src` / `font-src` allow the webview `cspSource`, `https:` and `data:` (styles also allow `'unsafe-inline'`). The `<script>` tag carries the same nonce and graph data lives only in an escaped `data-*` attribute. The standalone HTTP pages reuse this function and append `connect-src 'self'` for the fetch message bridge. The HTML view is the deliberate exception: its own relaxed CSP allows the page's inline and http(s) scripts (see [known limitations](limitations.md)).

**File structure**:

| Path | Responsibility |
|---|---|
| `src/application/graph3d/model/markdown-elements.ts` | extract graph elements from Markdown: fences / bare body trees, naming and de-duplication, `MAX_ELEMENTS` 200 |
| `src/application/graph3d/model/ascii.ts` | Unicode / ASCII tree parsing, `MAX_NODES` 600 |
| `src/application/graph3d/model/mermaid.ts` | Mermaid topology subset parser: 12 diagram kinds + generic line-chain fallback |
| `src/application/graph3d/model/mermaid-file.ts` | standalone `.mmd` / `.mermaid` files: one element per file, named after `title` then the file name |
| `src/application/graph3d/model/sources.ts` | dispatches Markdown multi-element vs Mermaid single-element parsing by extension |
| `src/application/graph3d/model/merge.ts` | same-name node merge of left and right elements, right-side id / group remap, edge de-duplication |
| `src/application/graph3d/model/layout.ts` | 3D layout: radial tree, SCC-collapsed layers, deterministic force-directed, compact layered, Louvain shell FR-3D, merged-graph mutex separation, sequence, quadrant, `void` dangling placeholders |
| `src/application/graph3d/model/selection.ts`, `text-layout.ts`, `node-image.ts` | selection restore after refresh; text sprite measurement / wrapping; node image payload |
| `src/application/graph3d/use-cases.ts`, `node-image-reader.ts` | `attachNodeImages` use case, reader port, public exports |
| `src/ui/graph3d/page.ts` | page skeleton, CSP, nonce, payload `<meta>` |
| `src/adapters/inbound/vscode/graph3d/provider.ts` | VS Code panel lifecycle, command registration, source reads, refresh messages |
| `src/adapters/outbound/vscode/graph3d-node-image-reader.ts` | VS Code file reads for node images |
| `media/graph3d.js` · `.css` | front-end interaction and styles |
| `out/web/graph3d.js` | esbuild output (including three.js) |

**One 3D data flow (VS Code)**:

1. The user right-clicks a `.md` / `.mmd` in the Explorer (or runs `wispkit.graph3d.open` from the command palette).
2. `registerGraph3d` (composition/domains/graph3d.ts) resolves the provider; the provider reads the source with `workspace.openTextDocument` and calls the application use case.
3. `extractElementsForSource` parses the text into graph elements; the page builder generates nonce / CSP / resource URIs and puts the payload into `<meta>`.
4. `media/graph3d.js` reads the payload and selects the first element on the left; the user may select a right element.
5. On every selection / merge / spacing change the front end calls the pure layout functions for node and edge coordinates, then has three.js rebuild the scene.
6. Clicking Refresh sends `wispkit.graph3d.refresh`; the host re-reads the file and replies with `wispkit.graph3d.elements`, or `wispkit.graph3d.error` on failure.

The standalone host and `wispkit-dsh` feed the same page skeleton and the same `out/web/graph3d.js` bundle; only the inbound adapter and the source-reading port differ.

## The layering of custom resource management

Resource management follows the same interaction model as drawcode's assembly tree: **`TreeDataProvider` + `TreeDragAndDropController`**, view-title / item-context commands, internal drags and drops from the Explorer. Only storage differs: drawcode keeps its tree in `workspaceState`, while Wispkit must let users edit it externally, export it, import it and reload it with Refresh, so it lives in a plain JSON file inside the workspace (`.WispkitView/resource-tree.json` by default).

| Layer | File | Depends on | Responsibility |
|---|---|---|---|
| Host / view | `adapters/inbound/vscode/resource-tree/provider.ts` | `vscode` | implements `TreeDataProvider` and `TreeDragAndDropController`; creates the `TreeView`; registers the `wispkit.resourceTree.*` commands; reloads on configuration / workspace changes; commits each change as one atomic write |
| Use cases and ports | `application/resource-tree/{use-cases,ports,dto,errors}.ts` | pure | operations consumed by the provider; wired by `composition/domains/resource-tree.ts` |
| Pure data layer | `application/resource-tree/model.ts` | nothing (imports neither `vscode` nor `fs`) | node types, parsing and sanitising, serialisation, add/remove/move/rename, cycle detection, id and node / depth caps |
| Path layer | `application/resource-tree/paths.ts` | path operations abstraction | stored path ↔ absolute path: workspace placeholders, absolute paths outside the workspace, case normalisation |
| Pure storage logic | `application/resource-tree/storage-core.ts` | path operations abstraction | configuration resolution and invalid-value diagnostics, UTF-8 BOM decoding, temporary sibling paths, atomic writes |
| Storage host adapter | `adapters/outbound/vscode/resource-tree-storage.ts` | `vscode` | maps the resolution to a `vscode.Uri` (preserving remote / virtual workspace schemes), `workspace.fs` reads and writes plus atomic writes |
| Import / export | `application/resource-tree/transfer.ts` | model | `planImport`: reject invalid files, summarise repair warnings, build the replacement confirmation text |
| Folder-state cache | `application/resource-tree/folder-state-cache.ts` | path operations abstraction | `directory` / `file` / `missing` cache with 30 s TTL, LRU cap (2000), in-flight dedupe and a concurrency-limited stat queue (8) |
| Presentation contract | `ui/resource-tree/presentation.ts` | types only | folder state (including `unknown` before the async check returns), description / tooltip text, click command |

**One resource-tree data flow**:

1. `registerResourceTree` creates the `TreeView` and the provider, registering commands, the configuration listener and the workspace-folder listener.
2. Start / refresh: `currentStorageResolution()` resolves `wispkit.resourceTree.file` with the pure storage-core resolver (default: the first workspace's `.WispkitView/resource-tree.json`) → `readStore` calls `stat` first; a missing file yields an empty tree, while a directory / permission error / invalid JSON yields an `error`.
3. `model.parseStoreJson` parses and sanitises: unknown types, folders without `path`, duplicate ids and over-limit / too-deep nodes all become `warnings`; when there is an `error` the current tree is not replaced and nothing is written.
4. The `TreeView` pulls `getChildren`; presentation functions decide each item's state, description and click command. Folder states are prefetched asynchronously with `workspace.fs.stat` and cached; `getTreeItem` only reads the cache, so it never blocks on synchronous disk IO.
5. Add / remove / move / drag: the provider calls the pure model functions to obtain a **new immutable store** (the old one is untouched), then commits through `serializeStore` → atomic write (temporary sibling file + `rename`) → on success swaps the in-memory tree and calls `fire()`; on failure the in-memory tree keeps the old value.
6. Import: `planImport` decides whether the file can be imported and produces warning / confirmation text; only after confirmation does the command layer replace the store. Export reuses `serializeStore`.
7. External edits: there is no file watcher, so the user clicks Refresh and steps 2–4 run again; changing `wispkit.resourceTree.file` and workspace-folder changes also trigger a reload.

The standalone host keeps its own resource tree at `<root>/.wispkit/resource-tree.json` and reuses `application/resource-tree/model.ts` for CRUD, import and export; it does not reuse the VS Code TreeView, placeholders or drag-and-drop.

**Why not `workspaceState`?** The requirement is "externally editable, exportable, importable, reloadable with Refresh". `workspaceState` is private extension storage that users cannot see or edit; a plain JSON file in the workspace turns all of that into ordinary file operations while keeping drawcode's tree interaction. The price is having to handle concurrent edits, broken files and atomic writes ourselves (see [known limitations](limitations.md)).

## The localisation layer

Three properties make localisation cheap here, and one makes it easy to get wrong.

**The message key is the Simplified Chinese source string.** `src/application/shared/i18n/messages/` holds eight domain files (`common`, `subtree`, `subtreeHost`, `compare`, `graph3d`, `media`, `resources`, `binary`), each exporting an `EN` and an `ES` table typed `as const`. `src/application/shared/i18n/index.ts` merges them and exposes `t(key, params)`, used by the application, the pages and the web views alike; Chinese needs no table because the key already is the Chinese text. The merged tables hold **958 keys each** (measured on the compiled `out/application/shared/i18n/messages/index.js`; English and Spanish key sets identical). A missing translation degrades to readable Chinese instead of a blank label or raw key.

**The host injects, the front end carries nothing.** `src/ui/webview/i18n.ts` serialises the active language's table into a `<meta id="wispkit-i18n">` tag in every page; `media/shared/i18n.js` reads it once at load and exposes `t()` to the front-end bundles. One bundle serves all three languages; switching languages needs a window reload because the language is fixed at activation (`setLocale(vscode.env.language)` in `composition/vscode.ts`).

**The manifest surface is a separate mechanism.** Command titles and setting descriptions go through `package.nls.json` / `package.nls.zh-cn.json` / `package.nls.es.json` (92 keys each), the only surface the host reads before activation. Neither mechanism can replace the other, so a new command touches both.

**What makes it easy to get wrong** is that both mechanisms fail silently. A string that was never extracted, or extracted but never translated, compiles, lints and passes behavioural tests; the gap only appears on a user's screen. That is why `tests/unit/regression/i18n/localizationCoverage.test.ts` scans the source for `t(` call sites and fails when a key is missing from either table, and why the same file compares the key sets of the three manifest bundles. `tests/unit/regression/package/explorerCommandsLabels.test.ts` guards the adjacent failure: a contributed command whose title cannot be resolved must not degrade into a bare key, or into several entries that all read `Open`.

## Multi-host architecture

### VS Code extension (the original host)

`out/extension.cjs` is the only runtime artefact VS Code loads (`package.json#main`; the package contributes 9 custom editors, 2 views, commands, menus and 19 settings). It carries the full feature set and all VS Code ecosystem integrations. Its real-machine history (VS Code 1.137.0 on Windows) predates the refactor; the refactored bundle was only checked by loading it in Node with a `vscode` stub and by inspecting the VSIX structure. See the verification boundary in [known limitations](limitations.md).

### Standalone local Web / CLI host (`out/wispkit.cjs`)

`src/main.ts` → `adapters/inbound/cli/run.ts` → `adapters/inbound/http/server.ts`. `bin` in `package.json` maps `wispkit` to `out/wispkit.cjs`; the bundle is self-contained, so it needs only Node and the `media/` directory.

| Command | Behaviour |
|---|---|
| `wispkit open <file> [--view <kind>]` | starts the loopback server with the file's directory as root, prints the URL and opens the default browser at `/view?path=…[&view=…]`; `--view` overrides extension routing |
| `wispkit web [--root <dir>] [--port <n>] [--host <h>] [--open] [--token <t>]` | serves the shell for a root directory (default cwd), random port by default (`0`), token random unless supplied, browser opened only with `--open` |
| `wispkit serve <file\|dir> [--view <kind>]` | alias of `open` (opens the stand-alone shell on the target) |
| `wispkit --help` / `-h`, `--version` / `-V` | help / `wispkit 0.2.20`, exit 0 |

Views accepted by `--view`: `markdown`, `mermaid`, `image`, `video`, `html`, `xaml`, `readonly`, `binary`, `graph3d`, `subtree`, `compare`, `storage`. Without an explicit valid view, a directory opens `subtree` and a file is routed by extension (`.md`/`.markdown` → Markdown, `.mmd`/`.mermaid` → Mermaid, `.html`/`.htm` → HTML, `.xaml`/`.xaml.cs` → XAML, `.lnk`/`.exe` → binary property page, known videos → video, known images → image, everything else → read-only text). Exit codes: 0 success, 2 argument error, 3 configuration error (e.g. inaccessible root), 4 startup failure, 130 interrupted (SIGINT/SIGTERM). Unknown `--view` values are ignored by the routing use case and fall back to extension routing.

**Security model** (all requests except none — every route, including `/` and assets, passes the same check):

- **Loopback only.** The host defaults to `127.0.0.1`; `--host` accepts only `127.0.0.1`, `localhost` or `[::1]` (every other value is a usage error). No TLS.
- **Session token.** A random 32-byte hex token is generated unless `wispkit web --token` supplies one. It is accepted from the `wispkit_token` cookie, the `x-wispkit-token` header, or the `token` query parameter. The shell response sets `wispkit_token=<token>; Path=/; HttpOnly; SameSite=Strict`; the printed URL carries the query token. Missing or mismatched token → HTTP 403.
- **Host / Origin / Sec-Fetch-Site.** The `Host` header must name a loopback host; when `Origin` is present its host must equal `Host`; `Sec-Fetch-Site: cross-site` is rejected. This blocks DNS-rebinding and cross-site requests from other browser origins.
- **Realpath whitelist on every path the server touches.** Reads are `realpath`-resolved and must be inside the root; writes resolve the parent directory and check the same boundary; symlinks escaping the root are rejected and violations surface as HTTP 403 from the path guard. This covers `/view`, `graph3d.refresh`'s `filePath`, `saveText` / `newFile` / `newFolder` parents, `rename` sources, every `wispkit.subtree.fileAction` source and target (`delete`, `rename`, `moveTo`, `drop`, `cut`, `copy`, `paste`, `open`, `openInSystemExplorer`), compare sources and targets, and the `systemTerminal` folder. `openExternal` and `copyPathToClipboard` also validate local filesystem paths against the root (non-local `openExternal` targets are limited to `http(s)`, `mailto`, `tel`, `vscode`, `vscode-insiders`); paths stored in the in-memory clipboard are already canonical allowed paths and are re-checked when pasted. Rename, `newFile` and `newFolder` names reject empty names, `.` / `..`, absolute paths, `/`, `\` and NUL.
- **Static assets.** `/assets/*` is read only under the configured `mediaRoot`; `..` traversal is rejected, unknown files return 404. There is no arbitrary file read through assets.
- **CSP and output escaping.** Markdown, read-only, XAML, graph3d, subtree, compare and the shell use the strict nonce policy (plus `connect-src 'self'`); image and video keep their own `img-src` / `media-src` policies. The Mermaid 2D page uses strict nonce with inline style only, escapes the page title with `escapeHtml` and serialises the diagram source and file path with `jsonForScript`, so a title or source containing `</script>` cannot break out of the inline script. The HTML view deliberately uses the relaxed policy, is served same-origin and has no iframe sandbox: **open only trusted HTML, and never give the session token to untrusted content**. Even there, the actions and tools it can ask the server for remain confined to the root whitelist described above.
- **Request body cap.** JSON bodies read by `readJsonBody` (`POST /api/message`, `POST /api/resource-tree`) are limited to **2 MiB**; exceeding the cap aborts reading and returns HTTP 413 `请求体过大` instead of buffering without bound.
- **Subtree tool execution is disabled in the standalone host.** `wispkit.subtree.tool` always returns `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`. The standalone host reads no tools file, expands no `${path}` / `${folder}` template and launches no custom tool process; custom tools remain a VS Code-only capability, configured there via `wispkit.subtree.tools`; standalone subtree file CRUD, system terminal and system open remain available, while VS Code terminal execution modes do not apply to the standalone host. Related server-side write protections: the `.wispkit` directory is reserved for the server (the resource-tree store lives there), so user file actions targeting `.wispkit` are rejected with `不能写入 .wispkit 保留目录`; writes refuse symbolic-link targets (`拒绝写入符号链接`), and `newFile` / `newFolder` refuse already-existing targets. The JSON request-body cap of **2 MiB** with HTTP 413 `请求体过大` remains in place.

**Routes** (`adapters/inbound/http/router.ts`):

| Method and path | Purpose |
|---|---|
| `GET /` or `/index.html` | server-rendered shell (`ui/standalone/shell.ts`): sidebar capability switcher, recent files in `localStorage`, `/api/tree` file tree; sets the HttpOnly token cookie |
| `GET /view?path=<p>[&view=<kind>]` | resolves `p` through the `realpath` root whitelist first (outside / missing → error response), then renders the page for the resolved view kind |
| `GET /file?path=<p>` | serves file bytes with MIME type; supports single-range `Range: bytes=…` → 206 + `Content-Range`, invalid range → 416, otherwise 200 + `Accept-Ranges: bytes` |
| `GET /dir/?p=<dir>&r=<rel>` | serves files relative to a directory; used as `<base>` for the HTML view so relative CSS / JS / images resolve inside the root |
| `GET /assets/*` | static JS / CSS from `out/web/` |
| `GET /api/tree?path=<dir>` | one directory level for the shell tree (directories first, name-sorted) |
| `GET /api/diff?left=<a>&right=<b>` | line-level unified diff of two root-confined text files through the `diff` package (3 context lines) |
| `GET /api/resource-tree`, `POST /api/resource-tree` | read / mutate the standalone resource tree stored at `<root>/.wispkit/resource-tree.json`; POST actions: `export`, `import` (`replace` / `merge`), `addGroup`, `addFolder`, `rename`, `remove`, `move`, `moveUp`, `moveDown` |
| `POST /api/message` | message bridge for the browser pages, JSON body, returns JSON |

The browser pages run inside the standalone server, not inside a VS Code webview. `handlers/view.ts` injects a small `acquireVsCodeApi` shim whose `postMessage(msg)` does `fetch('/api/message', { method: 'POST', body: JSON.stringify(Object.assign({ path: <page URL path param> }, msg)) })`; `getState` / `setState` are no-ops. The shared front-end bundles therefore run unchanged. Messages actually handled by `handlers/message.ts`: `wispkit.save` / `wispkit.saveText` (write file text within root), `wispkit.media.openExternal`, `wispkit.media.copyPath`, `wispkit.media` with `action: 'copyPath'`, `wispkit.openLink` (external or file targets opened through the system opener), `wispkit.binary.openSystem`, `wispkit.binary.save`, `wispkit.subtree.read|sort|open|systemTerminal|tool|fileAction`, `wispkit.compare.read|open|copyPath|fileAction`, and `wispkit.graph3d.refresh`. Anything else returns `{ ok: false, message: '未知消息…' }`. `wispkit.binary.save` (`saveShortcut`) first rejects non-Windows with `{ type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' }`; on Windows it resolves the `.lnk` through the read-path `realpath` root whitelist, reads and parses the existing shortcut, diffs only the submitted fields (`targetPath`, `arguments`, `workingDirectory`, `description`), and calls `shortcutWriter.rewrite` only when something changed (no change → `info` "没有需要保存的改动。"; success → `ok` "已保存，属性已刷新。"). Icon, hotkey and untouched fields are preserved because the writer rewrites only changed fields through the Windows scripting host. Round-4 note: the bridge is injected at the top of `<head>` (after the charset meta, before any page script or user CSP meta); an explicit `msg.path` wins and the page URL path is only the default; a reply may be an array (root + level when compare changes root) and the bridge dispatches each item; compare adds `wispkit.compare.navigate` / `.up` / `.refresh`, and reading a child directory does not overwrite the pane root.

`wispkit.graph3d.refresh` resolves `filePath` through the same root whitelist before reading. `wispkit.subtree.systemTerminal` validates the folder through the root whitelist before planning the platform launch command. All subtree file operations share the `realpath` / root checks and entry-name validation described under the security model; the tool message is refused outright in the standalone host (custom tools are VS Code-only). User file writes into the server-reserved `.wispkit` directory are rejected, symbolic-link write targets are refused, and `newFile` / `newFolder` refuse existing targets.

`handlers/view.ts` renders the pages from the shared `ui/` builders: Markdown (`markdown-it` with `html: false`, `linkify: true`, relative image sources rewritten to `/file`), Mermaid 2D (inline page loading `/assets/mermaid-lib.js`, render / source / open-3D buttons), image, video, HTML, XAML, read-only text (adapter reads the file then truncates the preview to 64 KB / 800 lines), binary property page, graph3d, subtree, compare and storage.

### DSH plugin host (`packages/wispkit-dsh/`, package `wispkit-dsh`)

`wispkit-dsh` is an independent package (`name: wispkit-dsh`, `version: 0.1.0`, `type: module`): Host/Client source in `src/adapters/inbound/dsh/`, release shell in `packages/wispkit-dsh/`, staged build in `out/dsh-plugin/`. It is not part of the root VSIX (excluded by `.vscodeignore`) and is a host for DSH through the `dsh-ide-code` extension API v2 (`ideCode` service); it is not a VS Code extension.

| Part | File | Responsibility |
|---|---|---|
| Host half | `src/adapters/inbound/dsh/index.js`, `host/graph3d.js` | Cordis plugin injecting `webServer`; registers same-origin routes under `/wispkit` |
| Host pure bundle | `out/dsh-plugin/host/pure.js` | esbuild ESM bundle of the reusable Wispkit graph3d logic (`graphSourceKind`, `extractElementsForSource`, `attachNodeImages`, `renderGraph3dPage`, i18n locale setters, nonce generator) built from `out/node/application/…`, `out/node/ui/…`, `out/node/adapters/…` |
| Client half | `src/adapters/inbound/dsh/client/index.js` → `client.js` | shared React; `inject: ['ideCode']`; registers tool, command, sidebar panel and menu; wraps in `window.__ModuleLoader__.load` |
| Media | `out/dsh-plugin/media/graph3d.{js,css}` | copied from Wispkit `out/web/graph3d.js` and `media/graph3d.css` |
| Build | `packages/wispkit-dsh/scripts/build.mjs` | produces the three outputs above; reuses the root `node_modules` esbuild, no separate install |
| Self-test / probes | `tests/dsh/selftest.mjs`, `tests/dsh/probes/verify*.mjs`, `tests/artifacts/acceptance/dsh/legacy-verify/`, `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | self-test 23/23 (adds outside-root root rejection and symlink-escape rejection for `/wispkit/api/list?root`); recorded real DSH evidence: `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` 16/16, `tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json` 16/16 (upstream `dsh-ide-code` API probe). `tests/artifacts/acceptance/dsh/legacy-verify/` and `tests/artifacts/acceptance/dsh/legacy-verify-v2/` are gitignored but kept on disk as local artefacts (see [build and verify](build-and-verify.md)) |

Host routes (all read-only):

| Route | Behaviour |
|---|---|
| `/wispkit/asset/<name>` | serves only the whitelisted `graph3d.js` / `graph3d.css`; any other name → 404 |
| `/wispkit/page?file=<path>&theme=<dark\|light>` | renders the graph3d page for one source file; passes the theme class and the page CSP `default-src 'none'; script-src 'self' 'nonce-…'; img-src 'self' data:` |
| `/wispkit/api/health` | `{ ok: true, name: 'wispkit-dsh', roots }` |
| `/wispkit/api/parse?file=<path>` | parses one allowed source file into graph elements |
| `/wispkit/api/list[?root=<dir>]` | lists allowed `.md` / `.markdown` / `.mmd` / `.mermaid` files under the roots (depth and count limited); when `root` is supplied it is `realpath`-validated inside the allowed roots first (outside → 403, missing → 404, not a directory → 400), and symlink / junction escapes are skipped |

Security boundary: every path is `realpath`-resolved and must fall inside an allowed root; roots come from the `WISPKIT_ROOTS` environment variable (semicolon-separated, `WISPKIT_ROOT` accepted as fallback) or, when unset, the plugin's own bundled `demo/` directory. Enumeration canonicalises each root and must reject a `root` outside the allowed roots; it also refuses symlink / junction escapes that resolve outside. Only the four source extensions and images referenced relatively by those sources are readable; the routes never write. No arbitrary path read is exposed. The plugin does not persist state.

Client registrations (apiVersion 2): `registerTool({ id: 'wispkit.graph3d', … })` renders the read-only 3D tool page; `registerCommand({ id: 'wispkit.openGraph3d', … })` opens that tool; `registerSidebarPanel({ id: 'wispkit.panel', … })` lists allowed files and opens a clicked file in the 3D tool; `registerMenu({ id: 'wispkit.openGraph3d.menu', location: 'explorerEntry', … })` adds "Open with Wispkit 3D graph" to the file-tree context menu. All registrations are wrapped in `ctx.effect`, so Cordis disposes them with the plugin. The panel receives a path relative to the workspace; the client joins `root + path` and the Host still validates it against `WISPKIT_ROOTS` (outside → 403, and the tool page keeps a manual path input).

### Host capability matrix (implementation and verification status)

Legend: **complete / basic** = implemented and exercised by the stated evidence; **partial** = only the listed subset exists; **not implemented** = this host does not register or handle it; **not retested** = historical real-machine evidence exists but the refactored build was not exercised in a real host. Evidence abbreviations: *unit* = vitest (**144 test files / 1,647 cases**, all passing; includes the 19 security contract cases in `tests/contract/http/security.test.ts`, the 5 `.lnk` save cases in `binary-save.test.ts` and the rest of the contract suite); *E2E* = `npm run test:e2e` (standalone local Web + system Edge headless, 11 stages / 6 screenshots; subtree asserts real row data `rows > 0`, resource tree asserts the full addGroup → rename → export → import → remove round-trip and that the removed/imported node is gone from the next export, theme asserts a real `emulateMedia({ colorScheme: 'dark' })` response; `/favicon.ico` is fulfilled with 204 to avoid browser favicon noise, the script logs the list of any 404 response URLs — none in this run — and asserts that every non-favicon console / page error is 0); *real DSH* = `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (isolated DSH profile + Edge; v2 summary 16/16, self-test 23/23, upstream editable-document probe 16/16). The VS Code column is pre-refactor historical real-machine evidence and does not become "retested" because of this update.

> **Fourth-round note (2026-12-26)**: in the VS Code column below, the "not retested" wording means the deep interaction was not retested item by item; the fourth round ran `tools/acceptance/vscode-gui.mjs` in real 1.151.1 / 1.137.0 / 1.71.2 GUIs, opening all 9 custom editors and both views and verifying readonly mode (21/21 steps each), so opening/rendering is retested. Visible-Edge standalone (22/22) and visible-DSH (25/25) evidence is in [Build and verify](build-and-verify.md).

| Capability | VS Code | Standalone local Web / CLI | DSH plugin (`wispkit-dsh`) |
|---|---|---|---|
| Markdown | full feature set (historical real-machine evidence); **open/render retested in round 4; deep interactions not retested** after refactor in a real VS Code host | basic: `markdown-it` body + shared front end, TOC / toolbar / zoom / theme; edit-save through `/api/message` verified by E2E using a direct POST; no `markdown.api.render`, no third-party preview scripts / styles, no drawio, no Mermaid-in-Markdown rendering (contributions are empty) | **not implemented** (only the 3D tool; no Markdown preview) |
| Mermaid 2D | `.mmd` view delegates to the installed/built-in Mermaid preview extension; **open/render retested in round 4; deep interactions not retested** | basic: dedicated `.mmd` page with bundled `mermaid-lib.js`, render / source / open-3D buttons; E2E only asserts the library loaded, not that an SVG was drawn | **not implemented** |
| Images | full: zoom / pan, context menu, save-as / fallback (historical) | basic: shared image view with zoom / pan over `/file`; E2E verifies the image decodes; context menu only copy path / open external; "save as" is not handled | **not implemented** |
| Video | full `<video>` view + system-player fallback (historical) | basic: shared video view over `/file` with Range (206/416 verified by contract tests); actual playback UI not covered by E2E | **not implemented** |
| HTML | relaxed-CSP wrapper + `vscode://` routing (historical) | basic: relaxed-CSP wrapper served same-origin, `<base>` on `/dir/`, relative assets via `/dir`; no iframe sandbox, no `vscode://` routing; not covered by the E2E happy path; **open only trusted HTML and never expose the session token to untrusted content** — server-side file actions remain inside the root whitelist, and custom tool execution is disabled in the standalone host | **not implemented** |
| XAML | full render via .NET WPF renderer on Windows (historical); static snapshot | basic: Windows with `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` found (cwd-relative) renders a real PNG via the .NET renderer; non-Windows or missing renderer → source + error reason; temp files under `<root>/.wispkit/xaml-render` | **not implemented** |
| Read-only text | global mode, associations, truncating prefix reader, unlock (historical) | basic: dedicated read-only page, adapter reads the file then truncates the preview to 64 KB / 800 lines; no global mode / associations / unlock to native editor | **not implemented** |
| `.lnk` / `.exe` property pages | parse + property pages; `.lnk` rewrite on Windows only; open policy (historical) | parse + property pages for both; system open; **`.lnk` rewrite implemented on Windows only** through the same `PowerShellShortcutWriter` / `diffShortcutEdits`, with the `.lnk` path checked by the read `realpath` root whitelist; non-Windows returns a clear `只有 Windows 能改写快捷方式。` error. Unit: 5 cases in `tests/unit/adapters/inbound/http/binary-save.test.ts` (non-Windows error, outside-root rejection, malformed bytes, Windows success passing the target-path edit to the writer, no-change `info` without calling the writer); Windows real-machine smoke changed a temporary `.lnk` TargetPath from `notepad` to `calc` and read it back. Not exercised by the browser E2E; non-Windows refusal is unit-tested only | **not implemented / not registered** |
| Subtree | full panel: configurable columns, icon theme, custom tools, drag / drop incl. system Explorer, terminals (historical) | basic: fixed columns (name / size / type / mtime), directory reading, sorting, new file/folder, rename, copy/cut/paste, delete, move, open with system; all `wispkit.subtree.fileAction` source/target paths are `realpath` + root checked and entry names reject separators / `..` / absolute paths / NUL; writes refuse symbolic-link targets; the `.wispkit` server-reserved directory is rejected for user file actions (`不能写入 .wispkit 保留目录`); `newFile`/`newFolder` refuse existing targets; the `systemTerminal` folder is root checked. **Custom tool execution is disabled in the standalone host**: `wispkit.subtree.tool` always returns `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`; no tools file is read, no `${path}`/`${folder}` expansion and no tool process is launched. No tool-config UI, no icon theme, no drag-out. E2E asserts real subtree rows (`rows > 0`) | **not implemented** |
| Custom resource management / storage | full TreeView CRUD, drag/drop, placeholders, atomic JSON in `.WispkitView/`, storage TreeView incl. mounts (historical) | basic: resource tree CRUD + import/export to `<root>/.wispkit/resource-tree.json` via `/api/resource-tree` (UI page; E2E asserts the full addGroup → rename → export → import → remove round-trip); storage page lists local devices / mount points read-only (no mount/unmount); fixed columns; no placeholders, drag/drop or external-edit watching | **not implemented** |
| Compare | full comparePanel with VS Code diff / commands (open/render retested in round 4; deep interactions not retested) | basic: two-pane directory browsing (left = given directory, right = allow-listed root `realRoot`); shared sorting / file actions; `navigate/up/refresh` implemented (round 4); `/api/diff` returns unified diff of two files (contract-tested); no VS Code diff editor; the fourth-round visible Edge acceptance covers the panes and typed-path navigation | **not implemented** |
| 3D graph browsing | full `wispkit.graph3d` panel (historical real-machine evidence); **open/render retested in round 4; deep interactions not retested** | complete: shared graph3d page + folded three.js bundle via `--view graph3d` or a `.md`/`.mmd` file; E2E sees the canvas created | **complete for the 3D tool only, verified on a real isolated DSH + Edge**: WebGL canvas, layout data (`__wispkitGraph3dSelftest`), apiVersion 2 capabilities, sidebar panel file list → click opens 3D, `executeCommand('wispkit.openGraph3d')` opens the tool; plugin self-test 23/23 |
| Commands / menus / NLS | VS Code contributions + manifest NLS + t() tables | own shell with capability switcher; pages reuse the bundled i18n meta; no manifest NLS needed | DSH registrations (tool / command / panel / menu); UI text follows the shared Wispkit i18n tables; the fourth-round visible DSH acceptance used the real keyboard to execute the command-palette command and the real context menu to open the 3D tool (25/25); Electron native shortcuts (no Electron host in the web form), installation outside the isolated profile and other DSH builds remain unverified |
| VS Code-only ecosystem integrations | present by definition: default / option editor takeover, `editorAssociations`, `markdown.previewScripts/Styles`, `markdownItPlugins`, contributed commands / menus, `workspace.fs`, `vscode://` links, drag-out to the system Explorer, save-as / drawio host actions | **not available** (not implemented; out of scope for the standalone host) | **not available**; only what the DSH `ideCode` API offers |

Upstream `dsh-ide-code` API v2 features such as `editableDocument` are not a Wispkit capability: the editable-document flow (revision r1 → r2, `dirty=true`, close confirmation, disk sentinel unchanged) was verified with a separate probe plugin (`tests/dsh/fixtures/v2-editable-probe`) against the same isolated DSH, and is documented by the `dsh-ide-code` repository. `wispkit-dsh` itself registers no editable document.

## Design reasons

**Why `CustomEditorProvider` instead of a `webviewPanel`?** Because the extension has to **take over the open handler** — double-clicking `.md` must land in this view. A `webviewPanel` can only be created by a command and cannot win the open handler (Simple Browser is exactly that shape, which is why it cannot be taken over).

**Why does the media context menu report only "index + kind"?** Resource URLs inside a webview are `vscode-webview://` and **cannot be reverse-mapped to a real file path**. Since the front end cannot get the path, it reports only the position, and the host fetches the path and the source from the original text. Images additionally cross-check with `alt`, so an off-by-one index can still be recovered.

**Why go through the hidden `markdown.api.render` command?** Implementing Markdown rendering ourselves would drop third-party `markdownItPlugins` (mermaid and katex depend entirely on it). Using the built-in command means reusing the official pipeline, at the price of depending on an undocumented command. The standalone host makes the opposite trade: `markdown-it` gives a self-contained preview without the VS Code ecosystem, at the price of losing every contributed extension.

**Why does read-only mode not create a `TextDocument`?** The goal is precisely "save the load cost". Only `CustomEditorProvider` + reading the file head directly can avoid pulling the whole file into memory; the price is losing the official syntax colouring, which is why `ui/readonly/highlight.ts` implements a generic highlighter instead. The standalone adapter reused the truncation logic but its current port reads the file before truncating, so that claim is not made for the standalone host.

**Why keep pure logic in files that do not import `vscode`?** To make it testable and reusable across hosts. `src` now holds 216 TypeScript files and 32,349 lines (`application` 100 files / 16,768 lines; `adapters` 74 / 10,933; `composition` 15 / 1,065; `ui` 26 / 3,555). The suite is 144 test files and 1,647 cases run by vitest in plain Node without starting VS Code, which is only possible when parsing, formatting, sorting, highlighting and layout are decoupled from `vscode`. That same decoupling is what let the standalone HTTP host and `wispkit-dsh` reuse the graph3d model and page builders without copying them.

**Why does 3D not reuse Mermaid's renderer?** Mermaid outputs 2D SVG, which cannot be turned directly into a rotatable 3D scene; 3D needs the topology (who connects to whom), not the styling. Wispkit parses only the topology and lays it out itself, trading visual parity with Mermaid themes for offline operation, zero CDN and a unit-testable layout (see [known limitations](limitations.md)). The standalone host offers both: `mermaid-lib.js` for 2D and the three.js bundle for 3D.

## Scale

| Item | Value |
|---|---|
| Application core | `src/application` — 100 TS files, 16,768 lines |
| Adapters | `src/adapters` — 74 TS files, 10,933 lines |
| Composition | `src/composition` — 15 TS files, 1,065 lines |
| UI page builders | `src/ui` — 26 TS files, 3,555 lines |
| Whole source tree | `src` — 216 TS files, 32,349 lines (line counts measured by newline count on 2026-12-26) |
| Front end | 22 hand-written JS files under `media` (11,291 lines, including `shared/`), 12 esbuild webview outputs in `out/web/`, plus the copied `mermaid-lib.js` |
| Tests | 144 test files / 1,647 cases (`tests/unit/regression` 72, `tests/unit/application` 30, `tests/unit/adapters` 28, `tests/unit/ui` 7, `tests/unit/composition` 2, `tests/contract` 5) |
| Native tool shipped with the extension | `tools/xaml-render` (.NET, framework-dependent) |
| Separate DSH plugin | `packages/wispkit-dsh/` (release shell) + `src/adapters/inbound/dsh/` (host/client source) — staged into `out/dsh-plugin/`; not part of the VSIX |
