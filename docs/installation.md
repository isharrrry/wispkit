---
type: Guide
title: Installation and deployment
description: How to build, install, verify, upgrade and remove the three Wispkit deliverables (VS Code extension, standalone CLI, DSH plugin)
tags: [installation, deployment, packaging, cli, vsix, dsh]
status: stable
---

# Installation and deployment

**English** | [中文](installation.zh-CN.md) | [Español](installation.es.md)

> Back to the [repository README](../README.md) · [Documentation index](index.md)

Wispkit ships three deliverables from one repository. They share the same core, but each is installed independently:

| Deliverable | Release artifact | For | One-line install |
|---|---|---|---|
| VS Code extension | `dist/wispkit-<version>.vsix` | VS Code `^1.71.0` | `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| Standalone local Web/CLI | `dist/wispkit-cli-<version>.tgz` | Node `^22.22.2 \|\| ^24.15.0 \|\| >=26` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz` |
| DSH plugin `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | DSH + `dsh-ide-code` API v2 (our `feat/extension-api` fork; see below) | `dsh plugin --profile web add <path>\dist\wispkit-dsh-0.1.0.tgz` |

The VS Code extension is also published on the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) as `harrrry.wispkit`.

## Requirements

| Component | Requirement | Notes |
|---|---|---|
| VS Code | `^1.71.0` | Real GUI acceptance passed on Windows 1.151.1, 1.137.0 and 1.71.2 (21/21 steps each) |
| Node.js / npm | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` | Needed to build, test and run `npm install -g` for the CLI. The CLI bundle itself is self-contained |
| .NET | .NET 10 Windows Desktop runtime | Only for the XAML view's renderer; the other eight editors have no native dependency |
| DSH | DSH CLI + `dsh-ide-code` exposing `ideCode` API v2 | Required only for the `wispkit-dsh` plugin; verified with DSH 0.3.0-rc.5 and `dsh-ide-code` 1.19.2 (`feat/extension-api`). The unified fork adds `registerEditableDocument`'s optional `auto` flag (summaries include `auto`), `openDocument(path, { providerId })` and `openTextDocument(path, { line?, column? })` (`Promise<boolean>`; converts a clean editable tab to a normal text tab and returns `false` on a dirty editable tab). Upstream `selftest-extensions2` passes 142 checks; capability keys are unchanged |

Windows is the developed and fully verified platform. Linux/macOS adapters are covered by injected-IO unit/contract tests but were not run on real Linux/macOS hosts; see [Known limitations](limitations.md).

## Build the release artifacts

From a clean checkout:

```powershell
npm ci
npm run compile          # out/node, out/web, out/extension.cjs, out/wispkit.cjs, out/dsh-plugin, out/wispkit-cli
npm run package:all      # compile + VSIX + DSH tarball + CLI tarball → dist/
```

`npm run package:all` is a convenience alias for `npm run compile && npm run package && npm run package:dsh && npm run package:cli`. After it finishes, `dist/` contains exactly three files:

| File | Files inside | Size (this version) |
|---|---|---|
| `wispkit-0.2.20.vsix` | 77 (extension manifest, `out/`, `out/web/`, docs, XAML renderer) | about 2.99 MB |
| `wispkit-cli-0.2.20.tgz` | 28 (`wispkit.cjs` + 25 files under `web/` + manifest + README) | about 1.5 MB |
| `wispkit-dsh-0.1.0.tgz` | 34 (host `core.js` + `pure.js`, client, all `media/` assets, `demo/`, manifest, README) | about 1.5 MB |

To build a single artifact, run `npm run package` (VSIX), `npm run package:cli` or `npm run package:dsh`. Run `npm run verify` to execute the automated gate suite (the same gates CI runs) and write its logs to `tests/artifacts/acceptance/after/`.

## Install the VS Code extension

**From the Marketplace:**

```bash
code --install-extension harrrry.wispkit
```

**From a local VSIX** (after `npm run package`):

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
code --list-extensions | Select-String wispkit    # verify: prints harrrry.wispkit
```

Reload the VS Code window after installing or upgrading. Then open a `.md`, `.mmd`, `.png`, `.mp4`, `.html`, `.xaml`, `.txt` (with *Reopen Editor With… → Wispkit Read-Only Text*), `.lnk` or `.exe`, or open the Wispkit icon in the Activity Bar for the custom resource tree and storage view.

- **Upgrade**: install the new VSIX with `--force` (or let the Marketplace update), then reload the window.
- **Uninstall**: `code --uninstall-extension harrrry.wispkit`.
- **Manifest version**: the release built above is `0.2.20`; substitute your built version if you bumped `package.json`.

## Install the standalone local Web/CLI

The CLI is a self-contained CommonJS bundle plus a `web/` runtime directory; it needs no repository checkout and no `node_modules` at runtime.

**Global install from the tarball:**

```powershell
npm install -g .\dist\wispkit-cli-0.2.20.tgz
wispkit --version        # wispkit 0.2.20
wispkit --help
```

Or install from a downloaded GitHub Release asset:

```powershell
npm install -g .\wispkit-cli-0.2.20.tgz
```

**Try it without installing globally** (staged copy inside the repo):

```powershell
npm run build:cli
node .\out\wispkit-cli\wispkit.cjs --help
```

**Usage:**

```powershell
wispkit open .\README.zh-CN.md          # start the local server and open this file in the browser
wispkit web --root . --port 0 --open    # browse a directory tree (random loopback port)
wispkit serve .\docs\architecture.md    # alias of open
```

- `--view` selects the view kind: `markdown | mermaid | image | video | html | xaml | readonly | binary | graph3d | subtree | compare | storage`.
- `--root` confines every file read/write and system-open call (`realpath` + root whitelist); `--host` accepts only loopback addresses; every request needs the session token (printed in the URL, or supplied with `--token`).
- Keep `wispkit.cjs` and `web/` together — the bundle resolves its assets from `web/` next to itself.
- **Upgrade**: run `npm install -g .\dist\wispkit-cli-<new-version>.tgz` again.
- **Uninstall**: `npm uninstall -g wispkit-cli`.

## Install the DSH plugin (`wispkit-dsh`)

The plugin is no longer 3D-only: through the `ideCode` API v2 of `dsh-ide-code` it registers 10 editable-document providers: 8 default-opening format providers (`wispkit.markdown`, `wispkit.mermaid`, `wispkit.image`, `wispkit.video`, `wispkit.html` in a sandboxed iframe, `wispkit.xaml`, `wispkit.shellLink`, `wispkit.executable`), `wispkit.readonlyAuto` (auto fallback for non-format files after the `wispkit.toggleReadOnly` global read-only toggle; off by default) and explicit-only `wispkit.text` (10 registered), 3 tools (`wispkit.graph3d`, `wispkit.subtree`, `wispkit.compare`), the `Wispkit 资源管理` sidebar panel (自定义资源管理 / 存储器 tabs), the in-panel `Wispkit 设置` modal opened from the resource manager gear or `wispkit.settings.open` (internal link opening on by default, global read-only toggle, Mermaid theme, delete confirmation, allowed roots), and Explorer/tab context menus and commands aligned with the VS Code ids. Markdown/HTML relative and `vscode://file/...` links open inside the IDE by default; Markdown renders fenced Mermaid blocks with the bundled library, pages follow DSH theme/locale, and the system terminal uses the shared launcher. The Host mounts the shared standalone HTTP router under `/wispkit`; allowed roots are the DSH workspace registry plus `WISPKIT_ROOTS` (falling back to the bundled `demo/`). It requires our `dsh-ide-code` fork with the `feat/extension-api` API additions (`auto`, `openDocument(path, { providerId, line, column })`, `openTextDocument`, tool `theme`); a stock `dsh-ide-code` without them still gets the 3 tools, resource panel and 3D/`.lnk`/`.exe` menus; feature detection skips only the editable providers/commands/menus.

```powershell
npm run compile          # builds out/node, out/web, out/dsh-plugin (host/core.js, host/pure.js, client.js, media/, demo/)
npm run package:dsh      # → dist/wispkit-dsh-0.1.0.tgz

# Isolated DSH home so the live profile is never touched
$env:DSH_HOME = "$env:TEMP\dsh-wispkit-home"
dsh plugin --profile web add <path-to-dsh-ide-code>          # fork with the ideCode v2 API additions
dsh plugin --profile web add <Wispkit repo>\dist\wispkit-dsh-0.1.0.tgz

$env:WISPKIT_ROOTS = "<Wispkit repo>\tests\dsh\fixtures"
dsh --profile web --host 127.0.0.1 --port 3101 --no-open
```

Open the URL printed by `dsh` and enter the IDE: Markdown/Mermaid/image/video/HTML/XAML/`.lnk`/`.exe` files open with Wispkit by default, `note.txt` stays in the DSH text editor, and the Activity Bar shows `Wispkit 资源管理` with the resource tree and storage tabs. Explorer/tab context menus offer 3D 可视化浏览, 用 Wispkit 打开, 用 DSH 文本编辑器打开, 用 Wispkit 只读打开, 浏览子树, 添加到自定义资源管理 and the `.lnk`/`.exe` actions. See [`packages/wispkit-dsh/README.md`](../packages/wispkit-dsh/README.md) for routes, security boundaries and the upgrade/uninstall notes.

- **Self-test**: `npm run test:dsh` → `24 passed, 0 failed`.
- **Visible acceptance (optional, Windows)**: `node tools/acceptance/dsh-visible.mjs` → **56/56 steps** in an isolated `DSH_HOME` + temp `USERPROFILE` + visible Edge + UIA.
- **Uninstall**: `dsh plugin --profile web remove wispkit-dsh`.

## Verify an installation

| Host | Command | Expected |
|---|---|---|
| Package contents | `node tools/acceptance/check-package.mjs` | VSIX entries, 34-file DSH tarball and 28-file CLI tarball checked; `package-check: OK` |
| CLI installation | `node tools/acceptance/check-cli-install.mjs` | Installs the tarball into a temporary npm prefix, runs `wispkit --version` / `--help`, starts `wispkit web`, checks the tokenized shell returns 200 and the untokenized URL returns 403 |
| VS Code | `code --list-extensions`; reload, open a `.md` file | `harrrry.wispkit` listed; Wispkit Markdown editor open; extension host reports no activation error |
| DSH | `npm run test:dsh`; open DSH and check the Wispkit panel | 24/24 self-test; `Wispkit 资源管理` panel shows tabs `自定义资源管理` and `存储器`; `.md` / `.mmd` / image / video / HTML / XAML / `.lnk` / `.exe` open with Wispkit by default while `note.txt` stays in the DSH text editor; optional `node tools/acceptance/dsh-visible.mjs` is 56/56 |
| Full automated gates | `npm run verify` | compile, typecheck, lint, check:arch, vitest, e2e, docs-check, DSH self-test, layout, package, package:dsh, package:cli, package-check and cli-install all pass |

Real-host evidence (real VS Code 1.151.1 / 1.137.0 / 1.71.2 GUI, visible Edge for the standalone host, isolated visible DSH with Windows UIA) is generated locally under `tests/artifacts/acceptance/real-host/` and documented with commands, screenshots and limitations in [Build and verify](build-and-verify.md#real-host-acceptance-toolsacceptance-fourth-round). The `tests/artifacts/` tree is gitignored by design and is not part of any release artifact.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `wispkit : command not found` / `不是内部或外部命令` | The npm global prefix is not on `PATH`. Check `npm config get prefix`, add its bin directory (Windows: the prefix directory containing `wispkit.cmd`; POSIX: `<prefix>/bin`) to `PATH`, or invoke the generated `wispkit.cmd` / `wispkit` directly. Open a new terminal after installing |
| `wispkit.ps1 cannot be loaded` (PowerShell) | Use `wispkit.cmd` in PowerShell or `wispkit` in cmd/Git Bash; this is the standard npm shim behaviour |
| `code` is not recognised | In VS Code run *Shell Command: Install 'code' command in PATH*, or call `"C:\Program Files\Microsoft VS Code\bin\code.cmd"` with the same arguments |
| VS Code refuses the VSIX as incompatible | Wispkit requires VS Code `^1.71.0`; check `code --version`. `--force` overrides only the version check, not a broken installation |
| XAML view shows source only | The XAML renderer needs Windows and the .NET 10 Windows Desktop runtime; on other platforms or without the runtime the documented source fallback is shown |
| `.lnk` save says it is only supported on Windows | `.lnk` rewriting uses the Windows scripting host; non-Windows hosts return a clear error by design |
| DSH command palette/panel does not show Wispkit | `dsh-ide-code` with `ideCode` API v2 must be installed in the same profile; check `dsh plugin --profile web list` (or the profile's package.json) and the DSH log. If tools/panel appear but files do not open with Wispkit by default, the installed `dsh-ide-code` lacks our fork's API additions (`auto`, `openDocument`, `openTextDocument`) — install the `feat/extension-api` fork build |
| Local Web page returns 403 | The session token is missing or wrong. Open the full URL printed by `wispkit web` / `wispkit open` (it includes `?token=…`) or pass `--token` consistently |
| `npm run package:dsh`/`package:cli` cannot find `dist` | The scripts create `dist/` automatically; if you run `npm pack` manually, create it first |

## What is and is not verified

- Verified in this repository: building all three artifacts (`npm run package:all`), package content checks (VSIX 77 files / 2.99 MB, CLI 28 files / about 1.5 MB, DSH 38 files / about 1.6 MB), CLI global install into a clean temporary npm prefix (with version/help and a live local Web request), real VS Code GUI activation on 1.151.1 / 1.137.0 / 1.71.2, visible-Edge standalone acceptance (23/23) and isolated visible DSH acceptance (56/56) on Windows.
- Not verified here: publishing to the VS Code Marketplace / npm registry from this repository, installing the DSH plugin outside an isolated profile, other DSH versions or the Electron desktop shell, and real Linux/macOS hosts. See [Known limitations](limitations.md).
