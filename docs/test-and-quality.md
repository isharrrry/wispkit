---
type: Guide
title: Test and quality constraints
description: Quality objectives that are not negotiable, the levels of testing and their blind spots, what counts as evidence, the merge gate, recorded measurements, defect grading and residual risk
tags: [test, quality, verification, defects, risk]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-09T10:20:00+08:00 }
---

# Test and quality constraints

**English** | [中文](test-and-quality.zh-CN.md) | [Español](test-and-quality.es.md)

> How this extension is judged good enough: the objectives that cannot be traded away, what each
> level of testing can see, which evidence is accepted, when a change may merge, how numbers are
> recorded, and where the risk that is knowingly carried sits.

## Status of this document

This file is the quality half of the contract. [`requirements.md`](requirements.md) states what must
be true; this file states how that is proven and what counts as passing. If the two disagree, the
requirement wins and this file is wrong.

## 1. Scope and division of labour

| Document | Answers |
| :--- | :--- |
| [`requirements.md`](requirements.md) | What the extension must do, by requirement number, and what it does not promise |
| [`build-and-verify.md`](build-and-verify.md) | Which commands exist, what each one does, the test layout and the packaging steps |
| [`limitations.md`](limitations.md) | What cannot be done, and what has never been verified |
| **this file** | How the work is proven, when it may merge, and how evidence is recorded |

Commands are documented in `build-and-verify.md` and only referenced here. Repeating them in two
places is how a document starts lying about a command that changed.

## 2. Quality objectives and hard constraints

| # | Objective | Enforced by |
| :--- | :--- | :--- |
| **QO-1** | **Never modify VS Code itself.** No file outside this repository is patched, and no behaviour depends on a patch. | Nine `CustomEditorProvider` registrations and contributed views only; the VS Code deliverable is a VSIX containing this extension. The standalone CLI/Web bundle also ships in that VSIX; `packages/wispkit-dsh/` is a separate release package (source in `src/adapters/inbound/dsh/`) |
| **QO-2** | **Strict content security outside the documented HTML exception.** Nothing in a Markdown / XAML / read-only / 3D / subtree / compare / shell page may load a remote resource or run inline script that is not nonced; the HTML view and the standalone HTML page deliberately use the relaxed policy because browsing HTML requires the page's own scripts. | The Strict CSP of each such page, asserted in page tests; the standalone HTTP layer applies the same strict policy plus `connect-src 'self'`. The HTML exception is recorded in §10 / limitations |
| **QO-3** | **Read-only means not loaded in VS Code.** The VS Code read-only mode reads a byte budget and creates no text document. The standalone read-only page only promises a truncated preview: its current port reads the file and then truncates. | Truncation and no-document assertions in the VS Code unit tests; the standalone reader is not claimed to be prefix-IO |
| **QO-4** | **The VS Code bundle adds no third-party runtime package; the standalone bundle inlines its declared runtime dependencies.** The VS Code host layer is plain TypeScript on the bundled Node. The standalone CLI/Web tool declares `markdown-it`, `diff` and `mermaid` as runtime dependencies and bundles them into `out/wispkit.cjs`; the only native prerequisite is the .NET runtime the XAML view needs. | The dependency list in the manifest; `out/extension.cjs` keeps only `vscode` external; the three runtime packages are self-contained in `out/wispkit.cjs` |
| **QO-5** | **Platform floor is a contract.** Nothing may use an API newer than the declared `engines.vscode` floor. | Compilation against the floor's type definitions; a newer API fails to compile |
| **QO-6** | **Honest labels.** Anything unverified is written down as unverified. | The residual list in §10, `limitations.md`, and the Known limitations in the README |

A change that buys a feature by spending any of these is rejected regardless of how green the suite
is.

## 3. Test levels and what each one can see

| Level | Exercises | Can prove | Cannot see |
| :--- | :--- | :--- | :--- |
| **T1 — Pure logic / unit** | Logic and adapters through **vitest 3.2.4** in plain Node (jsdom for the front-end-facing cases). Anything touching the editor API is kept behind an adapter / port so the rest can be tested without an instance; fake `vscode` objects live in `tests/helpers`. | HTML generation, CSP text, tree building, link resolution, configuration parsing, formatting, highlighting, application use cases, HTTP routing/auth/path guard, storage parsers | Real VS Code rendering; whether the CSP actually blocks anything; whether a third-party script runs; real Chromium layout |
| **T2 — Front-end output** | The generated webview pages inspected as data | That a page contains the elements, nonces and attributes it should | Whether the browser does anything sensible with them |
| **T3 — Real-machine probe** | A temporary self-test extension inside a real VS Code window, with a configurable wait and page-level injections | Real rendering, whether the CSP lets things through, whether contributed scripts actually run, gesture and layout behaviour | Anything the probe does not instrument; it is not run on every change |
| **T4 — Sample replay** | The `demo/R<n>-*` fixtures opened by hand or by probe | That a documented scenario still behaves as documented | Scenarios with no fixture |
| **T5 — Consistency** | Cross-language and link checks over the documentation set | That the three language versions stay equivalent and that no link dangles | Whether the content is true |
| **T6 — CI** | A clean checkout on one runner | That the gate is reproducible from scratch | Platform behaviour on runners that are not used |
| **T7 — Standalone browser E2E** | `out/wispkit.cjs web` on a loopback random port plus real system Edge (headless) controlled by `playwright-core` | Real browser rendering of the listed standalone stages: shell, file tree, Markdown body/toolbar, API-level save, image decode (`naturalWidth > 0`), read-only text, 3D canvas created, Mermaid library loaded, **subtree table rendered with real rows (`rows > 0`)**, **resource-tree full `addGroup → rename → export → import → remove` via `/api/resource-tree`** (and the following export no longer contains the imported node), and a **real `emulateMedia({ colorScheme: 'dark' })` theme response**. `/favicon.ico` is fulfilled with HTTP 204 by a Playwright route; the script logs the list of any 404 response URLs (none in this run) and asserts that every non-favicon console / page error is 0 | VS Code webviews; video playback UI, HTML happy path, XAML, binary pages, compare UI, the `.lnk` save form, system terminal, storage device list; custom tool execution is disabled in the standalone host; security attacks (path escape, reserved-directory and symlink writes, body limit, Mermaid injection) are tested at the contract level rather than through this browser suite; anything not asserted by the 11 stages |

The decisive blind spot: **T1 runs in Node / jsdom, which neither enforces CSP nor loads third-party
scripts.** Any claim about security policy or contributed scripts must therefore reach T3 (or a
dedicated test of the standalone HTTP boundary), or be labelled unverified. T7 proves real-browser
behaviour only for the stages it asserts; it is not a security-policy test. This is the single most
important boundary in the whole table.

## 4. What counts as evidence

| Accepted | Why |
| :--- | :--- |
| An assertion about what happened after an interaction | It goes red when the behaviour is wrong |
| A probe result quoted with its measured numbers | It can be re-run and reproduced |
| A rejection assertion for an invalid configuration | It goes red the moment the parser starts accepting it |
| A count printed by the runner, quoted verbatim | It is recomputable |

| Rejected | Why |
| :--- | :--- |
| "The rule exists" / "the style was written" | This repository has already paid for this lesson once |
| A screenshot instead of an assertion | Not repeatable, not diffable |
| "The command exited 0" without the counted line | The exit code does not carry the number that matters |
| A number copied from an older document | That is a memory, not a measurement |

The rejected row at the top of the second table is not hypothetical. An assertion that a style rule
had been written into the page passed while the rendering bug it was meant to catch went straight
through. The rule that replaced it: **assert what the scene did, not what the file says**. Every new
test is reviewed against that sentence.

## 5. Sufficiency

1. Every requirement in `requirements.md` reaches at least one level in §3, and the coverage is named
   in §7.
2. Every claim about a webview — rendering, content security, contributed scripts, gestures — is
   either exercised at T3 (VS Code) / T7 (the listed standalone stages) or registered in §10 / the
   limitations page as unverified. A T1 result alone never suffices.
3. Every documented scenario has a `demo/R<n>-*` fixture it can be replayed against, or is marked as
   having none.
4. Every parser of external input (configuration files, tool placeholders, JSON on disk) has a
   rejection case in addition to its happy path.
5. The number of cases the runner reports equals the number of cases designed. A skipped or silently
   dropped case is not a pass.

Coverage percentage is not a sufficiency criterion here. It cannot distinguish a test that asserts a
result from a test that merely executed a line, and that distinction is exactly the one this
repository has been burned by.

## 6. Environment

| Item | Requirement | Note |
| :--- | :--- | :--- |
| Node.js | The range accepted by the test stack, lowest supported version pinned in CI | The floor is set by the DOM implementation used in the tests, not by the extension itself |
| VS Code | The declared `engines.vscode` floor | Measured on a newer version during real-machine verification; both are recorded in `build-and-verify.md` |
| .NET | **10 Windows Desktop runtime**, XAML view only | Framework-dependent renderer; the other eight views need nothing native |
| CI runner | Windows, on purpose | Several test contracts assert Windows path semantics, so a POSIX runner fails them even though the extension itself is cross-platform |
| Gate order | Install, lint, typecheck, check:arch, compile, test — fixed | Lint / typecheck / check:arch run before test because the test command compiles again; a failure discovered afterwards would be reported as a test failure |
| Browser (E2E only) | System Microsoft Edge + `playwright-core` headless | Not part of CI or of the main gate; `npm run test:e2e` was run manually on Windows in this pass |

`build-and-verify.md` owns the exact versions and command bodies. This table records only what the
quality argument depends on.

## 7. Traceability

Requirement numbers live in `requirements.md`; the sample directories are the replayable evidence.
This table maps by name so that numbers do not have to be copied into a second document.

| Capability | Requirement | Levels | Replayable evidence |
| :--- | :--- | :--- | :--- |
| Contributed preview scripts run under the strict policy | R1 | T1, T2, T3 | `demo/R1-injection` |
| Table of contents navigation and follow-highlight | R2 | T1, T2, T4 | `demo/R2-toc` |
| Mermaid zoom and pan | R3 | T1, T3, T4 | `demo/R3-mermaid` |
| Image wheel zoom and right-drag pan | R4 | T1, T3, T4 | `demo/R4-image` |
| Internal link and line-number routing | R5 | T1, T2, T4 | `demo/R5-jump` |
| XAML side-by-side render and write-back | R6 | T1, T3 | `demo/R6-xaml` (first generation), `demo/R12-xaml` (second generation) |
| 3D graph browsing | R8 | T1, T2, T3 | `demo/R8-graph3d` |
| Custom resource management | R9 | T1, T2, T3 | `demo/R9-resource-tree` |
| Global read-only mode | R10 | T1, T2 | `demo/R10-readonly` |
| Subtree panel | R11 | T1, T2 | `demo/R11-subtree` |
| Standalone Mermaid file view | R13 | T1, T2, T4 | `demo/R8-graph3d/04-standalone.mmd` |
| Video playback inside the editor | R14 | T1, T3 | real-window probe; no fixture directory |
| In-place paragraph editing in the Markdown view | R15 | T1, T3 | real-window probe; no fixture directory |
| In-document find in the Markdown view | R16 | T1, T2, T3 | real-window probe; no fixture directory |
| Body zoom in the Markdown view | R17 | T1, T3 | real-window probe; no fixture directory |
| Localised extension surface and pages | R18 | T1, T5 | the manifest bundles and `src/application/shared/i18n/messages`; `localizationCoverage.test.ts` |
| Content security policy | cross-cutting | T1, T2, T3 | asserted in the page tests; verified on a real window |
| Documentation equivalence | cross-cutting | T5 | this documentation set |
| Standalone local Web / CLI host (post-refactor, outside the `R` numbering) | — | T1, T2, T7 | `tests/contract/http/router.test.ts`, `tests/unit/adapters/inbound/{cli,http}/**`, `tests/unit/application/standalone/**`, `tests/e2e/standalone.e2e.mjs` + `tests/e2e/artifacts/`; capability matrix in [Architecture](architecture.md#host-capability-matrix-implementation-and-verification-status) |
| DSH plugin `wispkit-dsh` — shared standalone routes / editable docs / tools / resource panel (separate package, outside the `R` numbering) | — | T1 self-test + isolated visible DSH acceptance + Host contract | `tests/dsh/selftest.mjs` (24/24), `tools/acceptance/dsh-visible.mjs` (56/56 steps; `tests/artifacts/acceptance/real-host/dsh-visible/`), `tests/contract/http/dsh-host.test.ts` (17 cases); legacy `tests/artifacts/acceptance/dsh/legacy-verify-v2/` (16/16, upstream editable probe 16/16) kept as history; not in the VSIX |

Two numbering exceptions are deliberate and must survive any rewrite of this table: **`R7` is retired
and appears nowhere** — it was vacated rather than reassigned when the capability it had been
allocated to split in two — and **`R12` is not a capability of its own**; it names the
second-generation fixture set for `R6` and therefore belongs in the evidence column, not in a row.

Reverse traceability is the same table read upwards: a test that cannot name the capability it
protects does not belong in the suite.

## 8. Entry and exit criteria

**Entry.** Dependencies installed from the committed lockfile. vitest transpiles and runs the
TypeScript test sources directly, so `npm test` always tests the current sources; the compile inside
it still regenerates the webview bundles and both CJS entry bundles, which is what the E2E, self-test
and packaging evidence relies on.

**Exit.** Every step, in this order, no short-circuit:

| Step | What it is | Passes when |
| :--- | :--- | :--- |
| 1 | Install from the lockfile | It completes without changing the lockfile |
| 2 | Lint | Exit zero |
| 3 | Typecheck | `npm run typecheck` exits zero: both `tsc --noEmit` (src) and `tsc -p tsconfig.tests.json` (tests) pass |
| 4 | Architecture check | `depcruise src` exits zero with no violation or cycle |
| 5 | Compile | Both stages succeed; 12 webview bundles, `out/extension.cjs`, `out/wispkit.cjs` and `out/web/mermaid-lib.js` are produced |
| 6 | Test | Zero failures, and the reported case total matches §9 |

`npm run test:e2e`, `node tests/dsh/selftest.mjs` and `node tools/docs-check.mjs` are
recorded checks outside the six-step CI gate. `npm run typecheck:tests` is the standalone alias of
the tests half of step 3 and also exits 0; test type errors are no longer a side channel but fail
the main gate.

**No conditional passing.** A failing gate is reported as failed with the step and the counted line.
There is no retry-until-green step, and a known-unstable test is a defect in §10.

## 9. Records

Recording rules:

1. A number must be recomputable from a written command on a written environment. Otherwise it is
   removed rather than qualified.
2. A record carries the date, the runtime version and the counted output line.
3. When a number changes, the document that owns it changes in the same change.

Recorded **2026-12-28** on Windows, Node **v24.24.0**, npm **11.21.3**, package version **0.2.20**
(parity round: DSH mounted the shared standalone router under `/wispkit`, standalone complements, unified `.WispkitView` resource-tree path; counts re-measured in this working tree):

| Measurement | Command | Result |
| :--- | :--- | :--- |
| Lint | `npm run lint` | Exit 0: **0 errors, 6 warnings** (`curly`, in tests) |
| Typecheck | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.tests.json`) | Exit 0, 0 errors in both `src/**` and `tests/**` |
| Test typings | `npm run typecheck:tests` (`tsc -p tsconfig.tests.json`) | Exit 0; test typings remain part of `npm run typecheck` |
| Architecture | `npm run check:arch` | Exit 0: `✔ no dependency violations found (231 modules, 705 dependencies cruised)` |
| Cases | `npm test` / `npx vitest run --reporter=json` | **1,680 passing**, 0 failing, **146 test files passed of 146**; JSON assertions 1,680 passed / 0 failed |
| Test files | Counted in `tests/**/*.test.ts` | **146 test files** (140 unit + 6 contract) |
| Test mix | Same JSON report by directory | application 30 / 192; adapters 29 / 180; ui 7 / 32; composition 2 / 10; regression 72 / 1,202; contract 6 / 64 |
| Platform | — | Windows, local development machine (the CI runner is Node 24.24.0; this pass ran on Node 24.24.0) |
| VSIX contents | `npm run package` → `dist/wispkit-0.2.20.vsix` | **77 archive files, 2.99 MB** (`DONE Packaged: … (77 files, 2.99 MB)`); `out/` holds 27 files: `extension.cjs`, `wispkit.cjs` and 25 browser/static files under `out/web/`; `docs/` 33, `tools/` 5, `resources/` 1; `packages/`, `media/`, `tests/`, `src/` and `tsconfig.tests.json` are excluded |
| CLI / DSH packages | `node tools/acceptance/check-package.mjs` | `wispkit-cli-0.2.20.tgz` **28 files / about 1.5 MB** (`wispkit.cjs` + 25 files under `web/` + manifest + README); `wispkit-dsh-0.1.0.tgz` **38 files / about 1.6 MB** (`host/core.js`, `host/pure.js`, `client.js`, all `media/` assets, `demo/`, `xaml-render/`, manifest, README); `dist/` holds exactly three artifacts; `check-cli-install.mjs` verifies temp-prefix global install, `--version`/`--help` and the `wispkit web` shell/auth smoke |
| Interface message keys | Counted on compiled `out/node/application/shared/i18n/messages/index.js` | **958 keys in EN and 958 in ES**, identical key sets; manifest bundles 92 keys each |
| Standalone E2E | `npm run test:e2e` | Exit 0, `E2E 全部通过 ✓`, 11 stages, 6 screenshots refreshed; output includes `404 URL 列表: (无)` and `控制台非 favicon 错误数: 0` — `/favicon.ico` is fulfilled with 204, any 404 response URL would be logged (none here), and every non-favicon console/page error is asserted to be 0; subtree real rows (`rows > 0`), resource-tree full round-trip and `emulateMedia` theme response are asserted |
| Standalone security hardening + parity | `npm test` (`tests/contract/http/security.test.ts`, 21 cases; `tests/contract/http/dsh-host.test.ts`, 17 cases; `message-extras.test.ts`, 9 cases) + source review of `router.ts` / `handlers/message.ts` / `handlers/view.ts` / `ui/standalone/shell.ts` | 21 security contract cases: `delete` absolute/`../` escape rejected with file intact; `rename` names with `../` or absolute path rejected; `moveTo` / `drop` / `cut` / `copy` outside-root sources rejected; system open outside root rejected; a `tools.json` written under the root plus a `label`/`command` request is still refused with nothing executed; `saveText` through a root-internal file symlink pointing outside is rejected; `newFile` with a symlink target is rejected; `saveText` / `newFile` into reserved `.wispkit` are rejected; `.WispkitView` write attempts are rejected; a `.WispkitView` or `.wispkit` junction/symlink is refused for resource-tree and XAML temp writes (`safe-dir.ts`, 403 / `UnsafePath`) without creating outside files; reserved dirs/files are refused as `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` sources; `newFile` / `newFolder` create `root/dir1` and `root/dir1/child` inside the root; an outside-root directory is rejected; `/view` outside root is rejected; an in-root image loads while an outside-root image is rejected; `</script>` and `<img>` are escaped on the Mermaid page. Parity: multi-root allow-list (`resolveAllowedPath` / `resolveAllowedParentPath`); writes refuse `.wispkit` **and `.WispkitView`**; DSH Host mount under `/wispkit` with session auth, non-GET same-origin checks, workspaceRegistry + env roots, `demo/` fallback, `/wispkit`-prefixed assets/bridge/theme, `requestSource`, `saveText` reserved-dir refusal, `.WispkitView/resource-tree.json` with `root` selection, `wispkit-view` manifest, `.lnk` target root confinement; `message-extras` (9 cases) covers requestSource, renderXaml failure shape, `.WispkitView` write refusal, multi-root allow-list, binary.openTarget non-lnk refusal and `basePath=/wispkit`; `markdown-render` (9 cases) covers `data-line` injection, Mermaid fence containers and `<basePath>/file` rewriting; `message-extras` also covers `wispkit.resolveLink` and `runtime.systemTerminal`, and `dsh-host` covers the inline HTML link bridge, DSH locale/theme and Mermaid script tagging. No tools configuration is read and no tool process is launched in standalone/DSH. Not a formal external security audit; browser E2E / visible acceptance do not launch attacks |
| Standalone `.lnk` save | `npm test` (`tests/unit/adapters/inbound/http/binary-save.test.ts`, 5 cases) + Windows real-machine smoke | Unit: non-Windows clear error (`只有 Windows`), outside-root rejection, malformed bytes, Windows success where `ShortcutWriter` receives the target-path edit, and no-change `info` without calling the writer. Windows smoke: a temporary `.lnk` TargetPath changed from `notepad` to `calc` and read back successfully. Reuses `PowerShellShortcutWriter` / `diffShortcutEdits`; the path goes through the root `realpath` whitelist. Not exercised by the browser E2E |
| DSH plugin | `node tests/dsh/selftest.mjs`; `node tools/acceptance/dsh-visible.mjs`; legacy `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | Self-test **24 passed, 0 failed**; isolated visible DSH acceptance **56/56 steps** (`tests/artifacts/acceptance/real-host/dsh-visible/`), covering 10 providers, settings panel (IDE link opening default on), full-height themed Chinese pages, Mermaid-in-Markdown, default-open formats, `note.txt` not hijacked, resource CRUD/explorer-add/storage cards with disabled out-of-root actions, missing-manifest hint, 3D/subtree/compare, internal relative/`vscode://file/` links, menus, reopen-as-text/reopen-with-Wispkit, Markdown edit save via host bridge, command palette, reload and UIA; the run log records only the known upstream `open.ensure` 500 (all steps passed; browser console errors zero). Fork API additions (`auto`, `openDocument` line/column, `openTextDocument`, tool `theme`) verified upstream with `selftest-extensions2` 142 checks. Legacy v2 summary 16/16 + editable probe 16/16 kept as history |
| Documentation | `node tools/docs-check.mjs` | `docs-check: OK (29 docs, 9 topics x 3 languages)` |

**A discrepancy this record originally found, now resolved.** An earlier version of this file
recorded 75 files / 1,225 cases and a 198-file / 1.92 MB VSIX. Those numbers were true for the
pre-refactor mocha build; the refactor moved the suite to vitest and changed both the bundle layout
and the documentation set. The rows above replace them and are the current record.

**Coverage is a test, not a review habit.** Localisation is the case that made this concrete: a
string that is never extracted compiles, lints and passes every behavioural test, so the gate has to
inspect the source rather than wait for someone to notice. `localizationCoverage.test.ts` walks the
`t(` call sites in `src/` and `media/` and fails when a key is absent from the English or the
Spanish table, and compares the key sets of `package.nls.json`, `package.nls.zh-cn.json` and
`package.nls.es.json`. It now lives at `tests/unit/regression/i18n/localizationCoverage.test.ts`
and sits inside step 6, so an untranslated string fails the same gate as a broken behaviour.

## 10. Defects and residual issues

| Severity | Definition | Example of the class |
| :--- | :--- | :--- |
| **Critical** | A webview escapes its content policy, or the extension modifies state outside its own workspace | A page loading a remote script |
| **Serious** | A visible behaviour is wrong, or a gate step does not enforce what it claims | A test that asserts a rule was written rather than applied |
| **General** | Behaviour correct, documentation or record wrong | A stale count in a document |

Open residual issues:

| # | Issue | Severity | Status |
| :--- | :--- | :--- | :--- |
| R-1 | `build-and-verify.md` carried outdated counts (57 files / 952 cases) | General | Closed — brought to the numbers in §9 in the same change |
| R-2 | jsdom enforces no content policy and loads no third-party scripts, so T1 cannot prove any security claim | Serious | Accepted — those claims require T3, and are labelled so |
| R-3 | The XAML renderer is a static snapshot with no data context and no message loop; a blank Blazor host is correct, not a failure | Serious | Accepted — documented as a limitation, not a defect |
| R-4 | The CI runner is Windows only; POSIX behaviour has no automated evidence | Serious | Accepted — recorded as a risk in §11 |
| R-5 | Real-machine probes are not part of the gate; they are run when a webview change needs them | Serious | Accepted — T3 is a deliberate manual act, not an automatic one |
| R-6 | In the fourth round the refactored CJS bundle (`out/extension.cjs`) was installed in real VS Code 1.151.1 / 1.137.0 / 1.71.2 GUIs, opened all 9 custom editors + 2 views and verified readonly mode (`tools/acceptance/vscode-gui.mjs`, 21/21 steps each); deep interactions such as edit-save / drawio / drag and drop are still not clicked item by item | Serious | Mostly closed — evidence in `tests/artifacts/acceptance/real-host/vscode-*`; remaining deep-interaction boundaries in [Known limitations](limitations.md) |
| R-7 | `npm run typecheck:tests` used to be non-zero on historical fixture typing (363 at the Phase B snapshot) | General | Closed — repaired to 0 without relaxing strictness; `typecheck` now runs both `tsc --noEmit` and `tsc -p tsconfig.tests.json`, and both exit 0 |
| R-8 | The new hosts widen the attack surface: the standalone server accepts a bearer token over loopback (no TLS), the HTML view allows page scripts, `.lnk` save invokes the Windows scripting host, and DSH reads files under workspace registry / `WISPKIT_ROOTS` (and now writes through the shared router) | Serious | Hardened: every server-touched path is `realpath` + root checked against a multi-root allow-list (all subtree file actions, save/new parents, `/view`, `graph3d.refresh`, `systemTerminal` folder, compare, `wispkit.binary.openTarget`, local `openExternal` / `copyPathToClipboard`); rename/new names reject separators / `..` / absolute / NUL; writes refuse symbolic-link targets; the server-reserved `.wispkit` and `.WispkitView` directories reject user file writes; `newFile` / `newFolder` refuse existing targets; JSON bodies capped at 2 MiB → 413; Mermaid title/source escaped against `</script>` / HTML injection; **standalone/DSH custom tool execution is refused outright** (`wispkit.subtree.tool` returns an error; no tools file is read, no process is launched); DSH requires session auth on every route and adds same-origin checks on non-GET; DSH embeds HTML in a sandboxed iframe without `allow-same-origin`; internal service directories/files (`.WispkitView`, `.wispkit/xaml-render`) reject symlink/junction escapes via `safe-dir.ts`, XAML temp source files are deleted in `finally`, failed PNGs are deleted and previews older than 6 h are pruned. 21 security contract cases + 17 DSH Host contract cases + `message-extras` plus `.lnk` save, token, Range, path-guard and router tests cover these. Not covered: the standalone HTML page is still relaxed same-origin CSP with no iframe sandbox — open only trusted HTML and never expose the token; DSH HTML still runs its own scripts (relaxed CSP) inside the sandbox; a hostile local process can use a stolen token; **locally pre-planted NTFS hard links are not stopped by `realpath` / `lstat`** — an in-root hard link shares the outside file's inode, so a `saveText` overwrite also changes the outside content; creating such a link needs local filesystem write access, remote HTML/API cannot create it, and this is registered as a non-blocking boundary; a theoretical `lstat` → write TOCTOU race also remains; no formal independent security audit |
| R-9 | Linux / macOS adapters (storage probes, system opener, terminal launcher, path semantics) are driven by injected IO in tests only; no real Linux / macOS host was exercised | Serious | Accepted — recorded as unverified; CI stays Windows-only |

R-3 and R-4 also appear in the Known limitations of the README and in `limitations.md`. When these
lists disagree, the stricter statement is authoritative until one of them is corrected.

## 11. Risks

| Risk | Impact | Current mitigation | Not mitigated |
| :--- | :--- | :--- | :--- |
| A security claim rests on jsdom | A policy regression ships unnoticed | Real-window probes for anything touching CSP or contributed scripts; the claim is labelled unverified otherwise | The probes are not automatic |
| Path semantics differ on another platform | Non-Windows users hit failures the gate cannot see | Code avoids absolute paths and uses the editor's URI handling | No CI on another platform |
| The XAML renderer is an external runtime dependency | The XAML view does nothing without .NET 10 Windows Desktop | The renderer is shipped in the VSIX as a runtime dependency; the failure is reported, not silent | The runtime itself cannot be bundled |
| A webview cannot reverse-map its own resource URLs to paths | Host and webview can disagree about which element is meant | The host re-reads the path from the document text; images get an extra attribute cross-check | Media identified only by index and kind, so a stale page can mis-target |
| Documentation counts drift | Readers trust stale figures | The recording rules in §9 | Depends on change discipline; R-1 shows it can slip |
| A fixture is treated as a test | "It works in the demo" replaces an assertion | Every scenario has a `demo/R<n>-*` fixture *and* a test where testable | Manual replay is still manual |
| The refactored dual-format bundles behave differently from the sources | VS Code or the CLI fails at activation even though vitest is green | `npm run compile`, Node `require('./out/extension.cjs')` with a `vscode` stub, `node out/wispkit.cjs --help`, `npm run test:e2e`, and VSIX archive inspection of both `.cjs` files | No real VS Code activation and no real Node 18 run yet; `target: node18` compatibility with the VS Code 1.71 host is a static inference, not a measurement |
| Standalone runtime dependencies drift | `out/wispkit.cjs` breaks on a machine with no `node_modules` when esbuild stops inlining a dependency | Dependencies are declared in `package.json` (`markdown-it`, `diff`, `mermaid`) and bundled by esbuild; CLI smoke + E2E launch the bundle from the repository where `node_modules` exists, so self-containment is inferred from the bundle config, not from a clean-machine run | No clean global install / `npm pack` run on a machine without the repository |
| New hosts lack real-machine coverage for most views | A standalone or DSH path looks complete in unit tests but was never drawn or clicked | Only the listed E2E / DSH artefacts are called verified (standalone 11-stage headless E2E + 23/23 visible Edge; DSH 24/24 self-test + 56/56 visible Edge; VS Code 21/21 × 3 editions); the capability matrix marks every other cell as basic, not implemented or not verified | Browser-only interactions of video, HTML, XAML, binary pages, compare and storage device lists not asserted by those scripts; DSH Electron native shortcuts and installation outside the isolated profile; standalone storage toolbar buttons not individually clicked |
| Standalone shortcut rewrite misbehaves | A save silently does nothing, escapes the root, or behaves as if it worked on non-Windows | Reuses the VS Code `diffShortcutEdits` / `PowerShellShortcutWriter`; five unit cases pin the non-Windows error, root escape rejection, malformed bytes, Windows success and no-change info; a Windows real-machine smoke changed a temporary `.lnk` target from `notepad` to `calc` and read it back | No browser-E2E click-through of the form; the non-Windows refusal is unit-tested only; the writer needs the Windows scripting host and was not run on another Windows version |
| Standalone hardening regresses or is bypassed | Path escape, reserved-directory tampering, symlink write escape, request-body flood or script injection through the Mermaid page returns | All server-touched paths share the `realpath` + multi-root checks; 21 security contract cases + 17 DSH Host cases + `message-extras` pin subtree path escapes, `/view` escape, tool refusal with a planted `tools.json` request, `.wispkit` / `.WispkitView` reserved-directory writes, symbolic-link writes, outside-root creation, DSH prefix/auth/same-origin, and `</script>` / `<img>` escaping; writes refuse symlinks; tools are not executed in the standalone/DSH host at all; request bodies are capped at 2 MiB with HTTP 413 in `router.ts`; standalone HTML remains behind the explicit trusted-content warning and DSH HTML is sandboxed without `allow-same-origin` | The standalone HTML page still runs with relaxed same-origin CSP and no iframe sandbox, so a trusted-content mistake is not contained by the server; DSH HTML still runs page scripts (relaxed CSP) inside the sandbox; the E2E asserts no non-favicon errors and logs 404 URLs but is not a penetration test; the DSH visible run passed 56/56 with only the known upstream `open.ensure` 500 in its log and zero browser console errors; no independent security audit or fuzzing; locally pre-planted NTFS hard links (same inode as an outside file, so overwriting the in-root name changes outside content; requires local write access, remote cannot create) and theoretical `lstat` → write TOCTOU are accepted non-blocking residuals recorded in limitations item 36; `systemTerminal` still launches the OS terminal via `processRunner` (root-checked folder, 15 s launch timeout) and was not exercised by E2E |

## 12. Change protocol

| If you change… | You must also update… | Because… |
| :--- | :--- | :--- |
| Any behaviour covered by a requirement | The matching entry in `requirements.md` | The requirement is the authority; this file only proves it |
| Any test, gate step or command | §6, §8 and §9 of this file, and `build-and-verify.md` | Two documents hold the gate; they must move together |
| Any measured number | §9 of this file and `build-and-verify.md` | Duplicated numbers diverge silently |
| A webview's policy or script loading | §3 and §4 of this file, plus a real-window probe result | T1 cannot see this class of change |
| What is verified and what is not | §10 of this file, `limitations.md`, README known limitations | Three lists describe the same residual risk |
| A sample fixture | §7 of this file | The replayable evidence inventory is part of the record |
| Any document | Its Chinese **and** Spanish versions, in the same change | A single-language document is a defect |

## Appendix — Referenced structure and what was dropped

The section skeleton of this document is adapted from a GJB quality-record package (STP / STD / STR,
type testing, metrology calibration, electrical safety, and a 9001C design-record set). The sections
below were dropped as a whole, because they describe hardware deliverables that have no observable
object for a VS Code extension:

| Dropped section | Why it does not apply |
| :--- | :--- |
| Hardware environment (temperature, humidity, power, rack) | The deliverable is a VSIX; the runtime is the user's own VS Code installation |
| Type testing, environmental stress screening, EMC emission and susceptibility | No physical entity, and no electromagnetic emission |
| Metrology calibration, traceability chain, measurement uncertainty | No measuring instrument; accuracy is guaranteed by assertions, not by instruments |
| Electrical safety, earthing, insulation withstand | Same reason |
| Design review, verification, validation and change records (9001C 8.3) | Single-maintainer repository with no independent reviewer; that role is carried by the gate in §8 and the change protocol in §12 |
| Schedule and staffing (STP §5.2 / 5.3) | No schedule and no role allocation exist to record |

The sections that were kept and rewritten for a software context are: scope, test levels and types,
test environment, test-item inventory (§7 traceability), entry and exit criteria, requirement
traceability, test records, defect and failure handling, and risk.

This note exists so that a deliberate omission is not mistaken for a missing chapter.
