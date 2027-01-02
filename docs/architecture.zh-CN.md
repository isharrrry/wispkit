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

Wispkit 是「一个核心、三个宿主」。VS Code 扩展与独立本地 Web/CLI 工具由同一棵 `src/` 源码打成形制不同的两个 CJS 单文件；DSH 插件的 Host/Client 源码在 `src/adapters/inbound/dsh/`，发布包壳在 `packages/wispkit-dsh/`（构建暂存到 `out/dsh-plugin/`），其 Host 把独立端 HTTP 路由（共享页面、路由与消息桥）挂载到 `/wispkit` 下，Client 通过 `dsh-ide-code` 注册可编辑文档、工具、面板与菜单；不进 VSIX。

```text
src/
  main.ts                         独立端入口：装配运行时并调用 CLI 适配器
  adapters/
    inbound/vscode/entry.ts       VS Code 入口（物理 14 行：4 行注释 + 8 行代码）：委托给 composition/vscode.ts
    inbound/vscode/**             VS Code 入站适配器：12 个编辑器、面板、树视图、命令、设置
    inbound/cli/**                参数解析、帮助/版本呈现、运行循环与退出码
    inbound/http/**               回环 HTTP 服务、路由、鉴权 / 路径守卫 / Range 中间件、各视图 handler
    inbound/dsh/**                DSH Host / Client 源码（Cordis 插件在 /wispkit 下挂载独立 HTTP 路由 + 浏览器客户端）；构建暂存到 out/dsh-plugin/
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

`npm run check:arch`（dependency-cruiser，配置 `.dependency-cruiser.cjs`）扫描整棵 `src/`，出现越界或循环即失败；实测 **0 违规，231 个模块、705 条依赖**。这些规则是机械静态门禁而不是运行时沙箱，与 `src/application/**`、`src/ui/**` 的 ESLint strict 规则以及下面的 vitest 测试层互相补充。破例台账（EX-01 至 EX-06）见 [NodeJS 规范重构](nodejs-spec-refactor.zh-CN.md)。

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
| Markdown | `markdown/` — 贡献聚合、`RenderMarkdown` 用例与渲染器端口 | `ui/markdown/{page,theme,mermaid-theme}.ts`、`media/markdown.js` | VS Code 经 `markdown.api.render` 端口渲染；独立端与 DSH 在 HTTP handler 里用 `markdown-it` 渲染正文（注入 `data-line` 源映射属性，使段落就地编辑可用）并复用同一前端 |
| Mermaid | `graph3d/model/mermaid.ts` 拓扑解析同时供状态徽标复用 | `ui/mermaid/{page,status}.ts`、`media/mermaid.js` | VS Code 里 `.mmd` 的 2D 预览交给宿主内置 Mermaid 预览脚本；独立端加载 `mermaid-lib.js` |
| 图片 / 视频 | 仅 `shared/media/formats.ts`（格式分类） | `ui/image/page.ts`、`ui/video/page.ts`、`media/image.js`、`media/video.js` | 资源 URL 与消息处理留在适配器 |
| HTML | 除共享链接改写外无独立业务包 | `ui/html/page.ts`（CSP 包装）、`media/html.js` | 按设计使用宽松 CSP；链接路由在 `ui/shared/links/**` |
| XAML | `xaml/` — 渲染用例、输出解析、渲染器端口、错误 | `ui/xaml/{page,highlight}.ts`、`media/xaml.js` | 实际渲染是出站 `.NET` 进程；事实上仅 Windows 可用 |
| 只读文本 | `readonly/` — 预览/截断、关联、用例、端口 | `ui/readonly/{page,highlight}.ts`、`media/readonly.js` | VS Code 适配器经 `FsTextPrefixReader` 只读前缀；独立端的前缀读取器先读整份文件再把预览截断 |
| 3D 图 | `graph3d/` — `model/{markdown-elements,ascii,mermaid,mermaid-file,merge,layout,selection,sources,types,text-layout,node-image}.ts`、用例、节点图片读取端口 | `ui/graph3d/page.ts`、`media/graph3d.js` | 同一模型与 bundle 被独立端服务和 `wispkit-dsh` 复用 |
| 子树 | `subtree/` — `model/{columns,sort,config,explorer-commands,file-actions,drop,path,types,wispkit-view}.ts`、用例、端口 | `ui/subtree/{page,icon-theme}.ts`、`media/subtree.js` | VS Code 宿主端口封装 `workspace.fs`、终端、工具与图标主题 |
| 对比 | `compare/` — defaults、transfer、DTO、用例 | `ui/compare/page.ts`、`media/compare.js` | VS Code 适配器驱动 `vscode.diff` 与命令；独立端提供 `/api/diff` 与两个目录面板 |
| 资源树 | `resource-tree/` — `model.ts`、`paths.ts`、`storage-core.ts`、`transfer.ts`、`folder-state-cache.ts`、用例、端口 | `ui/resource-tree/presentation.ts` | VS Code 里是原生 TreeView（无 webview）；独立端与 DSH 渲染自己的 CRUD 页面；三个宿主共用工作区/根目录内的 `.WispkitView/resource-tree.json` |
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

同一个 `media/markdown.js` bundle 也在独立宿主与 DSH 里运行，但那里由 HTTP handler 用 `markdown-it`（`html: false`，相对图片改写到 `<basePath>/file`——独立端 `/file`、DSH `/wispkit/file`——并注入 `data-line` 源映射属性）给出正文 HTML，并传入**空的**贡献列表——由此带来的差异见下面多宿主各节。

## 3D 可视化的宿主 / 前端分工

3D 面板刻意做成「宿主只供数据、前端只负责画」：

| 层 | 做 | 不做 |
|---|---|---|
| 宿主 / 应用（`application/graph3d/**`、`ui/graph3d/page.ts`、`adapters/inbound/vscode/graph3d/provider.ts`） | 读取 Markdown 或 Mermaid 源码；调用 `extractElementsForSource` 得到图元素（id、name、kind、language、起始行、源码、节点、边、分组、降级说明）；经读取端口附加节点图片；把 `{ fileName, filePath, elements }` 序列化并 HTML 转义进 `<meta id="wispkit-3d-data">` | 不碰 three.js、不做布局、不拼脚本文本 |
| webview（`media/graph3d.js`、`out/web/graph3d.js`） | 从 `<meta>` 读载荷；选择 / 合并左右两侧；调用纯布局函数算坐标；用 three.js + OrbitControls 画气泡、文字 Sprite、边与箭头 | 不直接读文件、不访问 `vscode` API |

graph3d 模型既不 import `vscode`，也不 import three 或 DOM，因此 VS Code 宿主、独立端 HTTP handler、DSH 宿主与 webview 共用同一份代码，并在纯 Node 里用 **vitest** 直接单测。图种解析、ASCII 树解析、同名合并、文字布局与布局策略都在 `src/application/graph3d/model/`；前端只负责选择、相机与绘制。

**three.js 打包**：`media/graph3d.js` 直接 `import * as THREE` 与 `OrbitControls`；esbuild 把 three.js、OrbitControls 与共享 graph3d 源码打进 `out/web/graph3d.js`。它是唯一开 `minify: true` 的 webview bundle，实测 **856,982 字节（约 837 KB）**；其余 8 个 webview bundle 保持未压缩。运行时零 CDN、零网络请求。独立端 `.mmd` 视图另外提供 `out/web/mermaid-lib.js`（2,661,855 字节，从 `mermaid` 运行时依赖复制）来画 2D。

**CSP / nonce**：页面复用 `src/ui/webview/csp.ts` 的严格策略（与内置 Markdown 预览同一套）：`default-src 'none'`；`script-src 'nonce-<随机>'`，不含 `unsafe-inline`；`style-src` / `img-src` / `font-src` 放行 webview 的 `cspSource`、`https:` 与 `data:`（样式另放行 `'unsafe-inline'`）。`<script>` 带同一 nonce，图数据只存在于转义后的 `data-*` 属性里。独立端 HTTP 页面复用同一函数并追加 `connect-src 'self'` 以允许 fetch 消息桥；DSH Host 在 `/wispkit` 下提供同样的页面，并把 HTML 只放进不带 `allow-same-origin` 的沙箱 iframe。HTML 视图是刻意的例外：它自己的宽松 CSP 放行页面内联脚本与 http(s) 脚本（见[已知限制](limitations.zh-CN.md)）。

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

独立宿主与 `wispkit-dsh` 把自己的资源树放在 `<root>/.WispkitView/resource-tree.json`，与 VS Code 使用同一路径，复用 `application/resource-tree/model.ts` 做增删改移与导入导出，并新增按需落盘的 `ensure` 动作；DSH 面板额外提供内部拖拽与从资源管理器添加，两个非 VS Code 宿主都不复用 VS Code 的 TreeView、工作区占位符、文件夹状态警告与外部编辑监听。

**为什么不用 `workspaceState`？** 需求是「可外部编辑、可导出、可导入、可刷新重载」。`workspaceState` 是用户看不见也改不了的扩展私有存储；工作区里的普通 JSON 文件把这一切变成普通文件操作，同时保留 drawcode 式的树交互。代价是并发编辑、坏文件与原子写都得自己处理（见[已知限制](limitations.zh-CN.md)）。

## 本地化层

有三件事让本地化很便宜，另有一件事让它容易出错。

**消息键就是简体中文源串。** `src/application/shared/i18n/messages/` 有八个域文件（`common`、`subtree`、`subtreeHost`、`compare`、`graph3d`、`media`、`resources`、`binary`），各导出 `as const` 的 `EN` 与 `ES` 词表。`src/application/shared/i18n/index.ts` 合并它们并暴露 `t(key, params)`，应用层、页面与 web 视图共用；中文不需要词表，因为键本身就是中文。合并后的词表**各 958 个键**（在编译产物 `out/application/shared/i18n/messages/index.js` 上实测；英文与西语键集合完全一致）。缺译时回退成可读中文，而不是空白标签或裸键。

**宿主注入，前端不携带词表。** `src/ui/webview/i18n.ts` 把当前语言的词表序列化进每个页面的 `<meta id="wispkit-i18n">`；`media/shared/i18n.js` 在加载时读一次并把 `t()` 暴露给前端 bundle。一个 bundle 服务三种语言；切换语言需要重载窗口，因为语言在激活时确定（`composition/vscode.ts` 里的 `setLocale(vscode.env.language)`）。

**清单面是另一套机制。** 命令标题与设置描述走 `package.nls.json` / `package.nls.zh-cn.json` / `package.nls.es.json`（各 92 个键），这是宿主在激活前唯一读取的面。两套机制谁也替代不了谁，所以一条新命令要同时动两边。

**容易出错的地方在于两套机制都是静默失败的。** 一条从未被提取、或提取了却没翻译的字符串，照常编译、照常过 lint、照常通过行为测试；缺口只在用户屏幕上出现。所以 `tests/unit/regression/i18n/localizationCoverage.test.ts` 扫描源码里的 `t(` 调用点，缺键即失败，同一文件还比对三个清单包的键集合。`tests/unit/regression/package/explorerCommandsLabels.test.ts` 守住相邻的失效：一条标题解析不出来的扩展命令，不得退化成裸键，也不得变成好几个都叫 `Open` 的条目。

## 多宿主架构

### VS Code 扩展（原始宿主）

VS Code 用 `out/extension.cjs` 作为入口，运行时按需加载 `out/integrations/` 下的工作台。适配器源码在 `integrations/`，与 `submodules/` 下的锁定上游源码分开。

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
- **服务触达的每条路径都走 realpath 白名单。** 读取先 `realpath` 再判定必须落在允许根列表内（独立端一个根；DSH 以及 `root` 在多个已配置根中选择时为完整多根列表）；写入解析父目录并检查同一边界；逃出根的符号链接被拒绝，越界由路径守卫表现为 HTTP 403。覆盖范围包括 `/view`、`graph3d.refresh` 的 `filePath`、`saveText` / `newFile` / `newFolder` 的父目录、`rename` 源、每个 `wispkit.subtree.fileAction` 的源与目标（`delete`、`rename`、`moveTo`、`drop`、`cut`、`copy`、`paste`、`open`、`openInSystemExplorer`）、对比的源与目标、`wispkit.binary.openTarget`，以及 `systemTerminal` 的 folder。`openExternal` 与 `copyPathToClipboard` 对本地文件路径同样校验允许根（`openExternal` 的非本地目标只允许 `http(s)`、`mailto`、`tel`、`vscode`、`vscode-insiders`）；内存剪贴板里保存的是已规范化的允许路径，粘贴时还会重新校验。`rename`、`newFile`、`newFolder` 的名称拒绝空、`.` / `..`、绝对路径、`/`、`\` 与 NUL。
- **静态资源。** `/assets/*` 只在配置的 `mediaRoot` 下读取；拒绝 `..` 穿越，未知文件返回 404；不存在借静态资源任意读文件的通道。
- **CSP 与输出转义。** Markdown、只读、XAML、graph3d、子树、对比与外壳使用严格 nonce 策略（另加 `connect-src 'self'`）；图片与视频保留各自的 `img-src` / `media-src` 策略。Mermaid 2D 页面使用严格 nonce、仅样式允许内联，标题经 `escapeHtml` 转义，图源码与文件路径经 `jsonForScript` 序列化，因此标题或源码里出现 `</script>` 也无法逃出内联脚本。HTML 视图刻意使用宽松策略；独立端由同源提供且没有 iframe 沙箱，DSH Client 则把它放进不带 `allow-same-origin` 的沙箱 iframe：**只打开可信 HTML，绝不把会话 token 交给不可信内容**；即便在 HTML 页面里，能请求的服务端动作与工具也仍受上述根白名单约束。
- **请求体上限。** `readJsonBody` 读取的 JSON 请求体（`POST /api/message`、`POST /api/resource-tree`）上限 **2 MiB**；超过上限会中止读取并返回 HTTP 413 `请求体过大`，不会无界缓冲。
- **独立端禁用子树工具执行。** `wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`。独立端不读取任何 tools 配置文件、不展开 `${path}` / `${folder}` 模板、不启动任何工具进程；自定义工具仍是 VS Code 专属能力，在 VS Code 中通过 `wispkit.subtree.tools` 配置；独立端仍支持子树文件 CRUD、系统终端与系统打开，VS Code 的终端执行模式不适用于独立端。相关的服务端写入保护：`.wispkit`（渲染临时文件）与 `.WispkitView`（资源树存储）目录由服务保留，用户文件动作命中任一目录内目标时被拒为 `不能写入 .wispkit 保留目录`；写入拒绝符号链接目标（`拒绝写入符号链接`）；`newFile` / `newFolder` 拒绝已存在的目标。JSON 请求体上限 **2 MiB**、超限返回 HTTP 413 `请求体过大` 仍然生效。

**路由**（`adapters/inbound/http/router.ts`）。配置 `basePath` 时（DSH Host 传 `/wispkit`），下表所有路径都挂在该前缀下，页面链接与静态资源也使用该前缀。DSH Host 还把 `/wispkit` 与 `/wispkit/` 映射到外壳路由：

| 方法与路径 | 用途 |
|---|---|
| `GET /` 或 `/index.html` | 服务端渲染的 Wispkit 工作台外壳（`ui/standalone/shell.ts` + `media/standalone.js` + 共享 `media/shared/resource-manager.js`）：顶栏 + 宽屏常驻侧栏 / 窄屏抽屉、多标签（Wispkit 资源管理器 / 文件 / 对比 / 设置 + 动态标签）、能力视图、文件标签、明暗主题与设置；同时设置 HttpOnly token cookie |
| `GET /app` | Android WebView 多标签壳（`ui/android-shell/page.ts` + `media/android-shell.js`）：抽屉标签（对比 / Wispkit 资源管理器 / 文件 / 终端 / 设置）、原路径与压缩包工作区、内置终端；资源管理器与桌面工作台共用 `media/shared/resource-manager.js` |
| `GET /view?path=<p>[&view=<kind>]` | 先对 `p` 做 `realpath` 根白名单解析（根外 / 不存在 → 错误响应），再按解析出的视图种类渲染页面 |
| `GET /file?path=<p>` | 按 MIME 类型提供文件字节；支持单区间 `Range: bytes=…` → 206 + `Content-Range`，非法区间 → 416，否则 200 + `Accept-Ranges: bytes` |
| `GET /dir/?p=<dir>&r=<rel>` | 相对某目录提供文件；作为 HTML 视图的 `<base>`，让相对 CSS / JS / 图片在根内解析 |
| `GET /assets/*` | 提供 `out/web/` 下的静态 JS / CSS |
| `GET /api/health` | `{ ok: true, name: 'wispkit', roots, realRoot, usingFallbackRoot }` |
| `GET /api/storage` | 经 `ListStorage` 列出本机存储设备 / 挂载点（只读） |
| `GET /api/wispkit-view?path=<dir>` | 解析文件夹的 `.WispkitView/Wispkit.json`（或根上的 `Wispkit.json`）：`entry`、`openWith`、`title`、`manifestPath` |
| `GET /api/tree?path=<dir>` | 工作台「文件」标签 / 目录选择器使用的一层目录（目录在前，按名称排序） |
| `GET /api/diff?left=<a>&right=<b>` | 用 `diff` 包对根内两个文本文件给出行级 unified diff（3 行上下文） |
| `GET /api/resource-tree`、`POST /api/resource-tree` | 读写资源树（存于 `<root>/.WispkitView/resource-tree.json`）；GET 返回 `{ store, nodeCount, file }`；POST 动作：`ensure`（把当前树写盘、按需创建文件）、`export`、`import`（`replace` / `merge`）、`addGroup`、`addFolder`、`rename`、`remove`、`move`、`moveUp`、`moveDown` |
| `POST /api/message` | 浏览器页面的消息桥，JSON 请求体，返回 JSON；多根宿主用 `root` 查询参数选择工作区根 |

浏览器页面运行在独立服务端或 DSH Host 里，而不是 VS Code webview 里。`handlers/view.ts` 注入一小段 `acquireVsCodeApi` 桩：`postMessage(msg)` 实际执行 `fetch('${basePath}/api/message?root=…', { method: 'POST', body: JSON.stringify(Object.assign({ path: <页面 URL 的 path 参数> }, msg)) })`；`getState` / `setState` 为空实现。共享前端 bundle 因此无需改动即可运行。桥还暴露 `window.__wispkitBridge`（`postMessage`、`getDirty`、`saveNow`），在 iframe 里运行时向父窗口 postMessage `dirty` / `saveResult`——DSH 可编辑文档客户端据此同步脏状态并在切回文本前强制保存。`markdown-it` 输出的块 HTML 带注入的 `data-line` 源映射属性，使独立端与 DSH 的段落就地编辑都能工作。`handlers/message.ts` 真正处理的消息：`wispkit.save` / `wispkit.saveText`（在根内写文本）、`wispkit.requestSource`（段落编辑取完整源码，返回 `{ type: 'wispkit.source', text }`）、`wispkit.renderXaml`（用当前编辑器文本重渲染，返回 `{ type: 'wispkit.xamlRendered', … }`；渲染器先查 `WISPKIT_XAML_RENDERER`，再查相对 cwd 的仓库路径；临时文件位于 `<root>/.wispkit/xaml-render`）、`wispkit.dirty` / `wispkit.setTheme` / `wispkit.setMermaidTheme`（为共享前端接受的无操作消息）、`wispkit.media.openExternal`、`wispkit.media.copyPath`、`wispkit.media` 且 `action: 'copyPath'`、`wispkit.openLink`（外部或文件目标交给系统打开）、`wispkit.binary.openSystem`、`wispkit.binary.openTarget`（返回 `{ type: 'wispkit.binary.target', ok, path, isDirectory }`，目标受允许根约束）、`wispkit.binary.save`、`wispkit.subtree.read|sort|open|systemTerminal|tool|fileAction`、`wispkit.compare.read|navigate|up|refresh|open|copyPath|fileAction`、`wispkit.graph3d.refresh`。其它一律返回 `{ ok: false, message: '未知消息…' }`。`wispkit.binary.save`（`saveShortcut`）先拒绝非 Windows，返回 `{ type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' }`；Windows 上先经读取路径的 `realpath` 根白名单解析 `.lnk`，读取并解析现有快捷方式，只对提交的字段（`targetPath`、`arguments`、`workingDirectory`、`description`）做 `diffShortcutEdits`，有改动才调用 `shortcutWriter.rewrite`（无改动 → `info`「没有需要保存的改动。」；成功 → `ok`「已保存，属性已刷新。」）。writer 经 Windows 脚本宿主只写回改动字段，图标、热键与未改字段原样保留。 第四轮补充：桥在 `<head>` 顶部（charset meta 之后、任何页面脚本与用户 CSP meta 之前）注入；显式 `msg.path` 优先，页面 URL 的 path 只作缺省；回包可为数组（如对比切根时的 root + level），桥逐条 dispatch；对比新增 `wispkit.compare.navigate` / `.up` / `.refresh`，读子目录的 `read` 不改写栏根。

`wispkit.graph3d.refresh` 读取前先把 `filePath` 交给同一根白名单解析；`wispkit.subtree.systemTerminal` 在生成平台启动命令前先校验 folder 在根内。所有子树文件操作共用安全模型里描述的 `realpath` / 根校验与条目名验证；工具消息在独立端 / DSH 被直接拒绝（自定义工具仅 VS Code 可用）；用户文件写入命中服务保留目录 `.wispkit` 与 `.WispkitView` 时被拒，符号链接写目标被拒，`newFile`/`newFolder` 拒绝覆盖已存在目标。

`handlers/view.ts` 用共享 `ui/` 构造器渲染页面：Markdown（`markdown-it`，`html: false`、`linkify: true`，相对图片 src 改写到 `<basePath>/file`，注入 `data-line` 源映射属性）、Mermaid 2D（内联页面加载 `/assets/mermaid-lib.js`，渲染 / 源码 / 打开 3D 三个按钮）、图片、视频、HTML、XAML（经 `wispkit.renderXaml` 重渲染）、只读文本（适配器先读整份文件，再把预览截到 64 KB / 800 行）、二进制属性页、graph3d、子树、对比与存储器。存储器页面同时承载资源树编辑器（刷新 / 对比浏览 / 打开 JSON 按钮与逐行浏览 / 复制 / 打开资源管理器动作），其存储为共享的 `.WispkitView/resource-tree.json`。

### DSH 插件宿主（`packages/wispkit-dsh/`，包名 `wispkit-dsh`）

`wispkit-dsh` 是独立包（`name: wispkit-dsh`，`version: 0.1.0`，`type: module`）：Host/Client 源码在 `src/adapters/inbound/dsh/`，发布壳在 `packages/wispkit-dsh/`，构建暂存在 `out/dsh-plugin/`。它不进根 VSIX（被 `.vscodeignore` 排除），通过 `dsh-ide-code` 的扩展 API v2（`ideCode` 服务）为 DSH 提供宿主能力，不是 VS Code 扩展。2026-12-28 对等轮之后它不再只有 3D：Host 把独立本地 Web HTTP 路由挂载到 DSH `webServer` 的 `/wispkit` 前缀下，Client 注册默认接管文档 provider、工具、资源管理侧栏面板及对齐的命令 / 菜单。

| 部分 | 文件 | 职责 |
|---|---|---|
| Host 半 | `src/adapters/inbound/dsh/index.js`、`src/adapters/inbound/dsh/host/main.ts` | Cordis 插件，注入 `webServer`；在 `/wispkit` 下挂载独立 HTTP 路由，始终经 DSH 会话鉴权；旧的 `host/graph3d.js` 已移除 |
| Host 核心 bundle | `out/dsh-plugin/host/core.js` | 由 `host/main.ts` 经 `out/node` 打出的 esbuild ESM bundle：独立 HTTP 路由、共享页面、消息桥、资源树 / 存储器 handler 以及 DSH 鉴权 / 允许根逻辑 |
| Host 纯逻辑 bundle | `out/dsh-plugin/host/pure.js` | esbuild 打出的 ESM bundle，内含可复用的 Wispkit graph3d 逻辑（`graphSourceKind`、`extractElementsForSource`、`attachNodeImages`、`renderGraph3dPage`、i18n 语言设置、nonce 生成），供自检使用 |
| Client 半 | `src/adapters/inbound/dsh/client/index.js` → `client.js`（约 734 KB，已重建） | 共享 React；`inject: ['ideCode']`；注册可编辑文档、工具、侧栏面板、命令与菜单；外层包 `window.__ModuleLoader__.load` |
| 媒体 | `out/dsh-plugin/media/*` | 从 Wispkit `out/web/*` 复制的全部浏览器产物（页面 JS/CSS、`graph3d`、`mermaid-lib.js` 与静态资源）；Windows 上另含随包分发的 `xaml-render/` |
| 构建 | `packages/wispkit-dsh/scripts/build.mjs` | 生成 `host/core.js`、`host/pure.js`、`client.js`、`media/`、`demo/` 并在 Windows 上把 `.NET` [XAML 渲染器](../tools/xaml-render/) 文件复制到 `xaml-render/`；复制包清单 / README；复用根 `node_modules` 的 esbuild，无需单独安装；发布 tarball **38 个文件 / 约 1.6 MB** |
| 自检 / 验收 | `tests/dsh/selftest.mjs`、`tools/acceptance/dsh-visible.mjs`、`tests/artifacts/acceptance/real-host/dsh-visible/` | 自检 **24/24**；隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge + UIA 真机验收 **56/56 步**。旧探针（`tests/dsh/probes/verify*.mjs`、`tests/artifacts/acceptance/dsh/legacy-verify*/`，已 gitignore 但磁盘保留作本地证据）作为历史证据：v2 汇总 16/16、上游可编辑文档探针 16/16（见[构建与验证](build-and-verify.zh-CN.md)） |

Host 路由就是共享的独立端路由，挂在 `/wispkit` 前缀下（`/wispkit` 与 `/wispkit/` 返回一个 JSON 信息对象；其余路径转发时去掉前缀；始终要求 DSH `webServer` 鉴权）。沙箱 HTML 视图在渲染时把相对子资源原地改写为 `data:` URL（`inlineHtml: true`）：`<link rel=stylesheet href>`（保留 `media` 等属性）、`<script src>`（保留 `type=module` / `defer` / `async`）、`img`/`source` 的 `src` + `srcset`、递归的相对 CSS `url()` / `@import` 与相对 JS 模块 import（深度上限 4）；内联 `style` 属性不改写。iframe 因此不再向 DSH 发起同源子资源请求，也不注入 DSH 会话桥；`<head>` 注入的链接脚本把非锚点点击 postMessage 给父级 DSH Client，由后者按链接设置在 IDE 内或系统打开：

| `/wispkit` 下的路由 | 行为 |
|---|---|
| `/wispkit` 或 `/wispkit/` | JSON 信息 `{ ok, name: 'wispkit-dsh', base, endpoints }` |
| `/wispkit/view?path=<p>[&view=<kind>]` | 渲染解析出的视图页面；Markdown 图片与页面链接使用 `/wispkit/...`；沙箱 HTML 改用 data URL 内联，不再使用 `<base>` |
| `/wispkit/file?path=<p>` | 按 MIME 提供文件字节，支持单区间 `Range`（206/416） |
| `/wispkit/dir/<编码目录>/<rel>`（兼容旧的 `?p=&r=`） | HTML 视图 `<base>` 用的相对文件；目录编码为路径段，相对 URL 不会丢失目录 |
| `/wispkit/assets/*` | 插件 `media/` 下的页面 JS / CSS / 资源 |
| `/wispkit/api/message` | 共享消息桥（POST、JSON，`root` 查询参数选择工作区根） |
| `/wispkit/api/tree?path=<dir>` | 一层目录 |
| `/wispkit/api/diff?left=<a>&right=<b>` | 根内两个文本文件的 unified diff |
| `/wispkit/api/resource-tree` | `GET` 读取 `<workspace>/.WispkitView/resource-tree.json` 并返回 `{ store, nodeCount, file }`；`POST` 支持 `ensure`、`export`、`import`、`addGroup`、`addFolder`、`rename`、`remove`、`move`、`moveUp`、`moveDown` |
| `/wispkit/api/storage` | 本机存储设备与挂载点（`ListStorage`，只读） |
| `/wispkit/api/wispkit-view?path=<dir>` | 解析 `.WispkitView/Wispkit.json`（或根上的 `Wispkit.json`）为 `entry`、`openWith`、`title`、`manifestPath` |
| `/wispkit/api/health` | `{ ok: true, name: 'wispkit', roots, realRoot, usingFallbackRoot }` |

安全边界：所有路由都经 DSH `webServer` 会话鉴权；非 GET 请求额外做同源校验——有 `Origin` 时其主机必须等于 `Host`，`Sec-Fetch-Site: cross-site` 一律拒绝。允许根 = DSH 宿主 `workspaceRegistry` 中的工作区路径 + `WISPKIT_ROOTS` / `WISPKIT_ROOT` 环境变量（分号分隔）；二者都没有时回退到插件自带的 `demo/`，此时 `/api/health` 返回 `usingFallbackRoot: true`，资源管理面板保持“请先打开工作区”空态并禁用写操作。每个路径都 `realpath` 解析并按完整允许根列表校验（支持多根）；写操作拒绝符号链接并保留 `.wispkit` 与 `.WispkitView`。共享路由沿用上文的 `realpath` 校验、2 MiB JSON 请求体上限、Range 处理、静态资源约束与 CSP 规则。

Client 注册（apiVersion 2 + 我们 `dsh-ide-code` fork 的扩展）：

- **默认接管可编辑文档**（`registerEditableDocument`，11 个格式 provider，`auto: true`、优先级 100, TreeMD 120）：`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`（`.md`/`.markdown`）、`wispkit.mermaid`（`.mmd`/`.mermaid`）、`wispkit.image`、`wispkit.video`、`wispkit.html`（放进不带 `allow-same-origin` 的沙箱 iframe）、`wispkit.xaml`、`wispkit.shellLink`（`.lnk`）与 `wispkit.executable`（`.exe`）。`wispkit.readonlyAuto`（`auto: true`、优先级 50）是兜底 provider：仅在全局只读开关（`wispkit.toggleReadOnly`，默认关闭）打开后匹配未被格式 provider 接管的文件。`wispkit.text` 仅显式打开（`auto: false`，只经命令 / 菜单），因此 `note.txt` 不会被劫持。每个 provider 内嵌 `/wispkit/view?view=…` 的共享页面；Markdown 段落编辑经 `window.__wispkitBridge` 同步脏状态并保存。
- **工具**：`wispkit.convert`, `wispkit.graph3d`、`wispkit.subtree`、`wispkit.compare`——工具 iframe 复用共享独立端页面。
- **侧栏面板** `wispkit.panel`，标题 `Wispkit 资源管理`，两个标签页与头部齿轮打开的 `Wispkit 设置` 模态框：`自定义资源管理`（纯图标工具栏 + tooltip、树条目全名与全路径 tooltip、资源树 CRUD、内部拖拽、从 DSH 资源管理器菜单添加、导入导出、打开 JSON、对比浏览、复制路径、在系统资源管理器中打开、系统终端、重命名 / 移动 / 上移 / 下移 / 删除、刷新）与 `存储器`（宿主存储设备枚举及挂载行的浏览 / 复制 / 系统资源管理器 / 终端动作）。资源树存于 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code 共享，并与独立端统一（独立端此前用 `.wispkit/resource-tree.json`）。
- **菜单**：`explorerEntry`（3D、用 Wispkit 打开、用 DSH 文本编辑器打开、用 Wispkit 只读打开、`.lnk` openDefault/openSystem/openTarget/openViewer、`.exe` openDefault/openSystem/openViewer、文件夹 展示 `.WispkitView` / 浏览子树 / 添加到自定义资源管理）、`explorerBlank`（刷新资源管理）与 `tab`（3D/openWith/reopenAsText/openDefault/lnk openTarget/exe openSystem）。
- **命令**：与 VS Code id 对齐，另有 `wispkit.openGraph3d` 别名、`wispkit.reopenAsText`、`wispkit.openReadonly`，以及资源树 / 存储器 / 二进制命令 id（`wispkit.resourceTree.*`、`wispkit.storage.refresh`、`wispkit.shellLink.*`、`wispkit.executable.*`）。所有注册都包在 `ctx.effect` 里，Cordis 随插件卸载清理。

对 `dsh-ide-code` 的依赖：插件需要我们的 fork（`feat/extension-api`；本地 `client.js` 已重建，754,483 bytes / 736.8 KiB）提供的 API v2 新增能力：`registerEditableDocument` 接受可选 `auto`（默认 true；`listEditableDocuments` 摘要包含 `auto`）、`openDocument(path, { providerId })` 指定 provider 打开路径、`openTextDocument(path, { line?, column? })` 返回 `Promise<boolean>`——把干净的可编辑标签转为普通文本标签，可编辑标签有未保存修改时返回 `false`（因此「用 DSH 文本编辑器打开」不会静默丢改动）。上游 `selftest-extensions2` 142 项检查通过，capabilities 键集合未变；新增 API 记录在 `dsh-ide-code` 仓库文档中。Wispkit 自身现注册 13 个可编辑文档 provider（11 个格式自动 + `wispkit.readonlyAuto` 全局只读兜底 + `wispkit.text` 显式只读）。工作区根发现同时兼容旧 `path`/`root`/`folder` 字段与 DSH 0.4 的 `defaultEnvironmentId` → `environments` 目录资源（包含全部文件夹）。Client 在注册可编辑 provider / 命令 / 菜单前会探测 `registerEditableDocument`、`openDocument` 与 `openTextDocument`；原生 `dsh-ide-code` 仍可使用 4 个工具、资源管理面板与非可编辑的 3D/`.lnk`/`.exe` 菜单，只跳过可编辑面。

### 宿主能力矩阵（实现与验证状态）

图例：**完整 / 基础** = 已实现并有注明的证据实际跑过；**部分** = 只有列出的子集；**未实现** = 该宿主不注册或不处理；**未复测** = 有重构前的真机历史证据，但重构后的产物未在真实宿主里跑过。证据类型缩写：*单测* = vitest（**146 文件 / 1,680 条全部通过**；含 `tests/contract/http/security.test.ts` 的 21 条安全契约、`tests/contract/http/dsh-host.test.ts` 的 17 条 DSH Host 契约、17 条 router 用例、`binary-save.test.ts` 的 5 条 `.lnk` 保存用例及其余契约套件）；*E2E* = `npm run test:e2e`（独立本地 Web + 系统 Edge headless，11 个阶段、6 张截图；子树断言真实行数据 `rows > 0`，资源树断言完整 addGroup → rename → export → import → remove 往返且下一次导出中导入节点已消失，主题断言真实 `emulateMedia({ colorScheme: 'dark' })` 响应；`/favicon.ico` 由路由回 204 避免浏览器 favicon 噪声，脚本打印任何 404 响应 URL 列表——本次为空——并断言所有非 favicon 控制台/页面错误为 0）；*真机 DSH* = `tests/artifacts/acceptance/real-host/dsh-visible/`（隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge + UIA；**56/56 步**，插件自检 **24/24**）；旧 `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（v2 汇总 16/16、上游可编辑文档探针 16/16）作为历史证据保留。VS Code 列是重构前真机历史证据，不因本次更新变成「已复测」。

> **对等轮补充（2026-12-28）**：DSH 不再只有 3D。DSH Host 在 `/wispkit` 下挂载共享独立端路由，Client 注册 8 个格式自动可编辑文档 provider + `wispkit.readonlyAuto`（全局只读模式下自动兜底）+ 仅显式的 `wispkit.text`、3 个工具、`Wispkit 资源管理` 面板及对齐的菜单/命令。独立端可见验收仍为 **23/23**；隔离可见 DSH 验收 **56/56**（第四轮为 25/25）。测试总数为 **146 文件 / 1,680 条**；VS Code 扩展行为不变（只改共享的独立端 HTTP / markdown-render 代码）。

> **第四轮补充（2026-12-26）**：下表 VS Code 列标注的「未复测」按“深度交互未逐项复测”理解；第四轮已用 `tools/acceptance/vscode-gui.mjs` 在 1.151.1 / 1.137.0 / 1.71.2 真实 GUI 中打开全部 9 个自定义编辑器与 2 个视图并验证只读模式（各 21/21 步），因此「打开/渲染」已复测。独立端可见 Edge（23/23）证据见[构建与验证](build-and-verify.zh-CN.md)；DSH 可见窗口现由上面对等轮记录。

DSH 需配套 `dsh-ide-code` 的 `feat/extension-api` 分支（API v2）；`keepAlive` 用于切换标签时保留页面，`refreshExplorer` 用于刷新生成结果。保留页面不等于重启后恢复草稿。

| 能力域 | VS Code | 独立本地 Web / CLI | DSH 插件（`wispkit-dsh`） |
|---|---|---|---|
| TreeMD | `wispkit.treemd` | `--view treemd` · `.tree.md` | `wispkit.treemd` |
| Drawcode | `wispkit.drawcode` | `--view drawcode` · `.dll` `.so` `.out` `.a` `.o` | `wispkit.drawcode` |
| FlowScope | `wispkit.flowscope` | `--view flowscope` · `.csv` `.tsv` `.parquet` `.mat` `.mf4` | `wispkit.flowscope` |
| mdbook / Drawcode | `wispkit.convert` | `--view convert` | `wispkit.convert` |
| Markdown | 完整功能集（重构前真机历史证据）；重构后**第四轮已复测打开/渲染；深度交互未复测** | 基础：`markdown-it` 正文（注入 `data-line` 源映射属性）+ 共享前端，目录 / 工具栏 / 缩放 / 主题可用；Mermaid 围栏由随包 `mermaid-lib.js` 渲染；段落就地编辑经 `wispkit.requestSource` 取源码并通过 `/api/message` 保存；E2E 覆盖 API 级保存；没有 `markdown.api.render`、没有第三方预览脚本 / 样式、没有 drawio、数学公式或代码高亮主题 | **基础（范围与独立端一致）**：自动 provider `wispkit.markdown`（`.md`/`.markdown`）打开 `/wispkit/view?view=markdown` 共享页面（全高 iframe、中文/多语言界面、内置 Mermaid 渲染）；段落编辑经宿主桥（`window.__wispkitBridge`）保存；没有第三方预览脚本 / 样式、drawio、数学公式或代码高亮主题；可见 DSH 验收 56/56 覆盖默认打开、Mermaid SVG 与 Markdown 编辑保存 |
| Mermaid 2D | `.mmd` 视图委托给已装 / 内置的 Mermaid 预览扩展；**第四轮已复测打开/渲染；深度交互未复测** | 基础：独立 `.mmd` 页面 + 内联的 `mermaid-lib.js`，渲染 / 源码 / 打开 3D 按钮；E2E 只断言库已加载，未断言 SVG 真的画出 | **基础（范围与独立端一致）**：自动 provider `wispkit.mermaid`（`.mmd`/`.mermaid`）打开带 `mermaid-lib.js` 的共享页面；可见 DSH 验收打开了 `demo.mmd` |
| 图片 | 完整：缩放 / 平移、右键菜单、另存为 / 兜底（历史证据） | 基础：共享图片视图经 `/file` 缩放 / 平移；E2E 验证图片解码成功；右键菜单只支持复制路径 / 外部打开，「另存为」未接通 | **基础（范围与独立端一致）**：自动 provider `wispkit.image` 经 `/wispkit/file` 打开共享图片页；右键菜单只支持复制路径 / 外部打开；可见 DSH 验收打开了 `pic.svg` |
| 视频 | 完整 `<video>` 视图 + 系统播放器兜底（历史证据） | 基础：共享视频视图经 `/file` 提供，Range（206/416）由契约测试验证；实际播放 UI 未被 E2E 覆盖 | **基础（范围与独立端一致）**：自动 provider `wispkit.video` 经 `/wispkit/file`（支持 Range）打开共享视频页；可见 DSH 验收打开了 `sample.mp4` |
| HTML | 宽松 CSP 包装 + `vscode://` 路由（历史证据） | 基础：宽松 CSP 包装页由同源服务提供，`<base>` 指向 `/dir/`，相对资源经 `/dir` 解析；没有 iframe 沙箱，没有 `vscode://` 路由；E2E 正常路径未覆盖；**只打开可信 HTML，绝不把会话 token 暴露给不可信内容**——服务端文件动作仍受根白名单约束，自定义工具在独立端禁用 | **基础（沙箱隔离）**：自动 provider `wispkit.html` 把共享宽松 CSP 页面放进**不带 `allow-same-origin` 的沙箱 iframe**（`allow-scripts allow-forms allow-modals allow-popups allow-downloads`），页面脚本无法触达同源 DSH API / 会话；相对样式表/脚本原地改写为 `data:` URL（保留 `media`、`type=module`、`defer` 等属性；递归内联 CSS `@import`/`url()`、模块 import 与 `srcset`；内联 `style` 属性不改写），`img`/`source` 的 `src`/`srcset` 变成 data URL，CSP 放行 `data:`，单个内联资源上限 16 MiB（超出则保留相对 URL），`<head>` 注入的链接脚本把点击交给 DSH Client（相对与 `vscode://file/` 默认 IDE 内打开，关闭设置后走系统打开器），且不注入 DSH 会话桥；外部 http(s) 资源保持外链；可见 DSH 验收打开了 `page.html` 并在 IDE 内打开了其中的相对与 `vscode://file/` 链接 |
| XAML | Windows 上经 .NET WPF 渲染器完整渲染（历史证据）；静态快照 | 基础：Windows 且找到 .NET 渲染器（先查 `WISPKIT_XAML_RENDERER`，再查随包 `xaml-render/XamlRender.exe`，最后查相对 cwd 的 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe`）时输出真实 PNG，并经 `wispkit.renderXaml` 用当前编辑器文本重渲染；非 Windows 或找不到渲染器 → 只显示源码与失败原因；临时文件在 `<root>/.wispkit/xaml-render`（临时源码在 `finally` 中删除、失败 PNG 删除、超过 6 小时的预览会清理；`safe-dir.ts` 拒绝符号链接 / junction 逃逸） | **基础（范围与独立端一致）**：自动 provider `wispkit.xaml` 打开共享「源码 + 渲染」页；`wispkit.renderXaml` 返回 `{ type: 'wispkit.xamlRendered', … }`；插件自带 `xaml-render/XamlRender.exe` 并优先查找；临时文件位于 `<root>/.wispkit/xaml-render`（临时源码在 `finally` 中删除、失败 PNG 删除、超过 6 小时的预览会清理；`safe-dir.ts` 拒绝符号链接 / junction 逃逸）；可见 DSH 验收打开 `view.xaml` 并要求渲染出 PNG |
| 只读文本 | 全局模式、编辑器关联、只读前缀读取器、解锁编辑（历史证据） | 基础：独立只读页面，适配器先读整份文件再把预览截到 64 KB / 800 行；没有全局模式 / 关联 / 解锁回原生编辑器 | **基础**：显式 `wispkit.text`（`auto: false`）经菜单 / 命令（`wispkit.openReadonly`）或显式 provider id 打开；`wispkit.readonlyAuto`（`auto: true`、优先级 50）在 `wispkit.toggleReadOnly` 切换会话级全局只读开关后，额外匹配未被格式 provider 接管的文件（默认关闭）。共享截断只读页；无关联 / 解锁回原生编辑器；可见 DSH 验收确认 `note.txt` 不会被 Wispkit 自动接管 |
| `.lnk` / `.exe` 属性页 | 解析 + 属性页；`.lnk` 改写仅 Windows；打开策略（历史证据） | 两者都解析 + 展示属性页并支持系统打开；**`.lnk` 改写已在 Windows 实现**，复用同一 `PowerShellShortcutWriter` / `diffShortcutEdits`，`.lnk` 路径经读取 `realpath` 根白名单校验；非 Windows 返回明确错误 `只有 Windows 能改写快捷方式。`。单测：`tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条（非 Windows 报错、越界拒绝、坏字节、Windows 成功把目标路径改动交给 writer、无改动返回 `info` 且不调 writer）；Windows 真机 smoke 把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并读回成功。浏览器 E2E 未操作该表单；非 Windows 拒绝仅单测 | **基础（范围与独立端一致）**：自动 provider `wispkit.shellLink`（`.lnk`）与 `wispkit.executable`（`.exe`）打开共享二进制属性页；资源管理器 / 标签菜单新增 openDefault / openSystem / openTarget / openViewer 及可执行文件 openSystem/openViewer；`wispkit.binary.openTarget` 在允许根内解析快捷方式目标；Windows `.lnk` 保存走同一共享消息 handler（可见 DSH 验收只打开了 `demo.lnk` / `demo.exe` 属性页，未点击保存） |
| 子树 | 完整面板：可配置列、图标主题、自定义工具、含拖出到系统资源管理器的拖放、终端（历史证据） | 基础：固定列（名称 / 大小 / 类型 / 修改时间）、目录读取、排序、新建文件/文件夹、重命名、复制/剪切/粘贴、删除、移动、系统打开；`wispkit.subtree.fileAction` 的所有源 / 目标路径都经 `realpath` + 根白名单校验，条目名拒绝分隔符 / `..` / 绝对路径 / NUL；写入拒绝符号链接目标；服务保留目录 `.wispkit` 与 `.WispkitView` 内目标被用户文件动作拒绝（`不能写入 .wispkit 保留目录`），服务内部目录也拒绝符号链接 / junction 逃逸（`safe-dir.ts`）；保留目录及其文件同样不得作为 `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` 的源；`newFile`/`newFolder` 拒绝覆盖已存在目标；`systemTerminal` 的 folder 也校验根。**独立端禁用自定义工具执行**：`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 文件、不展开 `${path}`/`${folder}`、不启动工具进程。无工具配置 UI、无图标主题、无拖出。E2E 断言子树真实行数据（`rows > 0`） | **基础（范围与独立端一致）**：工具 `wispkit.subtree` 内嵌共享子树页面；资源管理器文件夹菜单「浏览子树」与资源管理面板点击文件夹均可打开；固定列、禁用自定义工具、无图标主题 / 拖出；可见 DSH 验收打开了文件夹子树并看到真实行 |
| 自定义资源管理 / 存储器 | 完整 TreeView 增删改移、拖放、占位符、`.WispkitView/` 内原子 JSON、含挂载点的存储器 TreeView（历史证据） | **基础（对齐 VS Code 视图形式）**：工作台与 Android 壳的「Wispkit 资源管理器」标签共用 `media/shared/resource-manager.js`：`自定义资源管理`（虚拟分组 / 文件夹树、`${workspaceFolder}` 占位符按当前根解析、CRUD、内部拖放、上移 / 下移 / 移动到…、导入导出、打开 JSON、对比浏览、复制路径、系统资源管理器、系统终端；删除只删树条目）与 `存储器`（设备 / 挂载点、允许根门控、刷新；Android 隐藏桌面专属系统动作）；资源树存于 `<root>/.WispkitView/resource-tree.json`，经 `/api/resource-tree` 读写；旧 `--view storage` 页仍保留给该视图；无文件夹状态警告、外部编辑监听或 OS 挂载 / 卸载 | **基础**：侧栏面板 `wispkit.panel`（`Wispkit 资源管理`），标签页 `自定义资源管理`（CRUD、内部拖拽、从 DSH 资源管理器菜单添加、导入导出、打开 JSON、对比浏览、复制路径、打开系统资源管理器、系统终端、重命名 / 移动 / 上移 / 下移 / 删除、刷新）与 `存储器`（宿主存储设备枚举；挂载行浏览 / 复制 / 系统资源管理器 / 终端）。资源树存于 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code / 独立端共享（内部读写经 `safe-dir.ts` 拒绝为符号链接 / junction 的 `.WispkitView`）；无工作区占位符、文件夹状态警告、外部编辑监听、从 DSH 资源管理器拖入或 OS 挂载 / 卸载。可见 DSH 验收 56/56 覆盖 CRUD、资源管理器添加、JSON 路径与存储设备列表 |
| 对比 | 完整 comparePanel + VS Code diff / 命令（第四轮复测打开/渲染；深度交互未复测） | 基础：双栏目录浏览（左 = 传入目录，右 = 白名单允许根 `realRoot`）；共享排序 / 文件操作；`navigate/up/refresh` 已实现（第四轮）；`/api/diff` 返回两文件 unified diff（契约测试覆盖）；没有 VS Code diff 编辑器；第四轮可见 Edge 验收覆盖双栏渲染与输入路径跳转 | **基础（范围与独立端一致）**：工具 `wispkit.compare` 内嵌共享双栏页面 + `/wispkit/api/diff`；可见 DSH 验收从资源管理面板打开了双栏对比 |
| 3D 图浏览 | 完整 `wispkit.graph3d` 面板（历史真机证据）；重构后**第四轮已复测打开/渲染；深度交互未复测** | 完整：共享 graph3d 页面 + 内联 three.js bundle，经 `--view graph3d` 或 `.md`/`.mmd` 打开；E2E 观察到 canvas 已创建 | **完整**：工具 `wispkit.graph3d` + 命令（`wispkit.openGraph3d` / `wispkit.graph3d.open`）+ 资源管理器 / 标签菜单打开共享 3D 页面；可见 DSH 验收 56/56 覆盖 WebGL canvas、布局数据（`__wispkitGraph3dSelftest`）、菜单启动、刷新后重开；自检 24/24 |
| 命令 / 菜单 / NLS | VS Code contributions + 清单 NLS + `t()` 词表 | 自己的工作台外壳（顶栏 + 侧栏 / 抽屉多标签、文件标签、能力视图、Wispkit 资源管理器、设置与明暗主题）与 Android 多标签壳共用资源管理器；页面复用 bundle 注入的 i18n meta；不需要清单 NLS | **在 DSH API 范围内完整**：可编辑文档 provider（8 个格式自动 + 全局只读兜底 `wispkit.readonlyAuto` + 仅显式 `wispkit.text`，共 10 个）、3 个工具、`wispkit.panel`（`Wispkit 资源管理`，纯图标工具栏 + tooltip、全路径行 tooltip）与面板内 `Wispkit 设置` 模态框（命令 `wispkit.settings.open`；默认开启 IDE 内打开链接、Mermaid 主题、删除确认、全局只读开关、允许根目录）、与 VS Code id 对齐的命令并加 `wispkit.openGraph3d` / `wispkit.reopenAsText` / `wispkit.openReadonly` / `wispkit.toggleReadOnly` / `wispkit.settings.open` 及资源 / 存储 / 二进制 id、`explorerEntry` / `explorerBlank` / `tab` 菜单；页面接受 `?theme=` / `?lang=`（回退 Accept-Language），共享页面跟随 Wispkit i18n 与 DSH locale（已验证中文界面），插件标签为中文；可见 DSH 验收 56/56 覆盖真实资源管理器 / 标签右键菜单、命令面板、键盘与 UIA；仍缺 Electron 原生快捷键（Web 形态没有 Electron 宿主）、隔离 profile 外安装与其它 DSH 构建 |
| 仅 VS Code 生态集成 | 按定义存在：默认 / 可选编辑器接管、`editorAssociations`、`markdown.previewScripts/Styles`、`markdownItPlugins`、扩展贡献的命令 / 菜单、`workspace.fs`、`vscode://` 链接、拖出到系统资源管理器、另存为 / drawio 等宿主动作 | **不可用**（未实现，独立宿主范围外） | **不可用**；只有 DSH `ideCode` API 提供的那部分——没有 VS Code 集成终端、编辑器标题 / 行内图标、在 VS Code 中打开、设置 UI、扩展贡献的命令 / 菜单、第三方 Markdown 预览脚本或 drawio |

`dsh-ide-code` API v2 现在是 Wispkit 的真实依赖：我们的 fork 为 `registerEditableDocument` 增加可选 `auto`，并增加 `openDocument(path, { providerId })` 与 `openTextDocument(path, { line?, column? })`。Wispkit 注册 8 个格式自动 provider + `wispkit.readonlyAuto`（全局只读兜底）+ 仅显式 `wispkit.text`；上游 `selftest-extensions2` 142 项检查通过，capabilities 键集合未变。旧的探针插件（`tests/dsh/fixtures/v2-editable-probe`，`editable-summary.json` 16/16：revision r1 → r2、`dirty=true`、1200 ms 后无自动保存、关闭确认、磁盘哨兵未写）继续作为上游 API 流程的历史证据；Wispkit 自身的可编辑文档行为由可见 DSH 56/56 验收验证（默认打开格式、`note.txt` 不被劫持、先切文本再重新用 Wispkit 打开、Markdown 编辑保存）。

## 设计理由

**为什么用 `CustomEditorProvider` 而不是 `webviewPanel`？** 因为扩展要**接管打开方式**——双击 `.md` 必须落到这个视图。`webviewPanel` 只能由命令创建，赢不了打开方式的竞争（Simple Browser 正是这种形态，所以无法被接管）。

**为什么媒体右键只上报「索引 + 类型」？** webview 里的资源地址是 `vscode-webview://`，**反解不出真实文件路径**。前端拿不到路径，就只能上报位置，由宿主回原文取路径与源码；图片再用 `alt` 交叉校验，索引错位也能救回。

**为什么走隐藏的 `markdown.api.render` 命令？** 自己实现 Markdown 渲染会丢掉第三方 `markdownItPlugins`（mermaid、katex 完全靠它）。走内置命令就是复用官方管线，代价是依赖一个未文档化的命令。独立宿主做的是相反取舍：`markdown-it` 换来不依赖 VS Code 生态的自包含预览，代价是失去所有已装扩展的贡献。

**为什么只读模式不创建 `TextDocument`？** 目标正是「省掉加载成本」。只有 `CustomEditorProvider` + 直接读文件头，才能不把整份文件拉进内存；代价是失去官方语法着色，所以 `ui/readonly/highlight.ts` 自己做通用高亮。独立端复用了截断逻辑，但它当前的端口是先读整份文件再截断，因此不对独立宿主作同样承诺。

**为什么把纯逻辑放在不 import `vscode` 的文件里？** 为了可测、可跨宿主复用。`src` 现有 220 个 TypeScript 文件、33,421 行（`application` 100 文件 / 16,672 行；`adapters` 78 / 12,140；`composition` 15 / 1,050；`ui` 26 / 3,532）。测试套件是 146 个测试文件、1,680 条用例，由 vitest 在纯 Node 里跑，不启动 VS Code——只有把解析、格式化、排序、高亮、布局与 `vscode` 解耦才做得到。也正是这种解耦让独立 HTTP 宿主与 `wispkit-dsh` 能直接复用 graph3d 模型、页面构造器，并通过挂载在 `/wispkit` 的共享独立端路由复用整套页面与消息管线，而不必复制代码。

**为什么 3D 不复用 Mermaid 的渲染器？** Mermaid 输出 2D SVG，没法直接变成可旋转的 3D 场景；3D 需要的是拓扑（谁连谁），不是样式。Wispkit 只解析拓扑、自己布局，用与 Mermaid 主题的视觉一致性换来离线运行、零 CDN 与可单测的布局（见[已知限制](limitations.zh-CN.md)）。独立宿主两者都提供：2D 用 `mermaid-lib.js`，3D 用 three.js bundle。

## 规模

| 项 | 值 |
|---|---|
| 应用核心 | `src/application` — 100 个 TS 文件，16,672 行 |
| 适配器 | `src/adapters` — 77 个 TS 文件，11,872 行 |
| 组合根 | `src/composition` — 15 个 TS 文件，1,050 行 |
| UI 页面构造器 | `src/ui` — 26 个 TS 文件，3,532 行 |
| 整棵源码树 | `src` — 220 个 TS 文件，33,421 行（2026-12-28 按换行计数实测） |
| 前端 | `media` 下 22 个手写 JS 文件（11,269 行，含 `shared/`），`out/web/` 里 12 个 esbuild webview 产物（含 `mermaid-lib.js` 与静态资源共 25 个文件） |
| 测试 | 146 个测试文件 / 1,680 条用例（`tests/unit/regression` 72、`tests/unit/application` 30、`tests/unit/adapters` 29、`tests/unit/ui` 7、`tests/unit/composition` 2、`tests/contract` 6） |
| 随扩展分发的原生工具 | `tools/xaml-render`（.NET，framework-dependent） |
| 独立 DSH 插件 | `packages/wispkit-dsh/`（发布壳）+ `src/adapters/inbound/dsh/`（Host/Client 源码）— 构建暂存到 `out/dsh-plugin/`；tarball **38 个文件 / 约 1.6 MB**；不进 VSIX |
