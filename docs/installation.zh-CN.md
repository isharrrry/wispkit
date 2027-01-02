---
type: Guide
title: 安装与部署
description: 如何构建、安装、验证、升级和卸载 Wispkit 的三类交付物（VS Code 扩展、独立 CLI、DSH 插件）
tags: [installation, deployment, packaging, cli, vsix, dsh]
status: stable
---

# 安装与部署

[English](installation.md) | **中文** | [Español](installation.es.md)

> 返回[仓库 README](../README.zh-CN.md) · [文档索引](index.zh-CN.md)

Wispkit 从一个仓库产出三类交付物，它们共用同一套核心，但各自独立安装：

| 交付物 | 发布产物 | 适用对象 | 一行安装 |
|---|---|---|---|
| VS Code 扩展 | `dist/wispkit-<version>.vsix` | VS Code `^1.71.0` | `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| 独立本地 Web / CLI | `dist/wispkit-cli-<version>.tgz` | Node `^22.22.2 \|\| ^24.15.0 \|\| >=26` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz` |
| DSH 插件 `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | DSH + `dsh-ide-code` API v2（需我们的 `feat/extension-api` fork，见下） | `dsh plugin --profile web add <路径>\dist\wispkit-dsh-0.1.0.tgz` |

VS Code 扩展同时发布在 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)，扩展 ID 为 `harrrry.wispkit`。

## 环境要求

| 组件 | 要求 | 说明 |
|---|---|---|
| VS Code | `^1.71.0` | 真实 GUI 验收已在 Windows 的 1.151.1、1.137.0、1.71.2 上通过（各 21/21 步） |
| Node.js / npm | `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` | 仅构建、测试与 CLI 的 `npm install -g` 需要；CLI 产物本身是自包含的 |
| .NET | XAML: .NET 10 Windows Desktop | Drawcode (PE/CLI): .NET 10+ |
| DSH | DSH CLI + 暴露 `ideCode` API v2 的 `dsh-ide-code` | 只有 `wispkit-dsh` 插件需要；在 DSH 0.3.0-rc.5 与 `dsh-ide-code` 1.19.2（`feat/extension-api`）上验证过。我们的 fork 增加 `registerEditableDocument` 可选 `auto`（摘要含 `auto`）、`openDocument(path, { providerId })` 与 `openTextDocument(path, { line?, column? })`（`Promise<boolean>`；把干净的可编辑标签转为普通文本标签，可编辑标签有未保存修改时返回 `false`）。上游 `selftest-extensions2` 142 项检查通过，capabilities 键集合未变 |

Windows 是开发与完整验收的平台。Linux/macOS 适配器有注入 IO 的单测/契约测试，但尚未在真实 Linux/macOS 主机上运行；见[已知限制](limitations.zh-CN.md)。

## 构建发布产物

完整源码构建需要 Git、Node.js **24.24.0**（与 CI 一致）、npm、pnpm **12.4.1** 和 **.NET 10 SDK**。 PE/CLI 解析依赖随包元数据工具与 .NET 10 或更高版本运行时。 完整 FlowScope 需要与宿主系统及 CPU 匹配的 DuckDB 原生库。MAT v5 另需 Python、NumPy 和 SciPy。

```powershell
npm ci
npm run setup:integrations
npm run compile          # out/integrations, out/node、out/web、out/extension.cjs、out/wispkit.cjs、out/dsh-plugin、out/wispkit-cli
npm run package:all      # compile + VSIX + DSH 包 + CLI 包 → dist/
```

请保留包内 `integrations/` 目录。构建包含平台相关文件，不要用历史包体积作为发布门槛。

| 发行包 | 运行时位置 |
|---|---|
| `wispkit-<version>.vsix` | `out/integrations/` |
| `wispkit-cli-<version>.tgz` | `integrations/` |
| `wispkit-dsh-<version>.tgz` | `integrations/` |

单独构建某一种产物：`npm run package`（VSIX）、`npm run package:cli` 或 `npm run package:dsh`。`npm run verify` 运行本地门禁，并把日志写到 `tests/artifacts/acceptance/after/`。

## 安装 VS Code 扩展

**从应用市场安装：**

```bash
code --install-extension harrrry.wispkit
```

**从本地 VSIX 安装**（先执行 `npm run package`）：

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
code --list-extensions | Select-String wispkit    # 验证：应输出 harrrry.wispkit
```

安装或升级后重载 VS Code 窗口。然后打开任意 `.md`、`.mmd`、`.png`、`.mp4`、`.html`、`.xaml`、`.txt`（通过 *Reopen Editor With… → Wispkit Read-Only Text*）、`.lnk` 或 `.exe`，或者点击活动栏的 Wispkit 图标使用自定义资源树与存储器视图。

- **升级**：再次用 `--force` 安装新 VSIX（或由 Marketplace 更新），然后重载窗口。
- **卸载**：`code --uninstall-extension harrrry.wispkit`。
- **版本号**：上面构建出来的是 `0.2.20`；如果你改过 `package.json` 的版本号，替换成对应版本即可。

## 安装独立本地 Web / CLI

CLI 发行包包含 `wispkit.cjs`、`web/` 和 `integrations/`，无需源码检出。

**从 tarball 全局安装：**

```powershell
npm install -g .\dist\wispkit-cli-0.2.20.tgz
wispkit --version        # wispkit 0.2.20
wispkit --help
```

也可以直接安装从 GitHub Release 下载的 tarball：

```powershell
npm install -g .\wispkit-cli-0.2.20.tgz
```

**不全局安装的试用方式**（仓库内的暂存副本）：

```powershell
npm run build:cli
node .\out\wispkit-cli\wispkit.cjs --help
```

**使用：**

```powershell
wispkit open .\README.zh-CN.md          # 启动本地服务并在浏览器打开此文件
wispkit web --root . --port 0 --open    # 浏览目录树（随机回环端口）
wispkit serve .\docs\architecture.zh-CN.md    # open 的别名
```

- `--view` 选择视图：`treemd | drawcode | flowscope | convert | markdown | mermaid | image | video | html | xaml | readonly | binary | graph3d | subtree | compare | storage`。
- `--root` 约束所有文件读写与系统打开（`realpath` + 根白名单）；`--host` 只接受回环地址；每个请求都需要会话 token（打印在 URL 中，也可用 `--token` 指定）。
- 请将两个资源目录与 `wispkit.cjs` 保持同级。
- **升级**：再次 `npm install -g .\dist\wispkit-cli-<新版本>.tgz`。
- **卸载**：`npm uninstall -g wispkit-cli`。

## 安装 DSH 插件（`wispkit-dsh`）

插件不再只有 3D：通过 `dsh-ide-code` 的 `ideCode` API v2 注册 13 个可编辑文档 provider：11 个默认接管格式（`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`、`wispkit.mermaid`、`wispkit.image`、`wispkit.video`、`wispkit.html`（沙箱 iframe）、`wispkit.xaml`、`wispkit.shellLink`、`wispkit.executable`）、`wispkit.readonlyAuto`（全局只读开关 `wispkit.toggleReadOnly` 打开后对非格式文件自动兜底，默认关闭）与仅显式打开的 `wispkit.text`（共 13 个），4 个工具（`wispkit.convert`, `wispkit.graph3d`、`wispkit.subtree`、`wispkit.compare`），`Wispkit 资源管理` 侧栏面板（`自定义资源管理` / `存储器` 标签页）与 资源管理头部齿轮或 `wispkit.settings.open` 打开的 `Wispkit 设置` 模态框（默认开启 IDE 内打开链接、全局只读开关、Mermaid 主题、删除确认、允许根目录），以及与 VS Code id 对齐的资源管理器 / 标签右键菜单和命令。Markdown/HTML 相对链接与 `vscode://file/...` 默认在 IDE 内打开；Markdown 用随包库渲染 Mermaid 围栏，页面跟随 DSH 主题/语言，系统终端经共享启动器启动。Host 把共享独立端 HTTP 路由挂载到 `/wispkit`；允许根为 DSH 工作区注册表加 `WISPKIT_ROOTS`（都没有时回退到自带的 `demo/`）。它需要带 `feat/extension-api` 新 API（`auto`、`openDocument(path, { providerId, line, column })`、`openTextDocument`、工具 `theme`）的 `dsh-ide-code` fork；原版没有这些能力时仍可使用 4 个工具、资源管理面板与 3D/`.lnk`/`.exe` 菜单，能力探测只跳过可编辑 provider / 命令 / 菜单。 DSH 需配套 `dsh-ide-code` 的 `feat/extension-api` 分支（API v2）；`keepAlive` 用于切换标签时保留页面，`refreshExplorer` 用于刷新生成结果。保留页面不等于重启后恢复草稿。

```powershell
npm run compile          # 生成 out/node、out/web、out/dsh-plugin（host/core.js、host/pure.js、client.js、media/、demo/）
npm run package:dsh      # → dist/wispkit-dsh-0.1.0.tgz

# 使用隔离的 DSH home，绝不触碰日常 profile
$env:DSH_HOME = "$env:TEMP\dsh-wispkit-home"
dsh plugin --profile web add <dsh-ide-code 仓库路径>          # 含 ideCode v2 新 API 的 fork
dsh plugin --profile web add <Wispkit 仓库>\dist\wispkit-dsh-0.1.0.tgz

$env:WISPKIT_ROOTS = "<Wispkit 仓库>\tests\dsh\fixtures"
dsh --profile web --host 127.0.0.1 --port 3101 --no-open
```

打开 `dsh` 输出的 URL 进入 IDE：Markdown / Mermaid / 图片 / 视频 / HTML / XAML / `.lnk` / `.exe` 默认用 Wispkit 打开，`note.txt` 仍在 DSH 文本编辑器；活动栏出现 `Wispkit 资源管理`（资源树与存储器标签页）。资源管理器 / 标签右键菜单提供 3D 可视化浏览、用 Wispkit 打开、用 DSH 文本编辑器打开、用 Wispkit 只读打开、浏览子树、添加到自定义资源管理以及 `.lnk` / `.exe` 动作。路由、安全边界与升级/卸载细节见 [`packages/wispkit-dsh/README.md`](../packages/wispkit-dsh/README.md)。

- **自检**：`npm run test:dsh` → `24 passed, 0 failed`。
- **可见验收（可选，Windows）**：`node tools/acceptance/dsh-visible.mjs` → 隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge + UIA **56/56 步**。
- **卸载**：`dsh plugin --profile web remove wispkit-dsh`。

## 验证安装

| 宿主 | 命令 | 预期 |
|---|---|---|
| 包内容 | `node tools/acceptance/check-package.mjs` | VSIX + DSH + CLI: `package-check: OK` |
| CLI 安装 | `node tools/acceptance/check-cli-install.mjs` | 把 tarball 安装到临时 npm 前缀，运行 `wispkit --version` / `--help`，启动 `wispkit web`，验证带 token 的首页返回 200、无 token 的 URL 返回 403 |
| VS Code | `code --list-extensions`；重载窗口并打开 `.md` | 列出 `harrrry.wispkit`；进入 Wispkit Markdown 编辑器；扩展宿主无激活错误 |
| DSH | `npm run test:dsh`；打开 DSH 查看 Wispkit 面板 | 检查 `.tree.md`、`.o`、`.csv` 的默认打开，`note.txt` 保持文本打开，文件及目录转换菜单、切换标签后未保存内容仍在。 |
| 完整自动化门禁 | `npm run verify` | compile、typecheck、lint、check:arch、vitest、e2e、docs-check、DSH 自检、layout、package、package:dsh、package:cli、package-check 与 cli-install 全部通过 |

真实宿主证据（真实 VS Code 1.151.1 / 1.137.0 / 1.71.2 GUI、独立端可见 Edge、隔离可见 DSH + Windows UIA）在本地生成到 `tests/artifacts/acceptance/real-host/`，命令、截图与限制记录见[构建与验证](build-and-verify.zh-CN.md#真实宿主验收toolsacceptance第四轮)。`tests/artifacts/` 目录按设计被 git 忽略，也不进任何发布产物。

## 常见问题排查

| 现象 | 原因 / 处理 |
|---|---|
| `wispkit : command not found` / `不是内部或外部命令` | npm 全局前缀不在 `PATH`。查看 `npm config get prefix`，把其 bin 目录（Windows 是包含 `wispkit.cmd` 的前缀目录；POSIX 是 `<prefix>/bin`）加入 `PATH`，或直接调用生成的 `wispkit.cmd` / `wispkit`。安装后请新开一个终端 |
| PowerShell 报 `wispkit.ps1 cannot be loaded` | 在 PowerShell 里用 `wispkit.cmd`，或在 cmd / Git Bash 里用 `wispkit`；这是 npm shim 的标准行为 |
| 找不到 `code` 命令 | 在 VS Code 中运行 *Shell Command: Install 'code' command in PATH*，或用完整路径 `"C:\Program Files\Microsoft VS Code\bin\code.cmd"` 加相同参数 |
| VS Code 提示 VSIX 不兼容 | Wispkit 要求 VS Code `^1.71.0`，用 `code --version` 检查；`--force` 只跳过版本检查，不能修复损坏的安装 |
| XAML 视图只显示源码 | XAML 渲染器需要 Windows 与 .NET 10 Windows Desktop 运行时；其他平台或缺少运行时会显示文档化的源码降级 |
| `.lnk` 保存提示仅 Windows 可用 | `.lnk` 改写使用 Windows 脚本宿主；非 Windows 宿主按设计返回明确错误 |
| DSH 命令面板/面板里没有 Wispkit | 同一 profile 必须装有提供 `ideCode` API v2 的 `dsh-ide-code`；检查 `dsh plugin --profile web list`（或 profile 的 package.json）与 DSH 日志。若工具/面板出现但文件没有默认用 Wispkit 打开，说明已装 `dsh-ide-code` 缺少我们 fork 的新 API（`auto`、`openDocument`、`openTextDocument`）——改装有 `feat/extension-api` 的 fork 构建 |
| 本地 Web 页面返回 403 | 缺少或错误的会话 token。打开 `wispkit web` / `wispkit open` 输出的完整 URL（带 `?token=…`），或统一使用 `--token` |
| `npm run package:dsh`/`package:cli` 找不到 `dist` | 这些脚本会自动创建 `dist/`；如果你手动运行 `npm pack`，请先创建它 |

## 已验证与未验证的边界

- **集成前的历史记录**：本仓库已验证：三类产物的构建（`npm run package:all`）、包内容检查（VSIX 77 文件 / 2.99 MB、CLI 28 文件 / 约 1.5 MB、DSH 38 文件 / 约 1.6 MB）、CLI 全局安装到干净的临时 npm 前缀（含 version/help 与一次真实本地 Web 请求）、真实 VS Code GUI 1.151.1 / 1.137.0 / 1.71.2 激活、独立端可见 Edge 验收（23/23）与隔离可见 DSH 验收（56/56，Windows）。
- 这里没有验证：从本仓库发布到 VS Code Marketplace / npm registry、在隔离 profile 之外安装 DSH 插件、其它 DSH 版本或 Electron 桌面壳、真实 Linux/macOS 主机。见[已知限制](limitations.zh-CN.md)。
