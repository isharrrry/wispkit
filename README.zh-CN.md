# Wispkit

[![CI](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/isharrrry/wispkit/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/isharrrry/wispkit)](https://github.com/isharrrry/wispkit/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-install-007ACC)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.71-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit)
[![Node](https://img.shields.io/badge/Node-%5E22.22.2%20%7C%20%5E24.15%20%7C%20%3E%3D26-339933?logo=nodedotjs&logoColor=white)](docs/installation.zh-CN.md#环境要求)
[![Tests](https://img.shields.io/badge/tests-1%2C672%20passing-brightgreen)](docs/test-and-quality.zh-CN.md)
[![Docs](https://img.shields.io/badge/docs-EN%20%7C%20ZH--CN%20%7C%20ES-blue)](docs/index.zh-CN.md)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

[English](README.md) | **中文** | [Español](README.es.md)

> VS Code 的浏览增强扩展。**不修改 VS Code 任何文件、不依赖补丁**，用 12 个自定义编辑器承载 TreeMD / Drawcode / FlowScope / Markdown / Mermaid / 图片 / 视频 / HTML / XAML / 只读文本 / Windows 快捷方式 / 可执行文件，另加一个活动栏的自定义资源管理视图、一个资源管理器子树面板，以及 Markdown / Mermaid 的 3D 图浏览面板。

扩展宿主是纯 TypeScript（`engines.vscode: ^1.71.0`），在 Windows 上开发与验证。XAML 视图附带一个 framework-dependent 的 .NET 渲染器，需要 .NET 10 的 Windows Desktop 运行时。

同一仓库还构建一个**独立本地 Web/CLI 工具**：`out/wispkit.cjs`（bin 名 `wispkit`）提供只绑定回环地址、带多标签工作台与 Wispkit 资源管理器（自定义资源树 + 存储器，对齐 VS Code 视图；Android WebView 壳共用同一面板）的本地 Web 界面，可用 `wispkit open <文件>`、`wispkit web [--root …]` 或 `wispkit serve <文件|目录>` 启动；`npm run compile` 之后也可以直接 `node out/wispkit.cjs --help`。它复用共享前端，但不是 VS Code 扩展：VS Code 生态集成在那里不可用。`npm run package:cli` 还会把它打成可安装的独立发行包（`dist/wispkit-cli-0.2.20.tgz`，`npm install -g …`）。仓库里的 [`packages/wispkit-dsh/`](packages/wispkit-dsh/README.md) 是独立包（包名 `wispkit-dsh`，中文 README），通过 `dsh-ide-code` API v2 把 Wispkit 带进 DSH：Host 把共享独立端 Web 路由挂载到 `/wispkit`，Client 默认用 Wispkit 打开 TreeMD / Drawcode / FlowScope / Markdown / Mermaid / 图片 / 视频 / HTML / XAML / `.lnk` / `.exe`（只读文本保持仅显式打开），提供 转换 / 3D / 子树 / 对比工具、`Wispkit 资源管理` 面板（自定义资源管理 + 存储器）及对齐的右键菜单/命令。它需要我们的 `dsh-ide-code` fork（`feat/extension-api`；`auto`、`openDocument`、`openTextDocument`），并复用共享的 `.WispkitView/resource-tree.json`。详见[架构 → 多宿主架构](docs/architecture.zh-CN.md#多宿主架构)、[视图与交互 → DSH 插件交互](docs/views-and-interaction.zh-CN.md#dsh-插件交互wispkit-dsh)与[宿主能力矩阵](docs/architecture.zh-CN.md#宿主能力矩阵实现与验证状态)。

## 它解决什么问题

| 问题 | Wispkit 的做法 |
|---|---|
| Markdown 预览是个"只读死页面" | 目录树导航 + 工具栏多级缩放（50%–300%，Ctrl+滚轮）+ **Ctrl+F 关键字查找 / 高亮 / 跳转** + 媒体右键菜单 + drawio 就地编辑 + **光标段落就地编辑**（点哪段改哪段，不分栏、不新开编辑器）；400 KB 级多图多表文档自动虚拟化，点目录不卡 |
| 文档里的 Mermaid / ASCII 树只能是二维静态图 | **Markdown 一键 3D 图浏览**：右键 `.md` → 「3D 可视化浏览」，左右各选一个图元素，旋转 / 平移 / 缩放，同名节点可合并成一张图；合并后可选「互斥」布局，把左右两张图的核心节点拉到布局两端、让融合节点留在中间；可勾选数据显示流名称，悬停节点气泡查看条目注释；Mermaid 里标签为 `void` 的「对侧未创建」占位不画气泡，相关流变成绕开拥挤位置的悬空箭头；节点名写成 `[文字](图片路径)` 且图片有效时，气泡直接显示图片（四角贴球面） |
| 只有 `.mmd` 源码，没有图形预览 | **Mermaid 文件浏览**：双击 `.mmd` / `.mermaid` 直接渲染图表；右键同一文件还能用 3D 浏览它的拓扑 |
| 图片要看细节得按 Ctrl 滚轮，还没法拖 | 图片浏览覆盖 PNG / JPG / GIF / BMP / ICO / WebP / AVIF / APNG / SVG 等；默认滚轮缩放（光标为锚点）+ 按住右键拖动平移 + 双击 fit/100%，SVG 按矢量重绘不糊。HEIF / TIFF / JXL 内核没有解码器，显示原因并一键交给系统默认应用 |
| 视频文件在 VS Code 里只能看到二进制 | 双击常见视频（MP4 / WebM / MOV / MKV / AVI / WMV / FLV / RMVB 等）进入原生 `<video>` 播放；容器或编码不受支持时同样给「系统播放器打开」兜底 |
| 文档里的相对链接、`vscode://file/<路径>:<行号>` 点不开（或被丢给系统浏览器） | Markdown / HTML 视图统一做链接路由：相对路径按文档位置解析，`vscode://file` 与 `#L行号` 在**当前窗口**打开并定位 |
| 想看一个 WPF 视图长什么样 | XAML 源码与渲染**并排**，渲染可缩放平移，改完可保存回文件 |
| 只想读一读，不想改动也不想要完整加载 | 全局只读模式：只读文件头若干字节、**不创建 TextDocument** |
| 资源管理器只能一列名称看目录 | 子树面板：列可配置（大小/时间/类型/用户…）、右侧操作区、自定义工具 |
| 常用文件夹分散在各处，每次都要一层层点 | **自定义资源管理**：活动栏里用虚拟组 + 文件夹自由组织（任意层级），支持拖拽、导入导出与直接编辑 JSON；下方可收纳的「存储器」区域直接列出硬盘 / U 盘 / 网络位置的挂载点 |
| 命令面板翻译了，但扩展自己画的页面还是单语 | **三套界面语言**（英文 / 简体中文 / 西班牙文）同时覆盖页面与清单：工具栏、列头、提示与确认框都跟随宿主显示语言；缺译时回退成可读文本，而不是把词条 key 显示出来 |

## 打开文件与转换文档

在 Wispkit 中打开文件即可进入对应工作台，无需再次选择文件。

独立 Web 桌面端：点击顶栏工作区名称 → **打开文件夹为工作区…**，进入目录后点 **设为当前工作区**；也可直接右键文件夹。刷新保留所选目录，切回时恢复该工作区的标签和浏览位置。切换不会扩大 `--root` 和 `WISPKIT_EXTRA_ROOTS` 授权范围，也不会改变其他浏览器窗口的工作区。

| 文件或目录 | 操作 |
|---|---|
| `.tree.md` | **TreeMD** — 直接编辑选中的树文档，校验并保存；外部修改触发冲突检查。 |
| `.dll` `.so` `.out` `.a` `.o` | **Drawcode** — 查看元数据和模块交联，导出 Drawio、Mermaid、Markdown 或 JSON。 |
| `.csv` `.tsv` `.parquet` `.mat` `.mf4` | **FlowScope** — 选择字段绘图、筛选表格、查看统计并导出选区。图表与表格跟随宿主的浅色或深色主题，切换时不重新打开数据集。 |
| `.md` `.markdown` `.docx` `.doc` | **转换与生成…** → mdbook: Markdown 转 Word 或 HTML，Word 转 Markdown；DOCX 可提取样式配置。 |
| 文件夹 / `book.yaml` / `book.yml` | **转换与生成…** → mdbook: 文件夹可逐个批量转换；按书籍清单可合订为一本 HTML 书或 Word 文档。 |
| `.c` `.h` `.cpp` `.hpp` `.cc` `.hh` `.cs` | **转换与生成…** → Drawcode: 从 C、C++、C# 源文件或目录生成 `.drawio` 图。 |

右键单个文件或目录。在 VS Code 中，菜单名为「文档转换或生成图表…」。转换读取磁盘版本，请先保存编辑；相对输出路径从工作区根目录解析。

PE/CLI 解析依赖随包元数据工具与 .NET 10 或更高版本运行时。 完整 FlowScope 需要与宿主系统及 CPU 匹配的 DuckDB 原生库。MAT v5 另需 Python、NumPy 和 SciPy。 轻量兼容模式只读 UTF-8 CSV/TSV（上限 4 MiB、50,000 行、200 列、250,000 个单元格）。

## 快速开始

### 从源码构建

完整源码构建需要 Git、Node.js **24.24.0**（与 CI 一致）、npm、pnpm **12.4.1** 和 **.NET 10 SDK**。

```bash
npm ci
npm run setup:integrations
npm run compile        # tsc + esbuild + staging：out/integrations, out/web、out/extension.cjs、out/wispkit.cjs、out/dsh-plugin、out/wispkit-cli
npm run test:integrations
npm test               # compile + vitest
npm run test:e2e       # 独立本地 Web + 系统 Edge（headless），11 个阶段 / 6 张截图
npm run verify
npm run package:all    # 构建全部三个发布产物到 dist/
```

详见 [Windows CI 顺序](docs/build-and-verify.zh-CN.md#ci)。

### 安装发布产物

| 宿主 | 产物 | 安装 |
|---|---|---|
| VS Code 扩展 | `dist/wispkit-0.2.20.vsix` 或[应用市场](https://marketplace.visualstudio.com/items?itemName=harrrry.wispkit) | `code --install-extension harrrry.wispkit`，或 `code --install-extension .\dist\wispkit-0.2.20.vsix --force` |
| 独立本地 Web / CLI | `dist/wispkit-cli-0.2.20.tgz` | `npm install -g .\dist\wispkit-cli-0.2.20.tgz`，然后 `wispkit --help` |
| DSH 插件 `wispkit-dsh` | `dist/wispkit-dsh-0.1.0.tgz` | `dsh plugin --profile web add <路径>\dist\wispkit-dsh-0.1.0.tgz`（需要 `dsh-ide-code` API v2） |

环境要求、验证步骤、升级/卸载与故障排查见 **[安装与部署](docs/installation.zh-CN.md)**。不安装也可以直接在仓库检出里试用独立工具：

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.zh-CN.md
node .\out\wispkit.cjs web --root . --open
```

在仓库根目录构建并自检 DSH 插件（复用根 `node_modules`）：先 `node packages\wispkit-dsh\scripts\build.mjs`，再 `node tests\dsh\selftest.mjs` → `24 passed, 0 failed`（或 `npm run compile` 先编译 `out/node` 并暂存 `out/dsh-plugin`，含 `host/core.js`）。

XAML 视图的渲染器以预编译二进制随扩展分发：`tools/xaml-render/bin/Release/net10.0-windows/` 已入库并会打进 VSIX，**属于运行时依赖，不是构建产物**；发版时不要删除或重新生成，只有改了渲染器源码才需要重建：

```powershell
cd tools\xaml-render
dotnet build -c Release
```

## 核心概念

1. **用自定义编辑器，不补丁 VS Code** — `*.tree.md` 通过默认关联优先进入 `wispkit.treemd`，普通 Markdown 不变。可用「重新打开编辑器的方式…」或 `workbench.editorAssociations` 切换。
2. **宿主定路径，前端定交互** — webview 里的资源地址是 `vscode-webview://`，**反解不出真实路径**；所以媒体右键只上报「第几个元素 + 类型」，路径与源码由宿主回 Markdown 原文里取，图片再用 `alt` 交叉校验。详见 [架构](docs/architecture.zh-CN.md)。
3. **渲染走内置管线，不自己实现 Markdown** — 用内置引擎的隐藏命令 `markdown.api.render`，这样第三方 `markdown.markdownItPlugins`（mermaid、katex）自动生效；内容更新后在 `window` 派发 `vscode.markdown.updateContent` 让前端脚本重渲染。详见 [视图与交互](docs/views-and-interaction.zh-CN.md)。
4. **只读 = 不加载，不是禁编辑** — 只读预览读文件头若干字节、按行截断，不构建 `TextDocument`、不整份进内存；右下角「解锁编辑」切回原生编辑器。详见 [配置参考](docs/configuration.zh-CN.md)。
5. **断言要咬结果，不是咬"规则存在"** — 仓库踩过只验证"CSS 规则写了"却漏掉真 bug 的坑；现存测试尽量断言"点完之后发生了什么"。详见 [构建与验证](docs/build-and-verify.zh-CN.md)。
6. **3D 浏览只解析拓扑，不移植 Mermaid 渲染器** — 宿主从 Markdown 或独立 `.mmd` 抽出图元素的节点 / 边，前端用 three.js + 自研布局画 3D；不追求与 Mermaid 主题逐像素一致，换来离线（three.js 打进本地 bundle）、可单测的布局与零 CDN。素材见 [`demo/R8-graph3d/`](demo/R8-graph3d/README.md)。
7. **自定义资源管理是工作区里的普通 JSON** — 虚拟组只用于命名归类、不对应磁盘；文件夹用 `${workspaceFolder}` 占位符保存；增删改移即时写入 `.WispkitView/resource-tree.json`（同目录临时文件 + rename），外部编辑后点刷新重载。详见[视图与交互](docs/views-and-interaction.zh-CN.md#自定义资源管理wispkitresourcetree)，素材见 [`demo/R9-resource-tree/`](demo/R9-resource-tree/README.md)。

## 安全边界

- **Markdown / XAML 视图沿用内置 Markdown 预览的 Strict 级 CSP**（`nonce` + `cspSource`，无 `unsafe-inline`），第三方预览脚本按该策略编写即可正常工作。
- **HTML 视图是宽松 CSP**（放行内联脚本与 http(s) 资源）—— 浏览 HTML 本身就需要页面自带脚本能跑，风险等级与内置 Simple Browser 相当。**不要用它打开不可信来源的 HTML。** DSH 的 HTML provider 还会把页面放进不带 `allow-same-origin` 的沙箱 iframe，页面脚本无法触达同源 DSH API 或会话（独立端仍是同源页面）。
- 媒体「另存为」与 XAML「保存」都写回**用户主动指定的路径**，不覆盖原文件之外的任何位置。

## 文档

| 想了解 | 读 |
|---|---|
| 扩展承诺了什么、每一项按什么判定 | [需求与验收判据](docs/requirements.zh-CN.md) |
| 质量目标、测试层级与各自盲区、合并门禁、缺陷分级 | [测试与质量约束](docs/test-and-quality.zh-CN.md) |
| 分层核心、模块职责、三个宿主（VS Code、独立本地 Web/CLI、DSH 插件）、一次完整数据流、能力矩阵 | [架构](docs/architecture.zh-CN.md) |
| 自定义编辑器、自定义资源管理、子树面板与 3D 图浏览的交互、手势、消息契约；独立端页面与 DSH 插件交互 | [视图与交互](docs/views-and-interaction.zh-CN.md) |
| 19 个配置项的字段级参考、`Wispkit.json`、工具占位符 | [配置参考](docs/configuration.zh-CN.md) |
| 安装、升级与排查三类交付物（VSIX / CLI tarball / DSH tarball） | [安装与部署](docs/installation.zh-CN.md) |
| 构建、测试、独立端 Edge E2E、DSH 插件自检与隔离真机 DSH 证据、真机探针、打包安装 | [构建与验证](docs/build-and-verify.zh-CN.md) |
| 使用独立本地 Web/CLI 工具、DSH 插件，以及每个宿主能做什么、不能做什么 | [架构 → 多宿主架构](docs/architecture.zh-CN.md#多宿主架构)；[`packages/wispkit-dsh/README.md`](packages/wispkit-dsh/README.md) |
| 做不到的事、没验证过的事 | [已知限制与未验证项](docs/limitations.zh-CN.md) |
| 一步步是怎么做出来的、每个真实踩过的坑 | [开发过程与踩坑](docs/development-notes.zh-CN.md) |
| 参与贡献、报告安全问题、社区准则 | [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) |

**文档纪律**：`docs/` 下每篇主题都有英/中/西三个版本，**任何修改必须在同一次改动里同步更新三份**（语言变体是忠实翻译，不是摘要）。只有两份内部工程记录按设计仅中文：`docs/development-notes.zh-CN.md` 与 `docs/nodejs-spec-refactor.zh-CN.md`（后者不进 VSIX）。未验证项一律在[已知限制](docs/limitations.zh-CN.md)显式标注，不当作设计保证陈述。

## 维护本仓库

**[需求与验收判据](docs/requirements.zh-CN.md)是「这个扩展承诺了什么、每一项按什么判定」的唯一权威来源。** 任何其他文档与它冲突时，以需求页为准，那份文档即为缺陷。

| 如果你改了 | 你必须同时更新 | 因为 |
|---|---|---|
| 任何用户可见的行为 | [需求与验收判据](docs/requirements.zh-CN.md)里对应的 `R` / `AC` 条目 | 需求先于实现；文档落后于行为是缺陷，不是待办事项 |
| 任一视图的交互或手势 | [视图与交互](docs/views-and-interaction.zh-CN.md)与该视图的 `demo/R<n>-*/` 素材 | 一条判据只有能被下一个读者回放才值得写 |
| 任何配置项 | [配置参考](docs/configuration.zh-CN.md)与每一份 `package.nls*.json` 语言包 | 配置键是外部契约；静默改名会破坏用户的既有配置 |
| 测试数量、VSIX 体积或任何实测结果 | [测试与质量约束](docs/test-and-quality.zh-CN.md) **以及** [构建与验证](docs/build-and-verify.zh-CN.md) | 数字必须来自实际运行过的命令，不能来自估算；门禁与数字分处两份文档，必须一起动 |
| 任何文档 | 中文与西班牙语版本，**必须在同一次改动内** | 单一语言的文档本身就是缺陷 |
| 新增一个视图或能力 | 先在[需求与验收判据](docs/requirements.zh-CN.md)里分配 `R` 编号，再写实现 | 编号是需求的身份证；事后补编号会让素材映射变成追溯性的 |
| 某个宿主的能力、独立端页面或 DSH 注册项 | [宿主能力矩阵](docs/architecture.zh-CN.md#宿主能力矩阵实现与验证状态)、对应的[已知限制](docs/limitations.zh-CN.md)条目与内部重构记录 | 「完整 / 基础 / 未实现」只有写明证据才值得写，三份清单不能分叉 |

上面这张主题表与[文档索引](docs/index.zh-CN.md)里的主题表也必须一起改：索引可以把一个主题拆成更细的行，但同一个主题不能只出现在其中一张表里。

## 构建与实测环境

> 下方实测数据是历史基线，不代表本次集成的测试结果或包体积。

| 项 | 值 |
|---|---|
| Node / npm | `^22.22.2 / ^24.15.0 / >=26` · Windows CI: Node 24.24.0, pnpm 12.4.1, .NET SDK 10 |
| TypeScript | 5.7 |
| esbuild | 0.24（12 个 webview bundle + CJS 扩展入口 `out/extension.cjs` + 自包含 CJS `out/wispkit.cjs`；`graph3d` 单独压缩；复制 `out/web/mermaid-lib.js`） |
| 类型检查 | `npm run typecheck` = `tsc --noEmit && tsc -p tsconfig.tests.json` —— `src/` 与 `tests/` **均 0 错**（实测）；`npm run typecheck:tests` 是后半段的独立别名，同样退出 0。历史 363 个夹具类型错误已修复，测试类型检查现已纳入主门禁 |
| 测试 | vitest + jsdom，**1,680 passing**，**146 个测试文件**，0 失败（unit：application 30/192、adapters 29/180、ui 7/32、composition 2/10、regression 72/1,202；contract 6/64） |
| 独立端 E2E | `npm run test:e2e` —— 退出码 0，**11 个阶段**，`tests/e2e/artifacts/` 下 **6 张截图已刷新**（随机回环端口）；子树断言真实行数据（`rows > 0`），资源树断言完整 `addGroup → rename → export → import → remove` 往返，主题断言真实 `emulateMedia({ colorScheme: 'dark' })` 响应；`/favicon.ico` 回 204，脚本打印任何 404 响应 URL 列表（本次为空），并断言所有非 favicon 控制台/页面错误为 0 |
| DSH 插件 | `wispkit-dsh` 自检 **24 passed / 0 failed**（共享页面/允许根、DSH 鉴权与同源 POST 校验、`host/core.js` + `host/pure.js` + 全部 `media/`、10 个可编辑 provider、3 个工具、一个侧栏面板（含面板内设置模态框））；隔离可见 DSH + Edge + UIA 验收 **56/56 步**，覆盖 10 个 provider、默认打开格式、`note.txt` 不被劫持、资源 CRUD/资源管理器添加/存储器卡片、3D/子树/对比工具、菜单、先切文本再用 Wispkit 打开、Markdown 编辑经宿主桥保存、Markdown/HTML 链接 IDE 内跳转、设置面板默认值、全高主题中文页面、正文内 Mermaid、命令面板、刷新与 UIA；运行运行日志仅记录到已知上游 `open.ensure` 500；浏览器控制台错误为 0，所有步骤通过。fork 新 API 已由上游 `selftest-extensions2` 142 项检查验证；旧 v2 汇总 16/16 + 可编辑探针 16/16 作为历史 —— 未自动化部分见已知限制 |
| 3D bundle | `out/web/graph3d.js` 约 837 KB（856,982 字节，含 three.js，minified） |
| 界面语言 | 英文 / 简体中文 / 西班牙文，各非中文词表 **958 条消息键**（EN 与 ES 键集合完全一致）；清单包各 92 个键 |
| lint | eslint 9，**0 error、6 warning**（`curly`，都在测试里） |
| VSIX | **77 个归档文件 / 2.99 MB**（`npm run package` → `dist/wispkit-0.2.20.vsix`；`docs/` 33、`out/` 27 = `extension.cjs` + `wispkit.cjs` + `out/web/` 下 25 个、`tools/` 5、`resources/` 1；`packages/`、`media/`、`tests/`、`src/` 均排除） |
| CLI 发行包 | **28 个文件 / 约 1.5 MB**（`npm run package:cli` → `dist/wispkit-cli-0.2.20.tgz`；`wispkit.cjs` + `web/` 25 个文件 + 清单 + README；`tools/acceptance/check-cli-install.mjs` 验证临时前缀全局安装与 `wispkit web` 首页/鉴权） |
| DSH 发行包 | **38 个文件 / 约 1.6 MB**（`npm run package:dsh` → `dist/wispkit-dsh-0.1.0.tgz`；`host/core.js` + `host/pure.js` + `client.js` + `media/` 全部资源 + `demo/` + `xaml-render/` + 清单 + README） |
| 独立端可见 Edge | `node tools/acceptance/standalone-visible.mjs` —— **23/23**（video/Range、HTML、XAML PNG、`.lnk` 保存、`.exe`、子树、存储器/资源树 UI、对比、鉴权/UIA、控制台/404 卫生） |
| 实测 VS Code | **1.151.1、1.137.0、1.71.2**：第四轮真实 GUI 验收（`tools/acceptance/vscode-gui.mjs`）各 **21/21 步**通过——9 个自定义编辑器 + 2 个视图、只读关联与重载后原生拦截，各 13 张 CDP 截图 + Windows UIA 快照（`tests/artifacts/acceptance/real-host/vscode-*`）；重构前的 1.137.0 真机探针仍作历史证据保留 |

## 界面截图

截图取自真实 VS Code 1.137.0 的扩展开发宿主，素材是仓库自带的 `demo/`。

**Markdown 视图** —— drawio 图块渲染、目录导航、编辑开关与「Wispkit Markdown」徽标：

![Wispkit Markdown 视图：drawio 图块渲染、目录导航与编辑开关](docs/images/wispkit-markdown.png)

**XAML 视图** —— 源码高亮与渲染结果并排，状态行给出根类型、尺寸与承载模式：

![Wispkit XAML 视图：源码高亮与渲染并排](docs/images/wispkit-xaml.png)

**图片视图** —— 默认滚轮缩放（无需按 Ctrl）、右键拖动平移，标尺用于核对缩放比例：

![Wispkit 图片视图：滚轮缩放与拖动平移](docs/images/wispkit-image.png)

**只读文本视图** —— 只加载文件头（默认 64 KB / 800 行），右下角「解锁编辑」切回原生编辑器：

![Wispkit 只读文本视图：只加载文件头并可解锁编辑](docs/images/wispkit-readonly.png)

**子树浏览** —— 多列（名称 / 大小 / 类型 / 修改时间 / 创建时间）、列宽可拖，右侧是选中条目的文件操作分组。支持拖放：文件拖入会问**复制 / 移动**，树内（含左右两个子树面板互拖）按住 **Ctrl** 拖动条目则直接**移动**、不再询问；文本 / HTML / 图片等会问**存储类型与名称**；条目可直接拖出到桌面 / 资源管理器（系统文件拖入直接拖即可，不需要按 **Shift**）：

![Wispkit 子树浏览：多列视图与文件操作分组](docs/images/wispkit-subtree.png)

## 实测过的行为

前面一组（到自定义资源管理为止）是架构重构**之前**在真实 VS Code 1.137.0 窗口里记录的历史实测，没有对重构后的 CJS bundle 重跑；以下各行是 2026-12-26 与 2026-12-28 对等轮为新宿主测得的：

| 验证项 | 结果 |
|---|---|
| Markdown 媒体右键菜单 | 图片 4 项 / mermaid 3 项 / drawio 4 项全部出现；点击后剪贴板拿到正确原文 |
| 3D 图浏览（VS Code 1.137.0 真机 + 打包 VSIX 复验） | 右键 / 命令面板入口、重复打开只 reveal、标题计数、左右 15%–85% 分栏、合并与 `Esc`、间隔 0.25×–3×、刷新、重置视角、左键旋转 / 右键平移 / 滚轮缩放、窗口自适应全部通过；扩展宿主与 webview 0 异常 |
| Mermaid 文件浏览（VS Code 1.137.0 开发宿主真机） | 双击 `demo/R8-graph3d/04-standalone.mmd` 由 `wispkit.mermaid` 接管并渲染出 SVG；状态栏 `流程图 · 6 节点 · 6 边`；资源管理器右键菜单出现「3D 可视化浏览」；刷新后仍渲染出 SVG；「源码」在侧边打开普通文本编辑器；从预览页打开 3D 后下拉为 `订单处理 · 流程图 · 6 节点 / 6 边` |
| drawio 就地编辑 | 抽出代码块 → 临时文件 → 保存后按内容重新定位回写，逐字一致 |
| XAML 渲染（`Common.Resources` 真实控件，带 `x:Class` 与 `Binding`） | **6/6 渲染成功**；`Work.xaml` 目视确认为「▶ ⏸ ⏹」按钮组 |
| XAML 端到端 webview | 自动发现 3 个程序集 → `ok:true` → 图片加载 102×49 → 27 行源码 → CSP 违规 0 / 脚本错误 0 |
| 子树图标与资源管理器一致性 | 真机 CDP 对照 6 个文件（`.md`/`.json`/`.mjs`）**全部一致**；修复前 3 个是通用 `file.svg` |
| 编辑段回车 | 单个回车补成空行 → 渲染出新段落；`Shift+回车` 为段内换行 |
| 图片 / 视频浏览（VS Code 1.137.0 真机 + CDP 探针） | SVG / WebP / AVIF 解码成功；SVG 滚轮放大改布局尺寸（400→440px）不变糊；HEIC 显示解码失败兜底；MP4 元数据 160×90 / 2s 且播放时 `currentTime` 前进；损坏 MKV 显示错误码 4 兜底；「复制路径」写入剪贴板；探针 **17/17** |
| Markdown 缩放 / 查找 / 大文档性能（VS Code 1.137.0 开发宿主真机 + CDP 探针 12/12） | 243 KB、400 段标题、100 张表格、27 张 mermaid 的文档自动虚拟化；27 张图全部正常渲染且不被虚拟化跳过；工具栏逐级缩放与 Ctrl+0 复位生效；Ctrl+F 命中 2416 处并走 CSS Highlight API（DOM 中 0 个 mark），上一个/下一个计数正确；点目录远跳落点 0.04 px，200% 缩放下 0.75 px |
| 自定义资源管理（VS Code 1.137.0 真机 + 打包 VSIX 复验） | 活动栏 / 空树提示、标题栏六入口、资源管理器右键添加、任意层级增删改移、内部与外部拖拽、环拒绝、打开子树、虚拟组点击提示、三种异常状态、刷新状态保持、外部删除警告、配置切换、外部编辑后刷新、非法 JSON 不覆盖、导入 / 导出 / 打开 JSON 全部通过；扩展宿主与 webview 0 异常 |
| 独立本地 Web / CLI（Node v24.24.0 + 系统 Edge headless，`npm run test:e2e`） | 在随机回环端口启动 `out/wispkit.cjs web`；外壳 + 文件树；Markdown 标题/正文/工具栏；`POST /api/message` 的 `wispkit.save` 返回 `ok: true` 且磁盘文件确实被改写（API 级，不是 UI 点击）；图片 `naturalWidth > 0`；只读文本；3D canvas 已创建；Mermaid 库已加载；**子树表格渲染出真实行（`rows > 0`）**；**资源树经 `/api/resource-tree` 的完整 `addGroup → rename → export → import（replace）→ remove` 往返**（随后导出不再包含导入节点，存储位于 `<root>/.WispkitView/resource-tree.json`）；`page.emulateMedia({ colorScheme: 'dark' })` 后主题读回 `dark`。退出码 0，11 个阶段，6 张截图已刷新；输出包含 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0` —— `/favicon.ico` 回 204，任何 404 响应 URL 会被打印（本次没有），其它所有控制台/页面错误断言为 0。对等轮补项（未由该 headless 脚本断言，适用处由契约/单测覆盖）：`data-line` Markdown 注入 → 段落编辑可用、`wispkit.requestSource`、`wispkit.renderXaml`、`wispkit.binary.openTarget`、`/api/health`、`/api/storage`、`/api/wispkit-view`、`basePath` 挂载、`window.__wispkitBridge`、存储器页工具栏/行内动作；可见 Edge 仍为 **23/23** |
| 独立端安全加固（21 条契约 + 源码核对） | `tests/contract/http/security.test.ts` **21/21**：`delete` 绝对路径/`../` 逃逸被拒且文件未删；`rename` 名称含 `../` 或绝对路径被拒；`moveTo`/`drop`/`cut`/`copy` 根外源被拒；系统打开根外被拒；根内写入 `tools.json` 并发起带 `label`/`command` 的工具请求仍被拒且不执行；`saveText` 经根内指向根外的文件符号链接被拒；`newFile` 目标为符号链接被拒；`saveText`/`newFile` 写入保留目录 `.wispkit` 或 `.WispkitView` 内被拒；`.WispkitView` 或 `.wispkit` 为 junction / 符号链接时资源树与 XAML 服务写入被拒（`safe-dir.ts`，403 / `UnsafePath`）且不在根外创建文件；保留目录及其文件也不得作为 `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` 的源；`newFile`/`newFolder` 在根内创建 `root/dir1` 与 `root/dir1/child`；根外目录被拒；`/view` 根外被拒；根内图片正常加载、根外图片被拒；Mermaid 页 `</script>` 与 `<img>` 被转义。所有 `subtree.fileAction` 源/目标、`saveText`/`newFile`/`newFolder` 父目录、`graph3d.refresh` 的 `filePath`、`systemTerminal` folder、本地 `openExternal`/`copyPathToClipboard` 路径都经 `realpath` + 根校验；条目名拒绝分隔符/`..`/绝对路径/NUL；写入拒绝符号链接目标；`newFile`/`newFolder` 拒绝已存在目标；JSON 请求体上限 2 MiB → 413；**独立端已禁用自定义工具执行**——`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 文件、不启动工具进程 |
| 独立端 `.lnk` 保存（Windows 真机 smoke + `tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条） | Windows 上把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并成功读回。单测：非 Windows 明确报错（`只有 Windows`）、越界路径被拒、坏字节解析失败、Windows 成功且 `ShortcutWriter` 收到目标路径改动、无改动返回 `info` 且不调用 writer。复用 `PowerShellShortcutWriter` / `diffShortcutEdits`；路径经根 `realpath` 白名单校验。不是浏览器 E2E 点击；非 Windows 仅单测 |
| DSH 插件 `wispkit-dsh`（自检 + 隔离可见 DSH + Edge + UIA，`tests/artifacts/acceptance/real-host/dsh-visible/`） | 自检 **24/24**（共享页面/允许根、DSH 鉴权与同源 POST 校验、`host/core.js` + `host/pure.js` + 全部 `media/`、10 个可编辑 provider、3 个工具、资源管理面板、菜单/命令、自定义 API 使用）。隔离可见 DSH 验收 **56/56 步**（`tools/acceptance/dsh-visible.mjs`）：8 个格式自动 provider + `wispkit.readonlyAuto`（全局只读兜底）+ 仅显式 `wispkit.text` 注册；默认打开 markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe`；`note.txt` 不被劫持；旧的仅 3D 面板已移除；资源 CRUD + 资源管理器添加 + `.WispkitView/resource-tree.json`；存储器设备枚举；3D/子树/对比工具；资源管理器与标签菜单；先切文本再重新用 Wispkit 打开；Markdown 编辑经 DSH Host 桥保存；命令面板；刷新；UIA 窗口 + 后代节点。运行日志仅记录到已知上游 `open.ensure` 500；所有步骤通过，浏览器控制台错误为 0。旧隔离可见 DSH v2 汇总 16/16 + 上游可编辑探针 16/16 作为历史；Electron 原生快捷键（Web 形态无 Electron 宿主）与隔离 profile 外安装仍未自动化 |

没有一行是估计。未验证项（包括新宿主没有覆盖的部分）集中列在 [已知限制与未验证项](docs/limitations.zh-CN.md)。

## 已知限制（摘要）

1. **没有编辑器↔预览的滚动同步**（不实现滚动同步协议）；目录导航的高亮与定位不依赖它，`data-line` 只用于定位段落就地编辑的源码区间。
2. **Simple Browser 无法被接管** —— 它是命令创建的 webviewPanel，不走 customEditors 竞争。
3. **XAML 是静态快照**：无 DataContext、不跑事件处理器、不启动消息循环；`App.xaml` 与 `BlazorWebView` 场景没有可视内容（后者空白是**正确**的）。
4. **段落编辑框无语法高亮**：它是纯 `<textarea>`，换来与正文的行对齐和零依赖。
5. **子树视图的 `atime` 与 POSIX 权限位恒为 `-`** —— VS Code 的 `FileStat` 不暴露这两项。
6. **字体形态的图标主题（如 Seti）不回退**：子树图标走自绘 sprite，只有 SVG 形态的主题会被解析。
7. **3D 浏览只做拓扑**：不还原 Mermaid 主题与样式；未支持图种按行串成链兜底；每篇最多 200 个图元素、单图最多 600 个节点；需要 WebGL。
8. **自定义资源管理**：虚拟组不对应磁盘；工作区外绝对路径换机失效；没有文件监听，外部编辑要手动刷新且最后写入者获胜；符号链接 / 断链已于 2026-10-26 完成真机验证，无权限目录的边界（本地 NTFS 上 stat 仍成功）见限制页；多根工作区已于 2026-10-26 完成真机验证（见限制页）；远程 / 虚拟文件系统方面，本机没有 Remote-SSH / WSL / Dev Containers / Remote Tunnels 环境，原子写只在 SMB 回环共享上检查过（见限制页未验证第 13 条）。
9. **HEIF / HEIC 与部分视频容器不能内嵌解码**：解码交给 VS Code 的 Chromium 内核；HEIF 需要 libheif（数 MB），TIFF / JXL / MKV / AVI / WMV / FLV / RMVB 多数没有内核解码器。按「不加大依赖」的约定，这些格式只给「系统默认应用 / 播放器打开」兜底；MP4（H.264/AAC）与 WebM（VP8/VP9）可以真正播放。
10. **独立本地 Web/CLI 宿主是子集，不是 VS Code 的替代品**：VS Code 生态集成（`markdown.api.render` / 第三方预览脚本 / drawio、`vscode://` 链接、扩展命令、拖出到资源管理器、另存为 / drawio 宿主动作）不可用；Markdown 正文不注入第三方贡献脚本，但 Mermaid 围栏由随包库渲染；数学公式、代码高亮主题与 drawio 未打包；HTML 是同源提供的宽松 CSP 页面（没有 iframe 沙箱，**只打开可信 HTML，绝不把会话 token 暴露给不可信内容**）；只读页面先读整份文件再截断预览；`.lnk` 改写只在 Windows 可用（非 Windows 返回明确错误；路径经根 `realpath` 白名单约束）；XAML 只在 Windows 且找到随包 `.NET` 渲染器时渲染；存储器只读列出设备/挂载点，资源树与存储器页面为基础级（无占位符、文件夹状态警告、拖放或外部监听，无 OS 挂载/卸载，新工具栏按钮未被 23/23 可见脚本逐项点击；第 35–40 条）。可用能力包括段落就地编辑（注入 `data-line` + `wispkit.requestSource`）、XAML 经 `wispkit.renderXaml` 重渲染、共享 `.WispkitView/resource-tree.json`、`/api/health`、`/api/storage`、`/api/wispkit-view`、`basePath` 与 `window.__wispkitBridge`。服务端加固：每个文件动作路径与 `/view`、`graph3d.refresh`、`systemTerminal`、`wispkit.binary.openTarget`、本地打开/复制都经 `realpath` + 允许根校验（支持多根），rename/new 名称拒绝分隔符/`..`/绝对路径/NUL，写入拒绝符号链接目标，服务保留目录 `.wispkit` 与 `.WispkitView` 拒绝用户文件写入，`newFile`/`newFolder` 拒绝已存在目标，JSON 请求体上限 2 MiB → 413，Mermaid 标题/源码转义。**独立端已禁用自定义工具执行**：`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 文件、不展开模板、不启动进程（第 40 条）。
11. **DSH 插件已与独立端对等，但有 DSH 专属限制**：`wispkit-dsh` 把共享独立端路由挂载到 `/wispkit`（要求 DSH 会话鉴权；非 GET 同源 `Origin`/`Sec-Fetch-Site` 校验；允许根来自 DSH `workspaceRegistry` + `WISPKIT_ROOTS`/`WISPKIT_ROOT`，回退 `demo/`；多根 realpath 校验；写入保留 `.wispkit` 与 `.WispkitView`），注册 13 个可编辑文档 provider：11 个格式自动（`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`、`wispkit.mermaid`、`wispkit.image`、`wispkit.video`、不带 `allow-same-origin` 的沙箱 `wispkit.html`、`wispkit.xaml`、`wispkit.shellLink`、`wispkit.executable`）+ `wispkit.readonlyAuto`（auto、优先级 50；仅在 `wispkit.toggleReadOnly` 打开全局只读开关后匹配非格式文件，默认关闭）+ 仅显式 `wispkit.text`、4 个工具（`wispkit.convert`, `wispkit.graph3d`、`wispkit.subtree`、`wispkit.compare`）、`Wispkit 资源管理` 面板（`自定义资源管理` / `存储器`），以及对齐的 `explorerEntry` / `explorerBlank` / `tab` 菜单与命令。设置在 `Wispkit 资源管理` 面板头部（齿轮按钮弹出 `Wispkit 设置` 模态框；命令 `wispkit.settings.open` 打开同一模态框）：默认开启「在 IDE 内打开链接」，通过 `wispkit.resolveLink` 与 `openDocument(path, { line, column })` 把 Markdown/HTML 相对链接和 `vscode://file/...`（含行号）直接在当前 DSH IDE 内打开，关闭设置后回落系统默认程序；同面板可切换全局只读并查看允许根目录。独立端/DSH 的 Markdown 用随包 Mermaid 库渲染 Mermaid 围栏，页面跟随所选主题与 DSH/浏览器语言（中文界面），文档/工具/面板 iframe 铺满宿主高度；面板采用两列存储器卡片布局，根外挂载按钮禁用并给出明确提示，系统终端经共享启动器适配器启动。它需要我们的 `dsh-ide-code` fork（`feat/extension-api`；`auto`、`openDocument`、`openTextDocument`；上游 `selftest-extensions2` 142 项检查）；原版 `dsh-ide-code` 若缺少 `openDocument`/`openTextDocument`，仍可使用 4 个工具、资源管理面板与 3D/`.lnk`/`.exe` 菜单，仅可编辑 provider/命令/菜单会被能力探测跳过。剩余限制：HTML 沙箱失去同源 API / cookie / localStorage；无第三方 Markdown 预览 / drawio（数学公式、代码高亮与扩展脚本未打包）；可编辑文档无自动保存 / 草稿 / 会话 / LSP / AI / 外部重载，`openTextDocument` 对脏标签返回 `false`；资源树无占位符 / 文件夹状态警告 / 外部监听，不支持从 DSH 资源管理器拖入；存储器无 OS 挂载/卸载；自定义工具仍禁用；没有 VS Code 集成终端 / 编辑器标题 / 行内图标 / 在 VS Code 中打开；Wispkit 设置模态框提供常用选项（不是完整 VS Code 设置 UI）。自检 **24/24**；可见 DSH 验收 **56/56**（日志仅记录已知上游 `open.ensure` 500；所有步骤通过，浏览器控制台错误为 0）；Electron 原生快捷键与隔离 profile 外安装仍未自动化（第 41–42 条）。
12. **验证边界**：重构后的 VSIX 已在真实 VS Code 1.151.1 / 1.137.0 / 1.71.2 GUI 中安装并打开 9 个自定义编辑器、2 个视图与只读模式（各 21/21 步）；独立端可见 Edge 验收 23/23；隔离可见 DSH 验收 56/56（见[构建与验证](docs/build-and-verify.zh-CN.md)）。仍缺：Linux/macOS 适配器真机、部分深度交互（见未验证第 24–29 条）、独立端存储器工具栏按钮的逐项点击。类型检查已不再是缺口：`npm run typecheck` 同时包含 `src/` 与 `tests/`，均为 0 错。

完整 42 条能力限制与 29 项未验证清单见 [已知限制](docs/limitations.zh-CN.md)。

## 许可证

MIT，见 [LICENSE](LICENSE)。欢迎贡献——见 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告；社区准则见 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
