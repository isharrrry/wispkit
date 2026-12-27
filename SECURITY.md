# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.2.x (current) | Yes — security fixes are applied to the latest 0.2.x release |
| < 0.2.14 | No — earlier builds were local-only and are not maintained |

## Reporting a vulnerability

Please do **not** open a public issue for a vulnerability. Use GitHub's private vulnerability reporting for this repository (the **Security** tab → **Report a vulnerability**) so the maintainers can assess and fix it before disclosure. Include the affected host (VS Code extension, standalone local Web/CLI, or DSH plugin), the version, reproduction steps, and the impact you observed.

We aim to acknowledge reports within a few days and to credit reporters in the release notes unless you prefer to stay anonymous.

## Scope and trust model

Wispkit runs local code on your machine and serves a local Web UI; understanding its boundaries helps triage reports:

- **VS Code extension** — never patches VS Code itself. Markdown and XAML views reuse the built-in preview's Strict CSP (nonce + `cspSource`). The HTML view intentionally uses a relaxed CSP so page scripts run, comparable to the built-in Simple Browser: **only open trusted HTML**. Media "save as" and XAML save only write to a path the user explicitly picked.
- **Standalone local Web/CLI (`wispkit-cli`)** — binds loopback addresses only, requires a per-session token on every request, and checks `Host` / `Origin` / `Sec-Fetch-Site`. Every server-touched path (view handlers, subtree/compare file actions, `graph3d.refresh`, system terminal folder, local open/copy) is `realpath`-checked against the configured root whitelist; writes refuse symbolic-link targets and the server-reserved `.wispkit` directory; rename/new entry names reject separators, `..`, absolute paths and NUL; JSON bodies are capped at 2 MiB. Custom tool execution is disabled in the standalone host. The HTML view is same-origin without an iframe sandbox — never expose the session token to untrusted content.
- **DSH plugin (`wispkit-dsh`)** — read-only Host routes under `/wispkit`, path validation with `realpath` inside `WISPKIT_ROOTS` (defaulting to the bundled `demo/` directory), and only `.md/.markdown/.mmd/.mermaid` plus relatively referenced images are readable. It does not write files and runs no custom tools.
- **Bundled XAML renderer** — a prebuilt framework-dependent .NET program under `tools/xaml-render/bin/Release/net10.0-windows/`; it launches only when the XAML view renders a file and needs the .NET 10 Windows Desktop runtime.

Known residual boundaries (pre-existing NTFS hard links, theoretical lstat→write TOCTOU, relaxed-CSP HTML view, etc.) are documented in [docs/limitations.md](docs/limitations.md) and the security evidence is recorded in [docs/requirements.md](docs/requirements.md) and [docs/build-and-verify.md](docs/build-and-verify.md). Reports that show a bypass of one of the boundaries above are in scope; issues already listed as explicit design trade-offs are still welcome for discussion.

## Supply chain

- Runtime dependencies are limited to `diff`, `markdown-it` and `mermaid`; the standalone CLI and DSH plugin bundles inline what they need and do not download code at runtime.
- Release artifacts are built from a clean `npm ci`; `npm run verify` runs typecheck, lint, architecture, unit/contract tests, packaging checks and the CLI global-install smoke test.
