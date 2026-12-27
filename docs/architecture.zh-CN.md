---
type: Guide
title: 架构
description: VS Code 扩展、独立本地 Web/CLI 宿主与 DSH 插件共用的分层架构、各模块职责、一次完整数据流、3D 可视化的宿主/前端分工以及关键设计权衡
tags: [architecture, vscode-extension, webview]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# 架构

**English** | [中文](architecture.zh-CN.md) | [Español](architecture.es.md)

> 本页反映 `refactor/nodejs-spec` 收尾后的真实目录树：`src/` 顶层只剩 `application/`、`adapters/`、`composition/`、`ui/` 与 `main.ts`。旧根 `*Provider.ts`、旧域目录、兼容 shim 与 `src/test` 均已删除。决策记录与破例台账见内部文档 [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md)（仅中文）。

## 分层

Wispkit 是「一个核心、三个宿主」。VS Code 扩展与独立本地 Web/CLI 工具由同一棵 `src/` 源码打成形制不同的两个 CJS 单文件；DSH 插件的 Host/Client 源码在 `src/adapters/inbound/dsh/`，发布包壳在 `packages/wispkit-dsh/`（构建暂存到 `out/dsh-plugin/`），复用 graph3d 纯逻辑与前端 bundle，但不进 VSIX。

```text
src/
  main.ts                         独立端入口：装配运行时并调用 CLI 适配器
  adapters/
    inbound/vscode/entry.ts       VS Code 入口（物理 14 行：4 行注释 + 8 行代码）：委托给 composition/vscode.ts
    inbound/vscode/**             VS Code 入站适配器：9 个编辑器、面板、树视图、命令、设置
    inbound/cli/**                参数解析、帮助/版本呈现、运行循环与退出码
    inbound/http/**               回环 HTTP 服务、路由、鉴权 / 路径守卫 / Range 中间件、各视图 handler
    inbound/dsh/**                DSH Host / Client 源码（Cordis 插件 + 浏览器客户端）；构建暂存到 out/dsh-plugin/
    outbound/**                   VS Code、node:fs、node:child_process、系统打开、存储探测、.NET 渲染器、剪贴板
  application/
    <domain>/                     用例、模型、DTO、端口与错误；不 import vscode、Node 内置模块或任何 npm 包
    shared/                       bytes、pathOps、系统终端计划、媒体格式/解析、i18n 词表
    standalone/                   CLI 与 HTTP 适配器共用的视图路由与根目录守卫用例
  composition/                    vscode.ts、standalone.ts、domains/* 工厂、container.ts、config.ts
  ui/                             可在浏览器安全运行的页面构造器与外壳模板；不 import vscode、Node 内置模块或 npm 包
media/                            手写 webview 前端、共享组件、服务端页面用到的脚本与样式（只留源码；esbuild 产物统一到 out/web/）
packages/wispkit-dsh/             独立包 wispkit-dsh 的发布壳（DSH / dsh-ide-code 宿主）；不进 VSIX
```

各层及允许的依赖方向：

| 层 | 位置 | 可以依赖 | 禁止依赖 |
|---|---|---|---|
| 应用核心 | `src/application/**` | 其它 application 业务包的公开 `index.ts`（仅用例层）、`application/shared/**` | `vscode`、Node 内置模块、任何 npm 包、`adapters/`、`composition/`、`ui/` |
| UI 页面构造器 | `src/ui/**` | `application` 业务包公开出口与 `application/shared/**` | `vscode` 或 `@types/vscode`、Node 内置模块、npm 包、`adapters/`、`composition/` |
| 入站适配器 | `src/adapters/inbound/**` | `application` 公开出口、`application/shared/**`、出站端口类型 | 直接依赖出站实现；`composition/`（唯一例外是 VS Code 薄入口 `entry.ts`） |
| 出站适配器 | `src/adapters/outbound/**` | `application` 声明的端口与 DTO | `composition/` |
| 组合根与入口 | `src/composition/**`、`src/main.ts`、`src/adapters/inbound/vscode/entry.ts` | 所有层 | 无。这些是跨宿主的集中装配处：`composition` 是唯一跨宿主组合根，但适配器内部仍会 `new` 自己持有的轻量对象，也可按同方向引用其它适配器（约束的是依赖方向，不是「任何地方都不准 new」） |

`npm run check:arch`（dependency-cruiser，配置 `.dependency-cruiser.cjs`）扫描整棵 `src/`，出现越界或循环即失败；实测 **0 违规，227 个模块、686 条依赖**。这些规则是机械静态门禁而不是运行时沙箱，与 `src/application/**`、`src/ui/**` 的 ESLint strict 规则以及下面的 vitest 测试层互相补充。破例台账（EX-01 至 EX-06）见 [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md)。

## 入口与构建格式

源码全仓 ESM：`package.json` 声明 `"type": "module"`；`tsconfig.json` 为 `module: NodeNext`、`moduleResolution: NodeNext`、`verbatimModuleSyntax: true`、`strict: true`、`noUncheckedIndexedAccess: true`；相对导入一律带 `.js`。

| 产物 | 来源 | 格式 | 消费者 |
|---|---|---|---|
| `out/extension.cjs` | esbuild 从 `src/adapters/inbound/vscode/entry.ts` 打包 | CJS，`platform: node`，`target: node18`，bundle，`external: ['vscode']`，无 sourcemap | VS Code 扩展宿主；`package.json#main` 指向它 |
| `out/wispkit.cjs` | esbuild 从 `src/main.ts` 打包 | CJS，`platform: node`，`target: node18`，**自包含**（运行时依赖 `markdown-it`、`diff`、`mermaid` 全量内联），带 shebang，无 sourcemap | Node 上运行的独立 `bin.wispkit` 入口 |
| `out/**/*.js` | `tsc -p ./` | ESM | 只供测试与 Node 宿主；不进 VSIX（`out/**/*.js` 与 `out/node/**` 均被忽略） |
| `out/web/*.js` | esbuild 从 12 个前端入口打包 | IIFE，`platform: browser`，`target: es2020`；只有 `graph3d` 开压缩 | VS Code webview 与独立端页面里的 `<script src>` |
| `out/web/mermaid-lib.js` | 从 `node_modules/mermaid/dist/mermaid.min.js` 复制 | 浏览器 UMD 库 | 独立端 `.mmd` 页面（`window.mermaid.render`） |

`npm run compile` 依次跑两段。独立端的页面资源由 HTTP 适配器从 bundle 旁边的 `out/web/` 目录提供（`mediaRoot = path.join(__dirname, 'web')`）。

## 应用业务包与对应的 UI

| 业务域 | 应用包（`src/application/…`） | UI / 呈现（`src/ui/…` 或 `media/…`） | 说明 |
|---|---|---|---|
| Markdown | `markdown/` — 贡献聚合、`RenderMarkdown` 用例与渲染器端口 | `ui/markdown/{page,theme,mermaid-theme}.ts`、`media/markdown.js` | VS Code 经 `markdown.api.render` 端口渲染；独立端在 HTTP handler 里用 `markdown-it` 渲染正文并复用同一前端 |
| Mermaid | `graph3d/model/mermaid.ts` 拓扑解析同时供状态徽标复用 | `ui/mermaid/{page,status}.ts`、`media/mermaid.js` | VS Code 里 `.mmd` 的 2D 预览交给宿主内置 Mermaid 预览脚本；独立端加载 `mermaid-lib.js` |
| 图片 / 视频 | 仅 `shared/media/formats.ts`（格式分类） | `ui/image/page.ts`、`ui/video/page.ts`、`media/image.js`、`media/video.js` | 资源 URL 与消息处理留在适配器 |
| HTML | 除共享链接改写外无独立业务包 | `ui/html/page.ts`（CSP 包装）、`media/html.js` | 按设计使用宽松 CSP；链接路由在 `ui/shared/links/**` |
| XAML | `xaml/` — 渲染用例、输出解析、渲染器端口、错误 | `ui/xaml/{page,highlight}.ts`、`media/xaml.js` | 实际渲染是出站 `.NET` 进程；事实上仅 Windows 可用 |
| 只读文本 | `readonly/` — 预览/截断、关联、用例、端口 | `ui/readonly/{page,highlight}.ts`、`media/readonly.js` | VS Code 适配器经 `FsTextPrefixReader` 只读前缀；独立端的前缀读取器先读整份文件再把预览截断 |
| 3D 图 | `graph3d/` — `model/{markdown-elements,ascii,mermaid,mermaid-file,merge,layout,selection,sources,types,text-layout,node-image}.ts`、用例、节点图片读取端口 | `ui/graph3d/page.ts`、`media/graph3d.js` | 同一模型与 bundle 被独立端服务和 `wispkit-dsh` 复用 |
| 子树 | `subtree/` — `model/{columns,sort,config,explorer-commands,file-actions,drop,path,types,wispkit-view}.ts`、用例、端口 | `ui/subtree/{page,icon-theme}.ts`、`media/subtree.js` | VS Code 宿主端口封装 `workspace.fs`、终端、工具与图标主题 |
| 对比 | `compare/` — defaults、transfer、DTO、用例 | `ui/compare/page.ts`、`media/compare.js` | VS Code 适配器驱动 `vscode.diff` 与命令；独立端提供 `/api/diff` 与两个目录面板 |
| 资源树 | `resource-tree/` — `model.ts`、`paths.ts`、`storage-core.ts`、`transfer.ts`、`folder-state-cache.ts`、用例、端口 | `ui/resource-tree/presentation.ts` | VS Code 里是原生 TreeView（无 webview）；独立端渲染自己的 CRUD 页面 |
| 存储器 | `storage/` — `ListStorage` 用例、模型、存储探测端口 | 无（VS Code 里是 TreeView） | 探测实现：出站 `storage/{windows,darwin,linux}-storage-probe.ts` |
| 快捷方式 / 可执行文件 | `shell-link/` — model、policy、rewrite、ports、用例；`executable/` — PE 模型、用例 | `ui/binary-view/{describe,page}.ts`、`media/binary.js` | 解析可移植；快捷方式改写与真实图标只在 Windows 存在 |
| 独立宿主 | `standalone/` — 视图路由（`model.ts`）、根目录守卫、运行时端口、DTO/错误 | `ui/standalone/{shell,theme}.ts`、`media/standalone.js` | 由 `adapters/inbound/cli/**` 与 `adapters/inbound/http/**` 共用 |
| 共享 | `shared/{bytes,path-ops,system-terminal}.ts`、`shared/i18n/**`、`shared/media/{formats,parse}.ts` | `ui/webview/{csp,i18n}.ts`、`ui/shared/{html,links/target,links/rewrite}.ts` | 最小跨域原语；`shared` 不得依赖任何业务包 |

## 适配器与组合根

**VS Code 入站（`src/adapters/inbound/vscode/`）：**

| 文件 | 职责 |
|---|---|
| `entry.ts` | 物理 14 行（4 行注释 + 8 行代码；仍 ≤30）：只做 `vscode` 类型导入并委托 `activateVscode` / `deactivateVscode`，不承载业务判断 |
| `markdown/markdown-editor-provider.ts`、`markdown/media-actions.ts` | Markdown 视图的 `CustomEditorProvider`；经注入的用例渲染，处理 render / save / 媒体动作 / drawio 消息；媒体右键菜单的宿主侧 |
| `mermaid/mermaid-editor-provider.ts` | `.mmd` / `.mermaid` 自定义文本编辑器；把源码交给内置 Mermaid 预览脚本，并接源码 / 3D 入口 |
| `html/html-editor-provider.ts`、`image/image-editor-provider.ts`、`video/video-editor-provider.ts` | 宽松 CSP 包装页与链接路由；图片视图（webview URI、解码失败兜底、外部打开 / 复制路径）；视频视图（`<video>`、系统播放器兜底） |
| `xaml/xaml-editor-provider.ts`、`xaml/render-session.ts` | 读写 XAML 源码、调用渲染用例、回传 PNG 与状态 |
| `readonly/{readonly-editor-provider,intercept,state,read-preview}.ts` | 只读编辑器 provider、原生标签拦截、全局模式状态与状态栏、预览读取路径 |
| `subtree/{subtree-panel,wispkit-view-command}.ts` | 子树 webviewPanel（懒加载、排序、文件操作、工具、系统终端启动）；`wispkitView.open` 命令 |
| `graph3d/provider.ts` | 3D webviewPanel `wispkit.graph3d`：读源、构造载荷、刷新；同一 URI 重复打开只 reveal |
| `resource-tree/provider.ts` | `wispkit.resourceTree` 的 `TreeDataProvider` + `TreeDragAndDropController`；命令、监听、经用例原子提交 |
| `storage/storage-tree-provider.ts` | 由 `ListStorage` 驱动的 `wispkit.storage` TreeView |
| `binary-view/{binary-editor-provider,binary-presenter,commands,view-types}.ts` | `.lnk` / `.exe` 属性页、快捷方式保存流程（Windows）、打开策略、右键命令 |
| `commands/open-with.ts`、`config.ts` | `wispkit.openWith` 命令；读取并规范化全部 `wispkit.*` 设置（整个配置对象绝不交给 webview） |
| `webview/{nonce,link-open}.ts`、`media/webview-host.ts` | CSP nonce、链接打开桥、媒体根与剪贴板路径的共享宿主辅助 |

**出站（`src/adapters/outbound/`）：**

| 目录 | 实现 |
|---|---|
| `vscode/` | `markdown-renderer.ts`（调用隐藏命令 `markdown.api.render`）、`binary-file-gateway.ts`、`subtree-file-system.ts`、`compare-file-system.ts`、`compare-vscode-io.ts`、`graph3d-node-image-reader.ts`、`icon-theme-source.ts`、`resource-tree-storage.ts`、`windows-explorer-drop.ts` |
| `xaml/` | `dotnet-xaml-renderer.ts` — 启动 `.NET` 进程 `<renderer> render <in.xaml> <out.png> [--assembly <dll>]...` |
| `fs/`、`node-fs/`、`node-process/` | `text-prefix-reader.ts`；`NodeFileSystem`；`NodeProcessRunner`（独立宿主） |
| `clipboard/` | `PowerShellClipboard` 及可单测的脚本构造 |
| `storage/` | `windows-storage-probe.ts`、`darwin-storage-probe.ts`、`linux-storage-probe.ts` |
| `system/` | `node-path-ops.ts`、`system-open.ts`、`shell-link-open.ts`、`powershell-shortcut-writer.ts`、`system-terminal-launcher.ts`、`windows-file-icon-extractor.ts`、`resource-tree-node-runtime.ts` |

**组合根（`src/composition/`）：**

- `vscode.ts` 是 VS Code 的唯一组合根。`activateVscode(context)` 先按 `vscode.env.language` 定下界面语言，再构建子树域与二进制域、创建只读模式，并把所有 disposable 挂到 `context.subscriptions`：Markdown 域、Mermaid、XAML、图片、视频、HTML、只读编辑器与拦截器、子树面板与 `wispkitView` 命令、3D 图、资源树、存储器视图、快捷方式与可执行文件的编辑器及其命令、`openWith`。
- `domains/*.ts` 是各域工厂（`markdown`、`html`、`image`、`video`、`xaml`、`readonly`、`graph3d`、`resource-tree`、`subtree`、`compare`、`binary`），负责把用例接到出站端口、把 inbound provider 接上依赖。`composition` 是唯一的跨宿主装配根；适配器内部仍会 `new` 自己持有的轻量对象，也可按同方向引用其它适配器（例如出站系统辅助实现），这是受规则检查的受控方向，而不是「所有适配器都从不 new」的承诺。
- `standalone.ts` 装配 CLI 与 HTTP 适配器使用的 `StandaloneRuntime`：`NodeFileSystem`、`NodeProcessRunner`、`openPathWithSystem`、`PowerShellClipboard`、`shortcutWriter: new PowerShellShortcutWriter()`、平台 `pathOps`、`ResolveView`、`GuardPath`、`ListStorage`。
- `container.ts` 按平台选择存储探测实现；`config.ts` 校验并冻结运行时配置。
- `main.ts`（27 行）用当前工作目录与进程平台创建独立运行时，并把 `UsageError` 映射为退出码 2、其它意外错误映射为 1。
- **已知运行时绑定例外（EX-07）**：`resource-tree` 应用核心保留模块级注入点 `setPathOps`、`setIdGenerator`、`setTempNameFactory`；`configureNodeResourceTreeRuntime(platform)`（由 `composition/domains/resource-tree.ts` 与 `compare.ts` 调用）在启动时绑定 Node 实现。当前的单宿主、单进程、单平台运行时下是安全的，但同一 Node 进程若同时使用两种平台或两套不同配置的实例，绑定会互相覆盖。这作为**受控残余风险**登记在内部 [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md)（EX-07），不写成已消除。

## 一次完整数据流：在 VS Code 里打开一个 `.md`

1. **VS Code 决定由谁打开**：`.md` 命中 `package.json` 中 `wispkit.markdown` 的选择器，`priority: default`，交给 `adapters/inbound/vscode/markdown/` 的 `MarkdownEditorProvider`。
2. **组合根已经接好这个域**：`createMarkdownDomain(context)` 用 `VsCodeMarkdownRenderer` 构造 `RenderMarkdown`；`adapters/inbound/vscode/config.ts` 在 resolve 时读取 `wispkit.toc.*`、正文排版与最小前端配置。
3. **宿主聚合第三方贡献**：`application/markdown/contributions.ts` 以扁平点号键扫描每个扩展的 `contributes["markdown.previewScripts"]` / `["markdown.previewStyles"]`，并把各自的 `extensionUri` 并入 `localResourceRoots`。
4. **宿主渲染正文**：`RenderMarkdown` 用例调用渲染器端口；`VsCodeMarkdownRenderer` 带着文档对象（`{ uri, getText }`）执行内置 `markdown.api.render`，第三方 `markdownItPlugins`（mermaid、katex）因此生效。
5. **宿主构造页面**：`ui/markdown/page.ts` 拼出 HTML（带 nonce 的脚本、样式、CSP meta、初始正文）；`adapters/inbound/vscode/webview/nonce.ts` 生成随机 nonce。
6. **webview 加载**：`media/markdown.js` 收到正文，建目录树（`media/shared/toc.js`）、应用正文缩放、接 Ctrl+F 查找、绑定媒体右键与 lightbox、初始化 panzoom。
7. **第三方脚本重渲染**：前端在 `window` 上派发 `vscode.markdown.updateContent`；内置 mermaid 脚本把 `<div class="mermaid">` 画成 SVG。Mermaid 主题下拉经宿主消息持久化。
8. **交互 → 消息回到宿主**：「复制源码」只上报 `{ action: 'copyText', kind, index }`；provider 经 `application/shared/media/parse.ts` 解析出对应源码并写剪贴板。
9. **保存（编辑模式）**：前端回传正文；宿主通过 `WorkspaceEdit` 整篇替换，落在正常的撤销栈上。

同一个 `media/markdown.js` bundle 也在独立宿主里运行，但那里由 HTTP handler 用 `markdown-it`（`html: false`，相对图片改写到 `/file`）给出正文 HTML，并传入**空的**贡献列表——由此带来的差异见下面多宿主各节。

## 3D 可视化的宿主 / 前端分工

3D 面板刻意做成「宿主只供数据、前端只负责画」：

| 层 | 做 | 不做 |
|---|---|---|
| 宿主 / 应用（`application/graph3d/**`、`ui/graph3d/page.ts`、`adapters/inbound/vscode/graph3d/provider.ts`） | 读取 Markdown 或 Mermaid 源码；调用 `extractElementsForSource` 得到图元素（id、name、kind、language、起始行、源码、节点、边、分组、降级说明）；经读取端口附加节点图片；把 `{ fileName, filePath, elements }` 序列化并 HTML 转义进 `<meta id="wispkit-3d-data">` | 不碰 three.js、不做布局、不拼脚本文本 |
| webview（`media/graph3d.js`、`out/web/graph3d.js`） | 从 `<meta>` 读载荷；选择 / 合并左右两侧；调用纯布局函数算坐标；用 three.js + OrbitControls 画气泡、文字 Sprite、边与箭头 | 不直接读文件、不访问 `vscode` API |

graph3d 模型既不 import `vscode`，也不 import three 或 DOM，因此 VS Code 宿主、独立端 HTTP handler、DSH 宿主与 webview 共用同一份代码，并在纯 Node 里用 **vitest** 直接单测。图种解析、ASCII 树解析、同名合并、文字布局与布局策略都在 `src/application/graph3d/model/`；前端只负责选择、相机与绘制。

**three.js 打包**：`media/graph3d.js` 直接 `import * as THREE` 与 `OrbitControls`；esbuild 把 three.js、OrbitControls 与共享 graph3d 源码打进 `out/web/graph3d.js`。它是唯一开 `minify: true` 的 webview bundle，实测 **856,982 字节（约 837 KB）**；其余 8 个 webview bundle 保持未压缩。运行时零 CDN、零网络请求。独立端 `.mmd` 视图另外提供 `out/web/mermaid-lib.js`（2,661,855 字节，从 `mermaid` 运行时依赖复制）来画 2D。

**CSP / nonce**：页面复用 `src/ui/webview/csp.ts` 的严格策略（与内置 Markdown 预览同一套）：`default-src 'none'`；`script-src 'nonce-<随机>'`，不含 `unsafe-inline`；`style-src` / `img-src` / `font-src` 放行 webview 的 `cspSource`、`https:` 与 `data:`（样式另放行 `'unsafe-inline'`）。`<script>` 带同一 nonce，图数据只存在于转义后的 `data-*` 属性里。独立端 HTTP 页面复用同一函数并追加 `connect-src 'self'` 以允许 fetch 消息桥。HTML 视图是刻意的例外：它自己的宽松 CSP 放行页面内联脚本与 http(s) 脚本（见[已知限制](limitations.zh-CN.md)）。

**文件结构**：

| 路径 | 职责 |
|---|---|
| `src/application/graph3d/model/markdown-elements.ts` | 从 Markdown 抽图元素：围栏 / 裸正文树、命名与去重、`MAX_ELEMENTS` 200 |
| `src/application/graph3d/model/ascii.ts` | Unicode / ASCII 树解析，`MAX_NODES` 600 |
| `src/application/graph3d/model/mermaid.ts` | Mermaid 拓扑子集解析：12 类图 + 通用按行串链兜底 |
| `src/application/graph3d/model/mermaid-file.ts` | 独立 `.mmd` / `.mermaid` 文件：一文件一元素，名称先取 `title` 再取文件名 |
| `src/application/graph3d/model/sources.ts` | 按扩展名分发 Markdown 多元素或 Mermaid 单元素解析 |
| `src/application/graph3d/model/merge.ts` | 左右元素同名节点合并、右侧 id / 分组重映射、边去重 |
| `src/application/graph3d/model/layout.ts` | 3D 布局：径向树、SCC 折叠分层、确定性力导向、紧凑分层、Louvain 壳层 FR-3D、合并图互斥分离、sequence、quadrant、`void` 悬空占位 |
| `src/application/graph3d/model/selection.ts`、`text-layout.ts`、`node-image.ts` | 刷新后恢复选择；文字 Sprite 测量与折行；节点图片载荷 |
| `src/application/graph3d/use-cases.ts`、`node-image-reader.ts` | `attachNodeImages` 用例、读取端口、公开出口 |
| `src/ui/graph3d/page.ts` | 页面骨架、CSP、nonce、载荷 `<meta>` |
| `src/adapters/inbound/vscode/graph3d/provider.ts` | VS Code 面板生命周期、命令注册、读源、刷新消息 |
| `src/adapters/outbound/vscode/graph3d-node-image-reader.ts` | 节点图片的 VS Code 文件读取 |
| `media/graph3d.js` · `.css` | 前端交互与样式 |
| `out/web/graph3d.js` | esbuild 产物（含 three.js） |

**一次 3D 数据流（VS Code）**：

1. 用户在资源管理器里右键 `.md` / `.mmd`（或在命令面板执行 `wispkit.graph3d.open`）。
2. `registerGraph3d`（`composition/domains/graph3d.ts`）解析出 provider；provider 用 `workspace.openTextDocument` 读源码并调用应用用例。
3. `extractElementsForSource` 把文本解析成图元素；页面构造器生成 nonce / CSP / 资源 URI，并把载荷放进 `<meta>`。
4. `media/graph3d.js` 读载荷并在左侧选中第一个元素；用户可选右侧元素。
5. 每次选择 / 合并 / 间距变化，前端调用纯布局函数算节点与边坐标，再让 three.js 重建场景。
6. 点刷新发送 `wispkit.graph3d.refresh`；宿主重读文件并回 `wispkit.graph3d.elements`，失败回 `wispkit.graph3d.error`。

独立宿主与 `wispkit-dsh` 使用同一页面骨架和同一 `out/web/graph3d.js` bundle，不同的只是入站适配器与读源端口。

## 自定义资源管理的分层

资源管理沿用 drawcode 装配树的交互模型：**`TreeDataProvider` + `TreeDragAndDropController`**、视图标题 / 条目右键命令、内部拖拽与从资源管理器拖入。只有存储不同：drawcode 把树放在 `workspaceState`，而 Wispkit 要允许用户外部编辑、导出、导入并点刷新重载，所以它放在工作区里的普通 JSON 文件（默认 `.WispkitView/resource-tree.json`）。

| 层 | 文件 | 依赖 | 职责 |
|---|---|---|---|
| 宿主 / 视图 | `adapters/inbound/vscode/resource-tree/provider.ts` | `vscode` | 实现 `TreeDataProvider` 与 `TreeDragAndDropController`；创建 `TreeView`；注册 `wispkit.resourceTree.*` 命令；配置 / 工作区变化时重载；每次改动作为一次原子写提交 |
| 用例与端口 | `application/resource-tree/{use-cases,ports,dto,errors}.ts` | 纯逻辑 | provider 消费的操作；由 `composition/domains/resource-tree.ts` 装配 |
| 纯数据层 | `application/resource-tree/model.ts` | 无（既不 import `vscode` 也不 import `fs`） | 节点类型、解析与清洗、序列化、增删改移、环检测、id 与节点 / 深度上限 |
| 路径层 | `application/resource-tree/paths.ts` | 路径操作抽象 | 存储路径 ↔ 绝对路径：工作区占位符、工作区外绝对路径、大小写归一 |
| 纯存储逻辑 | `application/resource-tree/storage-core.ts` | 路径操作抽象 | 配置解析与非法值诊断、UTF-8 BOM 解码、同目录临时路径、原子写 |
| 存储宿主适配器 | `adapters/outbound/vscode/resource-tree-storage.ts` | `vscode` | 把解析结果映射为 `vscode.Uri`（保留远程 / 虚拟工作区 scheme），`workspace.fs` 读写与原子写 |
| 导入 / 导出 | `application/resource-tree/transfer.ts` | model | `planImport`：拒绝非法文件、汇总修复警告、构造替换确认文案 |
| 文件夹状态缓存 | `application/resource-tree/folder-state-cache.ts` | 路径操作抽象 | `directory` / `file` / `missing` 缓存：30 s TTL、LRU 上限 2000、进行中请求去重、并发上限 8 的 stat 队列 |
| 呈现契约 | `ui/resource-tree/presentation.ts` | 仅类型 | 文件夹状态（异步检查返回前为 `unknown`）、描述 / tooltip 文案、点击命令 |

**一次资源树数据流**：

1. `registerResourceTree` 创建 `TreeView` 与 provider，注册命令、配置监听与工作区文件夹监听。
2. 启动 / 刷新：`currentStorageResolution()` 用纯存储核心解析 `wispkit.resourceTree.file`（默认第一个工作区的 `.WispkitView/resource-tree.json`）→ `readStore` 先 `stat`；文件不存在得到空树，目录 / 权限错误 / 非法 JSON 得到 `error`。
3. `model.parseStoreJson` 解析并清洗：未知类型、缺少 `path` 的文件夹、重复 id、超限或过深的节点都变成 `warnings`；出现 `error` 时当前树**不被替换**，也不写盘。
4. `TreeView` 拉 `getChildren`；呈现纯函数决定每个条目的状态、描述与点击命令。文件夹状态用 `workspace.fs.stat` 异步预取并缓存；`getTreeItem` 只读缓存，因此不会被同步磁盘 IO 阻塞。
5. 增 / 删 / 移 / 拖：provider 调纯模型函数得到一份**新的不可变 store**（旧的不动），再经 `serializeStore` → 原子写（同目录临时文件 + `rename`）提交；成功后换掉内存树并 `fire()`，失败则内存树保留旧值。
6. 导入：`planImport` 先判断文件能否导入并给出警告 / 确认文案；确认后命令层才替换 store。导出复用 `serializeStore`。
7. 外部编辑：没有文件监听，用户点刷新后重跑 2–4 步；改 `wispkit.resourceTree.file` 或工作区文件夹变化也会触发重载。

独立宿主把自己的资源树放在 `<root>/.wispkit/resource-tree.json`，复用 `application/resource-tree/model.ts` 做增删改移与导入导出；不复用 VS Code 的 TreeView、占位符与拖拽。

**为什么不用 `workspaceState`？** 需求是「可外部编辑、可导出、可导入、可刷新重载」。`workspaceState` 是用户看不见也改不了的扩展私有存储；工作区里的普通 JSON 文件把这一切变成普通文件操作，同时保留 drawcode 式的树交互。代价是并发编辑、坏文件与原子写都得自己处理（见[已知限制](limitations.zh-CN.md)）。

## 本地化层

有三件事让本地化很便宜，另有一件事让它容易出错。

**消息键就是简体中文源串。** `src/application/shared/i18n/messages/` 有八个域文件（`common`、`subtree`、`subtreeHost`、`compare`、`graph3d`、`media`、`resources`、`binary`），各导出 `as const` 的 `EN` 与 `ES` 词表。`src/application/shared/i18n/index.ts` 合并它们并暴露 `t(key, params)`，应用层、页面与 web 视图共用；中文不需要词表，因为键本身就是中文。合并后的词表**各 958 个键**（在编译产物 `out/application/shared/i18n/messages/index.js` 上实测；英文与西语键集合完全一致）。缺译时回退成可读中文，而不是空白标签或裸键。

**宿主注入，前端不携带词表。** `src/ui/webview/i18n.ts` 把当前语言的词表序列化进每个页面的 `<meta id="wispkit-i18n">`；`media/shared/i18n.js` 在加载时读一次并把 `t()` 暴露给前端 bundle。一个 bundle 服务三种语言；切换语言需要重载窗口，因为语言在激活时确定（`composition/vscode.ts` 里的 `setLocale(vscode.env.language)`）。

**清单面是另一套机制。** 命令标题与设置描述走 `package.nls.json` / `package.nls.zh-cn.json` / `package.nls.es.json`（各 92 个键），这是宿主在激活前唯一读取的面。两套机制谁也替代不了谁，所以一条新命令要同时动两边。

**容易出错的地方在于两套机制都是静默失败的。** 一条从未被提取、或提取了却没翻译的字符串，照常编译、照常过 lint、照常通过行为测试；缺口只在用户屏幕上出现。所以 `tests/unit/regression/i18n/localizationCoverage.test.ts` 扫描源码里的 `t(` 调用点，缺键即失败，同一文件还比对三个清单包的键集合。`tests/unit/regression/package/explorerCommandsLabels.test.ts` 守住相邻的失效：一条标题解析不出来的扩展命令，不得退化成裸键，也不得变成好几个都叫 `Open` 的条目。

## 多宿主架构

### VS Code 扩展（原始宿主）

`out/extension.cjs` 是 VS Code 唯一加载的运行时产物（`package.json#main`；清单贡献 9 个自定义编辑器、2 个视图、命令、菜单与 19 个配置项），承载完整功能集与全部 VS Code 生态集成。它的真机历史（Windows 上的 VS Code 1.137.0）早于本次重构；重构后的 bundle 只做过 Node + `vscode` 桩加载与 VSIX 结构检查。验证边界见[已知限制](limitations.zh-CN.md)。

### 独立本地 Web / CLI 宿主（`out/wispkit.cjs`）

`src/main.ts` → `adapters/inbound/cli/run.ts` → `adapters/inbound/http/server.ts`。`package.json` 的 `bin` 把 `wispkit` 映射到 `out/wispkit.cjs`；bundle 自包含，只需要 Node 与 `media/` 目录。

| 命令 | 行为 |
|---|---|
| `wispkit open <文件> [--view <视图>]` | 以文件所在目录为根启动回环服务，打印 URL 并用默认浏览器打开 `/view?path=…[&view=…]`；`--view` 覆盖扩展名路由 |
| `wispkit web [--root <目录>] [--port <端口>] [--host <主机>] [--open] [--token <token>]` | 为根目录（默认当前目录）提供外壳页面；端口默认随机（`0`）；token 默认随机，可用 `--token` 指定；只有加 `--open` 才自动打开浏览器 |
| `wispkit serve <文件\|目录> [--view <视图>]` | `open` 的别名（打开独立外壳并定位到目标） |
| `wispkit --help` / `-h`、`--version` / `-V` | 帮助 / `wispkit 0.2.20`，退出码 0 |

`--view` 接受的视图：`markdown`、`mermaid`、`image`、`video`、`html`、`xaml`、`readonly`、`binary`、`graph3d`、`subtree`、`compare`、`storage`。没有显式合法视图时，目录进 `subtree`，文件按扩展名路由（`.md`/`.markdown` → Markdown，`.mmd`/`.mermaid` → Mermaid，`.html`/`.htm` → HTML，`.xaml`/`.xaml.cs` → XAML，`.lnk`/`.exe` → 二进制属性页，已知视频 → 视频，已知图片 → 图片，其余 → 只读文本）。退出码：0 成功，2 参数错误，3 配置错误（如根目录不可访问），4 启动失败，130 被中断（SIGINT/SIGTERM）。未知的 `--view` 值会被路由用例忽略并回落到扩展名路由。

**安全模型**（没有任何免检路由——包括 `/` 与静态资源在内，每条路由都走同一套检查）：

- **仅回环。** 主机默认 `127.0.0.1`；`--host` 只接受 `127.0.0.1`、`localhost`、`[::1]`（其它值一律参数错误）。没有 TLS。
- **会话 token。** 除非 `wispkit web --token` 指定，否则随机生成 32 字节 hex token。接受三种携带方式：`wispkit_token` cookie、`x-wispkit-token` 请求头、`token` 查询参数。外壳响应设置 `wispkit_token=<token>; Path=/; HttpOnly; SameSite=Strict`；打印的 URL 带查询 token。缺失或不匹配 → HTTP 403。
- **Host / Origin / Sec-Fetch-Site。** `Host` 头必须指向回环主机；有 `Origin` 时其主机必须等于 `Host`；`Sec-Fetch-Site: cross-site` 一律拒绝。这挡住 DNS rebinding 与来自其它浏览器源的跨站请求。
- **服务触达的每条路径都走 realpath 白名单。** 读取先 `realpath` 再判定必须落在根内；写入解析父目录并检查同一边界；逃出根的符号链接被拒绝，越界由路径守卫表现为 HTTP 403。覆盖范围包括 `/view`、`graph3d.refresh` 的 `filePath`、`saveText` / `newFile` / `newFolder` 的父目录、`rename` 源、每个 `wispkit.subtree.fileAction` 的源与目标（`delete`、`rename`、`moveTo`、`drop`、`cut`、`copy`、`paste`、`open`、`openInSystemExplorer`）、对比的源与目标，以及 `systemTerminal` 的 folder。`openExternal` 与 `copyPathToClipboard` 对本地文件路径同样校验根白名单（`openExternal` 的非本地目标只允许 `http(s)`、`mailto`、`tel`、`vscode`、`vscode-insiders`）；内存剪贴板里保存的是已规范化的允许路径，粘贴时还会重新校验。`rename`、`newFile`、`newFolder` 的名称拒绝空、`.` / `..`、绝对路径、`/`、`\` 与 NUL。
- **静态资源。** `/assets/*` 只在配置的 `mediaRoot` 下读取；拒绝 `..` 穿越，未知文件返回 404；不存在借静态资源任意读文件的通道。
- **CSP 与输出转义。** Markdown、只读、XAML、graph3d、子树、对比与外壳使用严格 nonce 策略（另加 `connect-src 'self'`）；图片与视频保留各自的 `img-src` / `media-src` 策略。Mermaid 2D 页面使用严格 nonce、仅样式允许内联，标题经 `escapeHtml` 转义，图源码与文件路径经 `jsonForScript` 序列化，因此标题或源码里出现 `</script>` 也无法逃出内联脚本。HTML 视图刻意使用宽松策略、由同源提供且没有 iframe 沙箱：**只打开可信 HTML，绝不把会话 token 交给不可信内容**；即便在 HTML 页面里，能请求的服务端动作与工具也仍受上述根白名单约束。
- **请求体上限。** `readJsonBody` 读取的 JSON 请求体（`POST /api/message`、`POST /api/resource-tree`）上限 **2 MiB**；超过上限会中止读取并返回 HTTP 413 `请求体过大`，不会无界缓冲。
- **独立端禁用子树工具执行。** `wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`。独立端不读取任何 tools 配置文件、不展开 `${path}` / `${folder}` 模板、不启动任何工具进程；自定义工具仍是 VS Code 专属能力，在 VS Code 中通过 `wispkit.subtree.tools` 配置；独立端仍支持子树文件 CRUD、系统终端与系统打开，VS Code 的终端执行模式不适用于独立端。相关的服务端写入保护：`.wispkit` 目录由服务保留（资源树存储位于其中），用户文件动作命中 `.wispkit` 内目标时被拒为 `不能写入 .wispkit 保留目录`；写入拒绝符号链接目标（`拒绝写入符号链接`）；`newFile` / `newFolder` 拒绝已存在的目标。JSON 请求体上限 **2 MiB**、超限返回 HTTP 413 `请求体过大` 仍然生效。

**路由**（`adapters/inbound/http/router.ts`）：

| 方法与路径 | 用途 |
|---|---|
| `GET /` 或 `/index.html` | 服务端渲染的外壳（`ui/standalone/shell.ts`）：侧栏能力切换、`localStorage` 最近打开、`/api/tree` 文件树；同时设置 HttpOnly token cookie |
| `GET /view?path=<p>[&view=<kind>]` | 先对 `p` 做 `realpath` 根白名单解析（根外 / 不存在 → 错误响应），再按解析出的视图种类渲染页面 |
| `GET /file?path=<p>` | 按 MIME 类型提供文件字节；支持单区间 `Range: bytes=…` → 206 + `Content-Range`，非法区间 → 416，否则 200 + `Accept-Ranges: bytes` |
| `GET /dir/?p=<dir>&r=<rel>` | 相对某目录提供文件；作为 HTML 视图的 `<base>`，让相对 CSS / JS / 图片在根内解析 |
| `GET /assets/*` | 提供 `out/web/` 下的静态 JS / CSS |
| `GET /api/tree?path=<dir>` | 外壳文件树的一层目录（目录在前，按名称排序） |
| `GET /api/diff?left=<a>&right=<b>` | 用 `diff` 包对根内两个文本文件给出行级 unified diff（3 行上下文） |
| `GET /api/resource-tree`、`POST /api/resource-tree` | 读写独立端资源树（存于 `<root>/.wispkit/resource-tree.json`）；POST 动作：`export`、`import`（`replace` / `merge`）、`addGroup`、`addFolder`、`rename`、`remove`、`move`、`moveUp`、`moveDown` |
| `POST /api/message` | 浏览器页面的消息桥，JSON 请求体，返回 JSON |

独立端页面运行在本地服务里而不是 VS Code webview 里。`handlers/view.ts` 注入一小段 `acquireVsCodeApi` 桩：`postMessage(msg)` 实际执行 `fetch('/api/message', { method: 'POST', body: JSON.stringify(Object.assign({ path: <页面 URL 的 path 参数> }, msg)) })`；`getState` / `setState` 为空实现。共享前端 bundle 因此无需改动即可运行。`handlers/message.ts` 真正处理的消息：`wispkit.save` / `wispkit.saveText`（在根内写文本）、`wispkit.media.openExternal`、`wispkit.media.copyPath`、`wispkit.media` 且 `action: 'copyPath'`、`wispkit.openLink`（外部或文件目标交给系统打开）、`wispkit.binary.openSystem`、`wispkit.binary.save`、`wispkit.subtree.read|sort|open|systemTerminal|tool|fileAction`、`wispkit.compare.read|open|copyPath|fileAction`、`wispkit.graph3d.refresh`。其它一律返回 `{ ok: false, message: '未知消息…' }`。`wispkit.binary.save`（`saveShortcut`）先拒绝非 Windows，返回 `{ type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' }`；Windows 上先经读取路径的 `realpath` 根白名单解析 `.lnk`，读取并解析现有快捷方式，只对提交的字段（`targetPath`、`arguments`、`workingDirectory`、`description`）做 `diffShortcutEdits`，有改动才调用 `shortcutWriter.rewrite`（无改动 → `info`「没有需要保存的改动。」；成功 → `ok`「已保存，属性已刷新。」）。writer 经 Windows 脚本宿主只写回改动字段，图标、热键与未改字段原样保留。 第四轮补充：桥在 `<head>` 顶部（charset meta 之后、任何页面脚本与用户 CSP meta 之前）注入；显式 `msg.path` 优先，页面 URL 的 path 只作缺省；回包可为数组（如对比切根时的 root + level），桥逐条 dispatch；对比新增 `wispkit.compare.navigate` / `.up` / `.refresh`，读子目录的 `read` 不改写栏根。

`wispkit.graph3d.refresh` 读取前先把 `filePath` 交给同一根白名单解析；`wispkit.subtree.systemTerminal` 在生成平台启动命令前先校验 folder 在根内。所有子树文件操作共用安全模型里描述的 `realpath` / 根校验与条目名验证；工具消息在独立端被直接拒绝（自定义工具仅 VS Code 可用）；用户文件写入命中服务保留目录 `.wispkit` 时被拒，符号链接写目标被拒，`newFile`/`newFolder` 拒绝覆盖已存在目标。

`handlers/view.ts` 用共享 `ui/` 构造器渲染页面：Markdown（`markdown-it`，`html: false`、`linkify: true`，相对图片 src 改写到 `/file`）、Mermaid 2D（内联页面加载 `/assets/mermaid-lib.js`，渲染 / 源码 / 打开 3D 三个按钮）、图片、视频、HTML、XAML、只读文本（适配器先读整份文件，再把预览截到 64 KB / 800 行）、二进制属性页、graph3d、子树、对比与存储器。

### DSH 插件宿主（`packages/wispkit-dsh/`，包名 `wispkit-dsh`）

`wispkit-dsh` 是独立包（`name: wispkit-dsh`，`version: 0.1.0`，`type: module`）：Host/Client 源码在 `src/adapters/inbound/dsh/`，发布壳在 `packages/wispkit-dsh/`，构建暂存在 `out/dsh-plugin/`。它不进根 VSIX（被 `.vscodeignore` 排除），通过 `dsh-ide-code` 的扩展 API v2（`ideCode` 服务）为 DSH 提供宿主能力，不是 VS Code 扩展。

| 部分 | 文件 | 职责 |
|---|---|---|
| Host 半 | `src/adapters/inbound/dsh/index.js`、`host/graph3d.js` | Cordis 插件，注入 `webServer`；在 `/wispkit` 下注册同源路由 |
| Host 纯逻辑 bundle | `out/dsh-plugin/host/pure.js` | esbuild 从 `out/node/application/…`、`out/node/ui/…`、`out/node/adapters/…` 打出的 ESM bundle，内含可复用的 Wispkit graph3d 逻辑（`graphSourceKind`、`extractElementsForSource`、`attachNodeImages`、`renderGraph3dPage`、i18n 语言设置、nonce 生成） |
| Client 半 | `src/adapters/inbound/dsh/client/index.js` → `client.js` | 共享 React；`inject: ['ideCode']`；注册工具、命令、侧栏面板与菜单；外层包 `window.__ModuleLoader__.load` |
| 媒体 | `out/dsh-plugin/media/graph3d.{js,css}` | 从 Wispkit `out/web/graph3d.js` 与 `media/graph3d.css` 复制 |
| 构建 | `packages/wispkit-dsh/scripts/build.mjs` | 生成上述产物；复用根 `node_modules` 的 esbuild，无需单独安装 |
| 自检 / 探针 | `tests/dsh/selftest.mjs`、`tests/dsh/probes/verify*.mjs`、`tests/artifacts/acceptance/dsh/legacy-verify/`、`tests/artifacts/acceptance/dsh/legacy-verify-v2/` | 自检 23/23（新增 `/wispkit/api/list?root` 的根外 root 拒绝与符号链接逃逸拒绝）；已记录的真机 DSH 证据：`tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` 16/16、`tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json` 16/16（上游 `dsh-ide-code` API 探针）。`tests/artifacts/acceptance/dsh/legacy-verify/` 与 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` 已加入 `.gitignore`，但磁盘上仍保留作本地证据（见[构建与验证](build-and-verify.zh-CN.md)） |

Host 路由（全部只读）：

| 路由 | 行为 |
|---|---|
| `/wispkit/asset/<name>` | 只提供白名单里的 `graph3d.js` / `graph3d.css`；其它名字 → 404 |
| `/wispkit/page?file=<路径>&theme=<dark\|light>` | 为单个源文件渲染 graph3d 页面；传入主题 class 与页面 CSP `default-src 'none'; script-src 'self' 'nonce-…'; img-src 'self' data:` |
| `/wispkit/api/health` | `{ ok: true, name: 'wispkit-dsh', roots }` |
| `/wispkit/api/parse?file=<路径>` | 把一个允许的源文件解析成图元素 |
| `/wispkit/api/list[?root=<dir>]` | 列出允许根内的 `.md` / `.markdown` / `.mmd` / `.mermaid` 文件（限制深度与数量）；带 `root` 时先 `realpath` 校验它必须在允许根内（根外 → 403、不存在 → 404、非目录 → 400），并跳过解析到允许根之外的符号链接 / junction 逃逸 |

安全边界：每个路径先 `realpath`，且必须落在允许根内；允许根来自环境变量 `WISPKIT_ROOTS`（分号分隔，`WISPKIT_ROOT` 作为回退），未设置时回退到插件自带的 `demo/` 目录。枚举时对每个根做规范化，传入的 `root` 必须在允许根内；解析到允许根之外的符号链接 / junction 逃逸被拒绝。只可读取这四种源文件扩展名以及它们相对引用的图片；路由从不写盘，不暴露任意路径读取。插件不持久化状态。

Client 注册（apiVersion 2）：`registerTool({ id: 'wispkit.graph3d', … })` 渲染只读 3D 工具页；`registerCommand({ id: 'wispkit.openGraph3d', … })` 打开该工具；`registerSidebarPanel({ id: 'wispkit.panel', … })` 列出允许文件并在点击后打开 3D 工具；`registerMenu({ id: 'wispkit.openGraph3d.menu', location: 'explorerEntry', … })` 在文件树右键菜单加「用 Wispkit 打开 3D 图」。所有注册包在 `ctx.effect` 里，Cordis 随插件卸载清理。面板拿到的是相对工作区的路径；Client 拼成 `root + path`，Host 仍会按 `WISPKIT_ROOTS` 校验（根外 → 403，工具页保留手动路径输入框）。

### 宿主能力矩阵（实现与验证状态）

图例：**完整 / 基础** = 已实现并有注明的证据实际跑过；**部分** = 只有列出的子集；**未实现** = 该宿主不注册或不处理；**未复测** = 有重构前的真机历史证据，但重构后的产物未在真实宿主里跑过。证据类型缩写：*单测* = vitest（**144 文件 / 1,647 条全部通过**；含 `tests/contract/http/security.test.ts` 的 19 条安全契约、`binary-save.test.ts` 的 5 条 `.lnk` 保存用例及其余契约套件）；*E2E* = `npm run test:e2e`（独立本地 Web + 系统 Edge headless，11 个阶段、6 张截图；子树断言真实行数据 `rows > 0`，资源树断言完整 addGroup → rename → export → import → remove 往返且下一次导出中导入节点已消失，主题断言真实 `emulateMedia({ colorScheme: 'dark' })` 响应；`/favicon.ico` 由路由回 204 避免浏览器 favicon 噪声，脚本打印任何 404 响应 URL 列表——本次为空——并断言所有非 favicon 控制台/页面错误为 0）；*真机 DSH* = `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（隔离 DSH profile + Edge；v2 汇总 16/16、自检 23/23、上游可编辑文档探针 16/16）。VS Code 列是重构前真机历史证据，不因本次更新变成「已复测」。

> **第四轮补充（2026-12-26）**：下表 VS Code 列标注的「未复测」按“深度交互未逐项复测”理解；第四轮已用 `tools/acceptance/vscode-gui.mjs` 在 1.151.1 / 1.137.0 / 1.71.2 真实 GUI 中打开全部 9 个自定义编辑器与 2 个视图并验证只读模式（各 21/21 步），因此「打开/渲染」已复测。独立端可见 Edge（22/22）与 DSH 可见窗口（25/25）证据见[构建与验证](build-and-verify.zh-CN.md)。

| 能力域 | VS Code | 独立本地 Web / CLI | DSH 插件（`wispkit-dsh`） |
|---|---|---|---|
| Markdown | 完整功能集（重构前真机历史证据）；重构后**第四轮已复测打开/渲染；深度交互未复测** | 基础：`markdown-it` 正文 + 共享前端，目录 / 工具栏 / 缩放 / 主题可用；编辑保存经 `/api/message` 接通，E2E 用直接 POST 验证写盘；没有 `markdown.api.render`、没有第三方预览脚本 / 样式、没有 drawio、正文内 Mermaid 不渲染（贡献列表为空） | **未实现**（只有 3D 工具，没有 Markdown 预览） |
| Mermaid 2D | `.mmd` 视图委托给已装 / 内置的 Mermaid 预览扩展；**第四轮已复测打开/渲染；深度交互未复测** | 基础：独立 `.mmd` 页面 + 内联的 `mermaid-lib.js`，渲染 / 源码 / 打开 3D 按钮；E2E 只断言库已加载，未断言 SVG 真的画出 | **未实现** |
| 图片 | 完整：缩放 / 平移、右键菜单、另存为 / 兜底（历史证据） | 基础：共享图片视图经 `/file` 缩放 / 平移；E2E 验证图片解码成功；右键菜单只支持复制路径 / 外部打开，「另存为」未接通 | **未实现** |
| 视频 | 完整 `<video>` 视图 + 系统播放器兜底（历史证据） | 基础：共享视频视图经 `/file` 提供，Range（206/416）由契约测试验证；实际播放 UI 未被 E2E 覆盖 | **未实现** |
| HTML | 宽松 CSP 包装 + `vscode://` 路由（历史证据） | 基础：宽松 CSP 包装页由同源服务提供，`<base>` 指向 `/dir/`，相对资源经 `/dir` 解析；没有 iframe 沙箱，没有 `vscode://` 路由；E2E 正常路径未覆盖；**只打开可信 HTML，绝不把会话 token 暴露给不可信内容**——服务端文件动作仍受根白名单约束，自定义工具在独立端禁用 | **未实现** |
| XAML | Windows 上经 .NET WPF 渲染器完整渲染（历史证据）；静态快照 | 基础：Windows 且能找到 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe`（相对 cwd）时经 .NET 渲染器输出真实 PNG；非 Windows 或找不到渲染器 → 只显示源码与失败原因；临时文件在 `<root>/.wispkit/xaml-render` | **未实现** |
| 只读文本 | 全局模式、编辑器关联、只读前缀读取器、解锁编辑（历史证据） | 基础：独立只读页面，适配器先读整份文件再把预览截到 64 KB / 800 行；没有全局模式 / 关联 / 解锁回原生编辑器 | **未实现** |
| `.lnk` / `.exe` 属性页 | 解析 + 属性页；`.lnk` 改写仅 Windows；打开策略（历史证据） | 两者都解析 + 展示属性页并支持系统打开；**`.lnk` 改写已在 Windows 实现**，复用同一 `PowerShellShortcutWriter` / `diffShortcutEdits`，`.lnk` 路径经读取 `realpath` 根白名单校验；非 Windows 返回明确错误 `只有 Windows 能改写快捷方式。`。单测：`tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条（非 Windows 报错、越界拒绝、坏字节、Windows 成功把目标路径改动交给 writer、无改动返回 `info` 且不调 writer）；Windows 真机 smoke 把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并读回成功。浏览器 E2E 未操作该表单；非 Windows 拒绝仅单测 | **未实现 / 未注册** |
| 子树 | 完整面板：可配置列、图标主题、自定义工具、含拖出到系统资源管理器的拖放、终端（历史证据） | 基础：固定列（名称 / 大小 / 类型 / 修改时间）、目录读取、排序、新建文件/文件夹、重命名、复制/剪切/粘贴、删除、移动、系统打开；`wispkit.subtree.fileAction` 的所有源 / 目标路径都经 `realpath` + 根白名单校验，条目名拒绝分隔符 / `..` / 绝对路径 / NUL；写入拒绝符号链接目标；服务保留目录 `.wispkit` 内目标被用户文件动作拒绝（`不能写入 .wispkit 保留目录`）；`newFile`/`newFolder` 拒绝覆盖已存在目标；`systemTerminal` 的 folder 也校验根。**独立端禁用自定义工具执行**：`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 文件、不展开 `${path}`/`${folder}`、不启动工具进程。无工具配置 UI、无图标主题、无拖出。E2E 断言子树真实行数据（`rows > 0`） | **未实现** |
| 自定义资源管理 / 存储器 | 完整 TreeView 增删改移、拖放、占位符、`.WispkitView/` 内原子 JSON、含挂载点的存储器 TreeView（历史证据） | 基础：资源树增删改移 + 导入导出，存于 `<root>/.wispkit/resource-tree.json`，经 `/api/resource-tree` 读写（有页面；E2E 断言完整 addGroup → rename → export → import → remove 往返）；存储器页只读列出本机设备 / 挂载点（无挂载、卸载操作）；固定列；无占位符、拖放或外部编辑监听 | **未实现** |
| 对比 | 完整 comparePanel + VS Code diff / 命令（第四轮复测打开/渲染；深度交互未复测） | 基础：双栏目录浏览（左 = 传入目录，右 = 白名单允许根 `realRoot`）；共享排序 / 文件操作；`navigate/up/refresh` 已实现（第四轮）；`/api/diff` 返回两文件 unified diff（契约测试覆盖）；没有 VS Code diff 编辑器；第四轮可见 Edge 验收覆盖双栏渲染与输入路径跳转 | **未实现** |
| 3D 图浏览 | 完整 `wispkit.graph3d` 面板（历史真机证据）；重构后**第四轮已复测打开/渲染；深度交互未复测** | 完整：共享 graph3d 页面 + 内联 three.js bundle，经 `--view graph3d` 或 `.md`/`.mmd` 打开；E2E 观察到 canvas 已创建 | **仅 3D 工具：完整，已在隔离的真实 DSH + Edge 验证**：WebGL canvas、布局数据（`__wispkitGraph3dSelftest`）、apiVersion 2 capabilities、侧栏面板文件列表 → 点击打开 3D、`executeCommand('wispkit.openGraph3d')` 打开工具；插件自检 23/23 |
| 命令 / 菜单 / NLS | VS Code contributions + 清单 NLS + `t()` 词表 | 自己的外壳与能力切换；页面复用 bundle 注入的 i18n meta；不需要清单 NLS | DSH 注册（工具 / 命令 / 面板 / 菜单）；界面文案走共享 Wispkit i18n 词表；第四轮可见 DSH 验收已用真实键盘执行命令面板命令并用真实右键菜单打开 3D（25/25）；仍缺 Electron 原生快捷键（Web 形态没有 Electron 宿主）、隔离 profile 外安装与其它 DSH 构建 |
| 仅 VS Code 生态集成 | 按定义存在：默认 / 可选编辑器接管、`editorAssociations`、`markdown.previewScripts/Styles`、`markdownItPlugins`、扩展贡献的命令 / 菜单、`workspace.fs`、`vscode://` 链接、拖出到系统资源管理器、另存为 / drawio 等宿主动作 | **不可用**（未实现，独立宿主范围外） | **不可用**；只有 DSH `ideCode` API 提供的那部分 |

上游 `dsh-ide-code` API v2 的 `editableDocument` 等能力不是 Wispkit 的能力：可编辑文档流程（revision r1 → r2、`dirty=true`、关闭确认、磁盘哨兵未写）是用独立的探针插件（`tests/dsh/fixtures/v2-editable-probe`）对同一隔离 DSH 验证的，契约归 `dsh-ide-code` 仓库。`wispkit-dsh` 本身不注册可编辑文档。

## 设计理由

**为什么用 `CustomEditorProvider` 而不是 `webviewPanel`？** 因为扩展要**接管打开方式**——双击 `.md` 必须落到这个视图。`webviewPanel` 只能由命令创建，赢不了打开方式的竞争（Simple Browser 正是这种形态，所以无法被接管）。

**为什么媒体右键只上报「索引 + 类型」？** webview 里的资源地址是 `vscode-webview://`，**反解不出真实文件路径**。前端拿不到路径，就只能上报位置，由宿主回原文取路径与源码；图片再用 `alt` 交叉校验，索引错位也能救回。

**为什么走隐藏的 `markdown.api.render` 命令？** 自己实现 Markdown 渲染会丢掉第三方 `markdownItPlugins`（mermaid、katex 完全靠它）。走内置命令就是复用官方管线，代价是依赖一个未文档化的命令。独立宿主做的是相反取舍：`markdown-it` 换来不依赖 VS Code 生态的自包含预览，代价是失去所有已装扩展的贡献。

**为什么只读模式不创建 `TextDocument`？** 目标正是「省掉加载成本」。只有 `CustomEditorProvider` + 直接读文件头，才能不把整份文件拉进内存；代价是失去官方语法着色，所以 `ui/readonly/highlight.ts` 自己做通用高亮。独立端复用了截断逻辑，但它当前的端口是先读整份文件再截断，因此不对独立宿主作同样承诺。

**为什么把纯逻辑放在不 import `vscode` 的文件里？** 为了可测、可跨宿主复用。`src` 现有 216 个 TypeScript 文件、32,349 行（`application` 100 文件 / 16,768 行；`adapters` 74 / 10,933；`composition` 15 / 1,065；`ui` 26 / 3,555）。测试套件是 144 个测试文件、1,647 条用例，由 vitest 在纯 Node 里跑，不启动 VS Code——只有把解析、格式化、排序、高亮、布局与 `vscode` 解耦才做得到。也正是这种解耦让独立 HTTP 宿主与 `wispkit-dsh` 能直接复用 graph3d 模型与页面构造器，而不必复制代码。

**为什么 3D 不复用 Mermaid 的渲染器？** Mermaid 输出 2D SVG，没法直接变成可旋转的 3D 场景；3D 需要的是拓扑（谁连谁），不是样式。Wispkit 只解析拓扑、自己布局，用与 Mermaid 主题的视觉一致性换来离线运行、零 CDN 与可单测的布局（见[已知限制](limitations.zh-CN.md)）。独立宿主两者都提供：2D 用 `mermaid-lib.js`，3D 用 three.js bundle。

## 规模

| 项 | 值 |
|---|---|
| 应用核心 | `src/application` — 100 个 TS 文件，16,768 行 |
| 适配器 | `src/adapters` — 74 个 TS 文件，10,933 行 |
| 组合根 | `src/composition` — 15 个 TS 文件，1,065 行 |
| UI 页面构造器 | `src/ui` — 26 个 TS 文件，3,555 行 |
| 整棵源码树 | `src` — 216 个 TS 文件，32,349 行（2026-12-26 按换行计数实测） |
| 前端 | `media` 下 22 个手写 JS 文件（11,291 行，含 `shared/`），`out/web/` 里 12 个 esbuild webview 产物，另加复制来的 `mermaid-lib.js` |
| 测试 | 144 个测试文件 / 1,647 条用例（`tests/unit/regression` 72、`tests/unit/application` 30、`tests/unit/adapters` 28、`tests/unit/ui` 7、`tests/unit/composition` 2、`tests/contract` 5） |
| 随扩展分发的原生工具 | `tools/xaml-render`（.NET，framework-dependent） |
| 独立 DSH 插件 | `packages/wispkit-dsh/`（发布壳）+ `src/adapters/inbound/dsh/`（Host/Client 源码）— 构建暂存到 `out/dsh-plugin/`；不进 VSIX |
