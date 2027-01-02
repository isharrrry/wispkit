# Contributing to Wispkit

Thanks for taking the time to improve Wispkit! This guide covers the development setup, the design rules that keep the three hosts consistent, the gates a change must pass, and the release checklist.

## Project layout

| Path | Responsibility |
|---|---|
| `src/application/` | Pure business core: use cases, models, DTOs, ports and errors. No `vscode`, no Node built-ins, no npm packages. |
| `src/adapters/inbound/` | Who drives us: VS Code (`vscode/`), loopback HTTP + CLI (`http/`, `cli/`), DSH Host/Client (`dsh/`). |
| `src/adapters/outbound/` | What we drive: `vscode/`, Node file system/process/system opener (`node/`), XAML renderer (`xaml/`), storage probes. |
| `src/composition/` | The only place that wires concrete implementations: `container.ts`, `profiles/`, `config.ts`. |
| `src/ui/` | Browser-safe page builders, theme/CSP/i18n helpers shared by all hosts. |
| `media/` | Hand-written browser runtime entries, CSS, icons. Only source lives here; bundles go to `out/web/`. |
| `submodules/`, `integrations/`, `tests/integrations/` | Pinned upstream checkouts, Wispkit adapters/builders and Node integration tests. Keep host-specific changes out of the submodules. |
| `packages/wispkit-dsh/` | Release shell for the DSH plugin (manifest, `cordis.patch.yml`, build script, README). Source is in `src/adapters/inbound/dsh/` (Host `host/main.ts` bundles the shared standalone router; Client registers editable documents, tools, panel and menus via the `dsh-ide-code` API v2 fork additions). |
| `packages/wispkit-cli/` | Release shell for the standalone CLI tarball (manifest, build script, README). |
| `tests/unit/`, `tests/contract/` | vitest suites (pure logic, adapters with fakes, shared contract suites). |
| `tests/dsh/`, `tests/e2e/` | DSH plugin self-test/probes/fixtures and the standalone headless Edge E2E. |
| `tools/acceptance/` | Automated gate runner and Windows real-host acceptance lanes (VS Code GUI, visible Edge, visible DSH + UIA). |
| `tools/check-layout.mjs`, `tools/package-vsix.mjs`, `tools/docs-check.mjs` | Layout/anti-regression guard, VSIX packager, trilingual docs checker. |
| `tests/artifacts/` | Gitignored local evidence produced by test/acceptance runs. Never commit it. |
| `out/`, `dist/` | Build outputs and release artifacts (both gitignored). |

## Design rules

- **Requirements first.** [docs/requirements.md](docs/requirements.md) is the authoritative contract. Any user-visible behaviour change updates the matching `R` / `AC` entry in the same change.
- **Keep the core host-free.** `src/application/**` must stay independent of `vscode`, Node IO built-ins and npm packages; cross-package access goes through a package's public `index.ts` (enforced by ESLint + dependency-cruiser, `npm run check:arch`).
- **One core, three hosts.** A new host or capability is added through adapters + capability declarations, not by branching inside the core. Update the [host capability matrix](docs/architecture.md#host-capability-matrix-implementation-and-verification-status) and [limitations](docs/limitations.md).
- **Docs are trilingual.** Every topic under `docs/` exists in English, Chinese and Spanish; update all three files in the same change (`node tools/docs-check.mjs` verifies frontmatter, completeness, links and anchors). Internal records `docs/development-notes.zh-CN.md` and `docs/nodejs-spec-refactor.zh-CN.md` are Chinese-only by design.
- **Numbers come from real runs.** If you change a test count, artifact size or measured command output, recompute it and update both [test-and-quality](docs/test-and-quality.md) and [build-and-verify](docs/build-and-verify.md).
- **Layout guard.** `npm run check:layout` rejects stale paths, artifacts outside `out/`/`dist/`/`tests/artifacts/`, and source-tree regressions. Run it before pushing.

See [docs/architecture.md](docs/architecture.md) for the full layered design and [docs/views-and-interaction.md](docs/views-and-interaction.md) for the per-view message contracts.

## Development setup

For a full build use Git, Node.js 24.24.0 (CI), npm 11+, pnpm 12.4.1 and the .NET 10 SDK. Use Windows for the complete verification lane. Rerun `setup:integrations` after updating submodule pointers. The FlowScope native library must match the target OS and CPU.

```bash
npm ci
npm run setup:integrations
npm run compile        # tsc + esbuild + out/integrations + package staging
npm run test:integrations
npx --no-install vitest run
```

Common commands:

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` for `src/` and `tsc -p tsconfig.tests.json` for `tests/` |
| `npm run lint` | ESLint 9 (strict rules for `src/application` and `src/ui`) |
| `npm run check:arch` | dependency-cruiser boundary check over `src/` |
| `npm run check:layout` | repository layout + stale-path guard |
| `npm run docs:check` | trilingual documentation completeness/link/anchor check |
| `npm run test:e2e` | standalone local Web + system Edge (headless), 11 stages |
| `npm run test:dsh` | DSH plugin self-test |
| `npm run test:integrations` | Node tests for the built integrations; see [browser switches](docs/build-and-verify.md#commands) |
| `npm run verify` | Local gate suite, logs in `tests/artifacts/acceptance/after/`; see the [CI sequence](docs/build-and-verify.md#ci) |
| `npm run package:all` | compile and build all three release artifacts into `dist/` |

### Real-host acceptance (Windows, optional)

These lanes complement the unit/contract suites and write evidence under `tests/artifacts/acceptance/real-host/`. They need local installations of VS Code (override paths with `WISPKIT_VSCODE_151`, `WISPKIT_VSCODE_137` and `WISPKIT_VSCODE_171`; 1.151.1 defaults to the standard `C:\Program Files\Microsoft VS Code\Code.exe`; missing editions are skipped), system Microsoft Edge (override with `EDGE_PATH`), and for the DSH lane a local `dsh` CLI plus a `dsh-ide-code` checkout (`WISPKIT_IDE_CODE_DIR`, defaulting to the sibling `../dsh-research/dsh-ide-code`; `DSH_BIN` can point to a specific CLI entry).

```bash
node tools/acceptance/vscode-gui.mjs --edition all     # real VS Code GUI + CDP screenshots + UIA
node tools/acceptance/standalone-visible.mjs           # visible Edge acceptance (22 checks)
node tools/acceptance/dsh-visible.mjs                  # isolated DSH_HOME + visible Edge + UIA (40 checks)
```

Details, evidence paths and current limitations are in [docs/build-and-verify.md](docs/build-and-verify.md#real-host-acceptance-toolsacceptance-fourth-round).

## Submitting changes

1. Create a topic branch from `master` (or the current integration branch).
2. Add or update tests next to the behaviour you change. Prefer assertions on observable results (DOM, files, command return values) over assertions that a string exists in source.
3. Update the requirements entry and all three language variants of the affected docs.
4. Run `npm run verify` (or at least `npm run typecheck && npm run lint && npm run check:arch && npm test && npm run docs:check && npm run check:layout`) and make sure the worktree only contains intended changes.
5. Open a pull request using the template. Describe the user-visible change, the evidence you ran, and any limitation/boundary you are adding. Do not commit generated artifacts (`out/`, `dist/`, `tests/artifacts/`, `archive/vsix/`).

## Release checklist (maintainers)

1. Update the version in `package.json`, `packages/wispkit-cli/package.json` and (if changed) `packages/wispkit-dsh/package.json`; add a `CHANGELOG.md` entry.
2. Run `npm ci`, `npm run setup:integrations`, `npm run verify`, `npm run test:integrations` and `npm run package:all`.
3. Confirm `dist/` contains exactly `wispkit-<version>.vsix`, `wispkit-cli-<version>.tgz` and `wispkit-dsh-0.1.0.tgz`, and that `node tools/acceptance/check-package.mjs` and `node tools/acceptance/check-cli-install.mjs` pass.
4. Commit, tag `v<version>` and push the tag. `.github/workflows/release.yml` builds the three artifacts on Windows and attaches them to a GitHub Release.
5. Publish the VSIX to the Visual Studio Marketplace and (if distributing through npm) publish the CLI tarball — these publishing steps are manual and not automated by this repository.

## Community

- By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
- Please report security issues privately as described in [SECURITY.md](SECURITY.md), not in public issues.
- Questions and feature ideas are welcome via GitHub Issues; use the templates in `.github/ISSUE_TEMPLATE/`.
