---
type: Guide
title: 开发过程与踩坑
description: 这台扩展是怎么一步步做出来的，以及每一个真实踩过的坑的现象、根因与做法；面向要改它的人
tags: [development, pitfalls, process]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-10-19T14:40:00+08:00 }
---

# 开发过程与踩坑

[中文]（本文仅中文）

> 这篇不介绍功能，只讲两件事：**功能是怎么一步步验证出来的**，以及**哪些地方会让人踩坑**。
> 每一条坑都标了现象和根因，能复现；没有实测过的推测一律标「未验证」。

## 一、开发节奏：先冒烟，再写代码

这个扩展的每个功能都走同一条路径，顺序不能颠倒：

| 阶段 | 做的事 | 为什么必须先做 |
|---|---|---|
| 1. 冒烟 | 在真实 VS Code 里确认要用的 API / 扩展点**确实存在、签名如预期** | 文档写的和实际能用的经常不一致；早期 plan 以 1.71.2 为基线，实机是 1.137.0，行为差很多 |
| 2. 纯逻辑先行 | 解析、格式化、排序、高亮这类不碰 `vscode` 的代码先写 + 单测 | 这些是当前 1,680 个用例的主体，能在纯 Node 里跑，不必起 VS Code |
| 3. 宿主接线 | 把纯逻辑接到 provider / webview 上 | 接线错误编译器能抓一部分，运行时才能抓全部 |
| 4. 探针实测 | 用真机探针读 webview 里的 computed style、节点数、CSP 违规 | **目视看不出的错误**（行高重叠、配色变黑、图片被拒载）只能靠探针读数值 |
| 5. 打包安装 | `npm run package` → 装进真实 VS Code 手动点一遍 | 打包后的资源路径、`.vscodeignore` 与开发态不同 |
| 6. 目视 | 真人看一遍 | 探针证明"值对"，证明不了"好看" |

**关键教训**：第 1 步不是形式。本扩展的 XAML 渲染方向就因为在冒烟里发现了 `System.Xaml` 与 WPF 依赖属性不兼容，才避免在错路上写几百行（见 §4.4）。

## 二、平台基线

| 项 | 值 | 说明 |
|---|---|---|
| VS Code | **1.151.1**（默认标准安装位置，可用 `WISPKIT_VSCODE_151` 覆盖）、**1.137.0**（`WISPKIT_VSCODE_137`）、**1.71.2**（`WISPKIT_VSCODE_171`） | 第四轮真实 GUI 验收三版各 21/21 步（9 编辑器 + 2 视图 + 只读模式），证据在 `tests/artifacts/acceptance/real-host/vscode-*`；1.71.2 的 CDP 用 raw 回退（Playwright connectOverCDP 不兼容旧 Electron） |
| Node / npm | 本轮实测 **Node v24.24.0 / npm 11.21.3**（当前 CI 固定 24.24.0） | esbuild 打 12 个 webview bundle、`out/extension.cjs`、自包含 `out/wispkit.cjs`，并复制 `out/web/mermaid-lib.js` |
| .NET | 10（`Microsoft.WindowsDesktop.App`） | 仅 XAML 渲染器需要；独立端 XAML 也只在 Windows 找到渲染器时可用 |
| 测试框架 | **vitest 3.2.4 + jsdom**（只有一个 runner；mocha、`@types/mocha`、`.mocharc.json` 已移除） | `npm test` = `npm run compile && vitest run`；vitest 直接运行 `tests/**/*.test.ts` 的 TS 源。`npm run typecheck`（`tsc --noEmit && tsc -p tsconfig.tests.json`）对 src 与 tests 均 0 错；`typecheck:tests` 别名同样退出 0，测试类型检查已纳入主门禁（历史 363 个夹具错误已修复） |

## 三、踩坑清单

下面按区域分组。每条格式都是 **现象 → 根因 → 做法**。

### 4.1 webview 与 CSP

| 现象 | 根因 | 做法 |
|---|---|---|
| 页面报 `Could not load data for data-settings` | 我们的配置 meta 用了 `data-settings`，而**内置** `media/index.js` 正好按该属性取数据 | 改名为 `data-wispkit`，并加断言防回归 |
| 内置 `media/index.js` 一加载就崩 | 它顶层调用 `acquireVsCodeApi()`，而该 API **在一个 webview 里只能调用一次**；我们的前端也要它 | 有意**过滤**掉内置 `index.js`（保留它的样式：正文排版用的就是它们）。它提供的复制按钮/图片原生菜单本扩展已自行实现 |
| mermaid 放大后图变黑（正文里正常） | 克隆 svg 时 `removeAttribute('id')`，而 mermaid 把配色写在 `<style>#mermaid-abc .node rect{fill:...}</style>` 这种 **id 作用域**规则里 → 规则全失配 → 填充回落成黑 | 克隆时**换新 id** 并同步改写内联 `<style>` 的作用域 |
| 图片视图里所有图片都显示不出来 | `localResourceRoots` 只含扩展目录，而**图片本体在工作区** → 被 webview 拒载 | 把图片父目录加进 `localResourceRoots` |
| 前端想拿图片真实路径拿不到 | webview 里的地址是 `vscode-webview://`，**反解不出真实文件路径** | 前端只上报「第几个元素 + 类型」，路径与源码由**宿主**回 Markdown 原文里取（`src/application/shared/media/parse.ts` 纯函数）；图片再用 `alt` 交叉校验，索引错位也能救回 |
| CSP 拦截自定义前端脚本 | `default-src 'none'` 下所有脚本必须带 nonce | 每个页面注入 nonce；`media/subtree.js` 用 `<script type="module" nonce=...>` 直接引源文件（自包含 ESM，不走 esbuild） |
| mermaid 图**点开放大后反而更模糊**，图形被横向压扁、看着像黑白线稿 | 两件事叠在一起：①放大台的父级是 `display: flex`，`width: 3342px` 被 `flex-shrink` 压回容器宽度（574px）而高度不受限 → 宽高比破掉，实测 3342×1350 的图被画成 281×661，横缩 6 倍；②缩放靠 `transform: scale()` 且写了 `will-change: transform`，Chromium 会把元素栅格化成一个图层位图，再放大只是**拉伸那张位图** | 舞台加 `flex: 0 0 auto` 禁止收缩；矢量图改用**布局宽高**缩放（`width/height` = 原尺寸 × scale），`transform` 只留平移；去掉 `will-change` |
| 首屏的 mermaid 块没有 `data-line`，点它**前面**那段会把整段围栏吞进编辑框（实测 88 行、2065px 高） | 源映射接力要用源码做自校验，而源码以前只在**进编辑模式**时才向宿主请求；首屏替换发生在源码到达之前 → 校验拿不到行号 → 整条放弃，那个空洞让前一段的区间一路延伸到下一个已知块 | 打开文档就请求源码；并且**取映射表前补漏**（邻居夹区间 + 只认唯一一段围栏），不再赌某个时机 |
| `.mmd` 视图里图**靠右**，与 Markdown 预览的同一张图位置不同 | 内置 Mermaid 脚本把 `.mermaid` 包进 `.mermaid-wrapper > .mermaid-content`，并用 `transform: translate((容器宽 − SVG 宽)/2)` 居中；页面样式又给 wrapper 写了 `display:flex; justify-content:center`，内容先被 flex 居中一次，transform 再叠加一次 → 整体右移半个容器宽 | wrapper 只保留 `width:100%`，居中完全交给内置脚本；单测锁定该规则里不能出现 `display:flex` / `justify-content` |
| Markdown 浏览器**切换明暗主题后 Mermaid 图变空白** | 内置预览脚本监听 `vscode.markdown.updateContent` 后执行 `init()`：先删掉所有 `.mermaid > svg`，再把容器 `textContent` 当源码重新渲染。已渲染的容器里只有 SVG，删完就是空字符串 → 不渲染；且每次 `DiagramManager.setup()` 都会再套一层 `.mermaid-wrapper` | 派发事件前统一走 `refreshMermaidDiagrams()`：从 `data-vscode-context.mermaidSource` 取回源码，把最外层 `.mermaid-wrapper` 整体换成干净的 `<div class="mermaid">源码</div>`，再写主题配置并派发；解析途中的空容器（data 里已有源码）也要还原 |
| Markdown 打开瞬间工具栏图标**巨大**，样式加载完才恢复正常 | 图标是内联 `<svg class="wispkit-btn-icon">`，尺寸只写在外部 CSS 里；外部样式表到达前 SVG 按替换元素默认尺寸 **300×150** 渲染 | 每个图标 SVG 带 `width`/`height` **属性**兜底（CSS 仍可覆盖，滑块用 10px），并在 `<link>` 前内联一组最小关键样式定住工具栏形状 |
| 3D 气泡里的长名称只剩前半截，后面的字**凭空消失** | `createTextSprite` 固定按 `mainSize*4.6` 折行、主文字最多保留 4 行（边标签 2 行），超出部分被丢弃 | 长名称先按空格 / 斜杠 / 反斜杠 / 横杠预换行，再按气泡可用宽高比自适应折行；主文字不截断，纹理超过 2048 时只缩字号。文字 Sprite 的可用矩形改为球的内接矩形（四角在球内），长文本不会从气泡轮廓外露 |
| 3D 文字 Sprite 画出来被左右裁掉（真机截图：`textLayout.ts` 只剩 `tLayout`） | `canvas.measureText` 用的是**调用时刻**的 `context.font`。`fitLabelText` 交替调用 main/detail 两个测量闭包，而闭包内部没有重设 font → 主文字实际按 detail 的小字号测量，画布算窄了，绘制时按主字号画出就被裁 | 两个测量回调内部各自设置字体；这类「测量与绘制必须同字体」的约定写进注释，真机探针用自检钩子核对每行文字完整 |
| 点 Markdown / HTML 里的**相对链接**：跳到系统默认浏览器（Markdown），或完全没反应（HTML / Bench） | `<base href>` 必须指向 webview 资源 URL（否则相对图片与样式加载不出来），于是相对链接被浏览器解析成 `https://file+.vscode-resource…`（Bench 是 `/__resource/…`）。webview 外壳把 `https:` 当外部链接 `openExternal`；不实现链接点击的宿主则什么都不做 | 页面在 `document` **冒泡阶段**截住 `<a>` 点击，把**原始 `href`**（不是 `anchor.href`）经 `wispkit.openLink` 送回宿主；宿主相对文档目录解析后调 `vscode.open` / `vscode.env.openExternal`。拦截后 `stopPropagation()`，外壳不会再按 https 打开一次。`#锚点`、`command:` 与外壳本就支持的 scheme（`http(s)` / `mailto` / 非 file 的 `vscode:`）不拦：前者交给目录 / 浏览器，`command:` 由 `enableCommandUris` 执行，外链仍交给系统 |

**通用原则**：webview 里**不要相信任何"看起来能用"的路径**。所有资源 URL 一律经 `webview.asWebviewUri` 生成，所有跨边界数据一律走 `postMessage` 的消息契约。

### 4.2 VS Code API 的真实边界

| 事实 | 影响 | 依据 |
|---|---|---|
| `markdown.preview.lineHeight` 的语义是**字号倍数**（默认 `1.6`），不是像素 | 填 `26` 表示 26 倍，正文会变成 442px | 内置 `markdown.css:10` 直接 `line-height: var(--markdown-line-height, 22px)` |
| `--markdown-line-height` 由内置渲染器**原样输出**，不能拼 `px`；而 `--markdown-font-size` 需要 `px` | 多拼一个 `px` → 行高变 `1.6px` → 正文/目录/代码块**全部重叠** | `documentRenderer.ts:213` |
| 给 `body` 写 `font` 简写，会挡住内置 `--markdown-font-*` 变量 | 字体、加粗都不像内置预览 | 只注入变量，不写简写 |
| `FileStat` 不暴露 `atime` 与权限位 | 子树视图这两列**恒为 `-`**（编译期就报 `Property 'atime' does not exist`） | 不是 bug，是 API 边界 |
| 内置资源管理器命令**没有可枚举清单** | 无法自动发现"资源管理器右键菜单里有什么" | 只能手工白名单 + 执行前用 `commands.getCommands(true)` 校验 |
| `view/item/context` 的 `inline` 组只对**扩展自己贡献的视图**生效 | **不能**往内置资源管理器树项插图标；文件夹行的两个图标最终走的是 `explorer/context` 菜单 | 用户已接受此限制 |
| `markdown.api.render` 传字符串 → 内置引擎的 `currentDocument` 恒为 `undefined` | 第三方 markdown-it 插件拿不到文档 URI（drawio 的编辑按钮依赖它） | 改传**文档对象** `{ uri, getText }` |
| 漏配 `enableCommandUris` → 所有 `command:` 链接**点了没反应** | 这类失败是静默的，极难发现 | markdown 与 html 视图都要配 |
| `workbench.editorAssociations` 比"打开后拦截替换"更彻底 | 后者会先加载原生编辑器（闪烁 + 白费加载），且能被绕过 | 只读模式改用 editorAssociations |

### 4.3 事件与交互

| 现象 | 根因 | 做法 |
|---|---|---|
| 目录树点击定位不展开折叠的祖先 | 只做了滚动，没更新折叠状态与高亮 | `reveal()` 先展开祖先再定位；文档内 `#锚点` 走同一路径 |
| 列表项点击区域错位 | webview 里的坐标要减 `getBoundingClientRect()`，不是文档坐标 | 统一用元素相对坐标 |
| 高亮器光标偏移 | 高亮层叠在透明 `<textarea>` 下，**token 拼接结果与输入差一个字符，光标就漂** | 高亮器必须**逐字保真**，测试断言逐字相等 |
| 段落编辑框只有一行高，长段落在里面得横向拖 | `textarea` 上写了 `white-space: pre` 且 `wrap='off'`，而 Markdown 的一段通常是**一整行**（没有硬换行）→ `scrollHeight` 只算一行 | 改 `pre-wrap` + `overflow-wrap: anywhere`；此时 `scrollHeight` 才是换行后的真实高度，按它设高即可自适应 |
| 编辑模式下点 mermaid 只会换成源码框，看不到图 | 编辑模式的点击一律交给段落编辑 | 已渲染的图（svg / img）在编辑模式下**优先放大**；容器的外框仍然可点开源码编辑 |
| 3D 里节点明明带了图片，气泡却只显示文字 | `layoutGraph()` 会把 `GraphNode` 重建成只含固定字段的 `LaidOutNode`，新加的 `image` 在这一步被丢掉，前端 `node.image` 恒为 undefined | 给节点加字段时必须同时加到 `LaidOutNode` 与所有构造点；自检钩子 `imagePlans()` 可直接断言「图片 Sprite 确实创建了」 |
| 长文本气泡里文字被左右裁掉 | `fitLabelText` 交替调用主 / 次文字的测量闭包，而 `measureText` 用的是**调用时刻**的 `context.font`；闭包不自己设字体就会拿错字号测量 | 每个测量闭包内部各自设 `context.font`（见 §4.3 的高亮器逐字保真同款思路） |
| 新增布局算法后，下拉里选了没反应或自动变回「自动」 | 算法名在三个白名单里各有一份：页面 `<option>`、前端 `ALGORITHM_LABELS`、纯函数 `LAYOUT_ALGORITHMS`（`normalizeAlgorithm` 会静默丢弃未知值） | 三处必须同一次改动一起加；`graph3dPage` / `graph3dFrontend` 都有枚举断言防漏 |
| 子树条目「拖动完全没反应」：dragstart 后紧跟 dragend，收不到任何 dragover / drop | dragstart 里**同步写 `role="status"` 状态栏** → 工具栏被挤压缩窄时按钮文字的 CJK 折行把工具栏从 38px 撑到 90px → 拖拽源行整体位移，Chromium 直接取消整次拖拽。窗口越窄越容易触发，宽窗口下可能一直不复现 | 按钮禁止收缩与换行：`.wispkit-subtree-btn { flex: 0 0 auto; white-space: nowrap; }`；真机探针在拖动过程中断言工具栏高度不变（`probe-layout-during-drag.mjs`） |
| 从系统资源管理器拖文件进子树**不按 Shift 就没有任何反应** | VS Code webview 的 pre script 在 `dragenter` 发现「全是 File」时通知宿主把 iframe 设为 `pointer-events: none`，把拖拽转交工作台；它的监听器挂在 window **冒泡**阶段，且 dragenter 先检查 `defaultPrevented` | 前端在 `document` **捕获**阶段拦截只含 `Files` 的拖拽：`preventDefault()` 让 pre script 直接返回、`stopPropagation()` 让 dragover / drop 到不了 window 上的转发逻辑（否则会发 `drag` 消息再次禁用 iframe）；高亮与落盘在同一捕获入口复刻 |

### 4.4 XAML 渲染（踩得最深的一块）

这一块值得单开一节，因为它先后走过两条路，第一条走死的证据很有价值。

**探针结论（`XamlReader.Parse` 单文件路径）**：自建样本 **5/5** 成功，真实项目文件 **0/17**。根因分布：`x:Class` 引用未编译类型 7/17、自定义控件类型未知 3/17、MAUI/WinUI 类型 3/17、`Application` 根构造失败 1/17、跨文件 `StaticResource` 1/17、解析成功但根不可视（`ResourceDictionary`）2/17。文本预处理收益为零（删 `x:Class`、删事件处理器后障碍全部收敛到「自定义类型未知」）。

| 现象 | 根因 | 做法 |
|---|---|---|
| 真实项目 XAML **0/6** 全部失败于 `Binding` / `Command` | `System.Xaml` 的 `XamlObjectWriter` 把依赖属性当普通 CLR 属性，遇到 `Binding` 必抛「只能在 DependencyObject 的 DependencyProperty 上设置 Binding」；给 schema context 传程序集**不能**解决 | 改走 WPF 自己的解析路径（认识 DP），并对 `x:Class` / 事件处理器做变体退化 |
| 补全 `clr-namespace` 时类型解析到错误的程序集 | 扩展会把**整个输出目录的 dll** 传给渲染器，第一个未必是 `x:Class` 所在程序集 | 先用 `x:Class` 在已加载程序集里**反查**，命中的排最前 |
| 真实窗口 `new` 不出来 | 窗口构造函数普遍依赖 DI / App 单例 | 不再强求实例化真实类型：按 `--class` → `x:Class` → **根元素对应的 WPF 基类**依次尝试，用 `RootObjectInstance` 让 XAML 往基类实例上填内容。**基类承载是主力路径**，`XamlReader.Parse` 只是最后兜底 |
| `App.xaml` 渲染不了 | `Application` 在同一进程只能有一个实例，且它本就不是可视视图 | 明确不支持，写进限制 |
| Blazor Hybrid 项目渲染出整片空白 | XAML 里只剩 `<BlazorWebView>` 宿主控件，UI 在 Razor 里 | 这是**正确结果**，不是 bug |
| `dotnet build` 报 MC3074/MC6024 | `Microsoft.NET.Sdk` 默认把所有 `**/*.xaml` 当 `Page` 编译 | csproj 设 `EnableDefaultPageItems=false` |
| `DataGrid` 抛 `Cannot find non-neutral culture related to 'en-us'` | `<InvariantGlobalization>true</InvariantGlobalization>` | 移除该属性 |

**官方出路是异常原文自己给的**，不是猜的：

> `Remove the Class directive or provide an instance via XamlObjectWriterSettings.RootObjectInstance.`

**必须接受的前提**：XAML 渲染是**静态快照** —— 无 DataContext、事件不触发、`x:Name` 不写字段、跨文件资源会失败。适合看排版，不适合看运行态。

### 4.5 资源、打包与分发

| 现象 | 根因 | 做法 |
|---|---|---|
| vsix 从 289 KB 涨到 5 MB+ | `demo/`（演示素材 5 MB）被一起打包 | `.vscodeignore` 加 `demo/**` |
| 安装后 README 里文档链接全断 | `docs/` 没进包，而 README 用相对链接指向它 | **docs 必须进包**（重构后为 25 篇对外 Markdown = 8 主题 × 3 语 + 仅中文开发笔记，另加 5 张截图；内部 `nodejs-spec-refactor.zh-CN.md` 排除） |
| `vsce package` 直接中止 | 有相对链接但没给 `--baseContentUrl` / `--baseImagesUrl` | 打包脚本补这两个参数 |
| 换机器后 XAML 渲染报找不到 exe | `tools/xaml-render/bin/Release` 是**运行时加载**的产物，被当成构建垃圾忽略 | 它必须**入库**；忽略规则要精确到 `bin/Debug`、`obj`、`publish`，不能整目录忽略 `bin/` |
| 自编译的 exe 写不了 `%TEMP%` / `%APPDATA%` | 本机沙箱限制（非产品缺陷），D 盘工作区正常 | 自检脚本把输出改到工作区内 |

### 4.6 探针与测试

| 教训 | 具体 |
|---|---|
| **探针缺陷 ≠ 产品缺陷** | M4 曾报 `Could not load data for data-settings`，实为探针漏传扩展 `id`；真实 provider 传了，用户侧无此错 |
| 探针硬编码排版值 → 测不到真配置 | 改为读真实配置换算后再断言 |
| **测试要能变红才有意义** | 用变异测试证明：把 Ctrl 前置加回去 → 5 红；写错贡献键 → 4 红 |
| 时间敏感断言会 flaky | 100 倍缩放时钟 + 5ms 轮询，机器一忙检查点就被"冲过去"；修法是把检查点往窗口里侧挪、容差放宽 |
| 纯逻辑必须能脱离 `vscode` 运行 | 解析/格式化/排序/高亮全部不 import `vscode`，全量 1,680 个用例因此能在纯 Node 里跑 |

### 4.7 本机工具链（Windows 专项）

| 现象 | 根因 | 做法 |
|---|---|---|
| PowerShell 脚本里中文路径变乱码，`Test-Path` 报 MISSING | **PowerShell 5.1 的 `Get-Content` 默认按 ANSI(GBK) 解码**，无 BOM 的 UTF-8 一律读坏 | 脚本补 UTF-8 BOM；读文件用 `[System.IO.File]::ReadAllText` 而不是 `Get-Content` |
| `git status` 里中文文件名显示成 `\346\226\260...` | `core.quotePath=true` 把非 ASCII 路径转义 | `git config core.quotePath false` |
| 把"看起来乱码"当成文件损坏 | 就是上一条的显示问题，文件本身合法 | 判定编码要用严格 UTF-8 解码器逐文件验，不要看终端输出 |

### 4.8 协作与流程（用 AI 并行开发时的坑）

| 现象 | 根因 | 做法 |
|---|---|---|
| 一个文件被覆盖，上一轮的改动消失 | `write` 全量覆盖前**没有先 `read`**（当时仓库还没有 git，无法回滚） | **写之前必须先读**；仓库有 git 后可以兜底，但不能依赖它 |
| 三语文档互相覆盖、出现编码损坏 | 同一批文件被**多个写入方并行改写** | 同一批文件只允许一个写入方；三语必须由同一次改动一起落 |
| 编码/内容错了但检查脚本报 OK | `docs-check` 只验 frontmatter、三语齐全、链接可达，**不验编码、不验语义** | 编码另用严格解码器验；内容错误靠人读 |
| `.git` 占 109 MB 但最大文件才 1.9 MB | 曾经 `git add` 过 `tests/artifacts` / `node_modules` 又没提交，留下 894 个 dangling blob | `git fsck` 查悬空对象，`git gc --prune=now` 清理；忽略规则要精确 |

## 五、如果重做一次

按优先级排，这几件事应该更早做：

1. **先建 git 仓库**。M3 那次事故（覆盖掉 `config.ts` 里的配置读取函数）在有 git 的情况下 30 秒就能恢复。
2. **先把探针脚手架搭好**。本扩展大半的"真 bug"（图片被拒载、行高重叠、lightbox 变黑、`command:` 链接失效）都是探针读数值发现的，不是人眼看出来的。
3. **XAML 方向先冒烟**。0/17 的结论是在写了完整实现之后才得到的；如果先跑那个探针，能省掉一整轮实现。
4. **忽略规则先写**。`tests/artifacts`（425 MB）和 `node_modules` 曾经差点进仓库，`git gc` 才把 dangling blob 清掉。

## 六、未验证

以下事项本文没有当作保证：

- 像素级的"好看程度"、不同主题/字号下的观感 —— 只有探针数值，没有多人目视评审
- 真实引擎上的段落边界（嵌套列表、引用、代码块混排）
- `workspace.fs` 写操作的全链（重命名冲突文案、`useTrash` 回落、递归复制）
- 扩展贡献命令的实际执行（只验证了"能被发现"）
- 超大目录的懒加载表现
- 图标主题语言桥的实际覆盖率

## 七、架构重构收尾（2026-12-26 追加）

这一轮把绞杀者式迁移收了尾，并把文档对齐到真实工作区。留作后来人的几条经验：

| 项 | 结果 | 证据 / 边界 |
|---|---|---|
| 目录收口 | `src/` 顶层只剩 `application/ adapters/ composition/ ui/ main.ts`；旧根 `*Provider.ts`、旧域目录、shim、`src/test` 全部删除 | `npm run check:arch`：0 违规，当时 227 模块 / 686 依赖（2026-12-28 对等轮后为 231 模块 / 705 依赖） |
| 源码 ESM + 双 CJS 产物 | 源码 `"type": "module"`、NodeNext、`verbatimModuleSyntax`、`noUncheckedIndexedAccess`；`out/extension.cjs`（物理 14 行 entry：4 行注释 + 8 行代码，仍 ≤30；external 仅 `vscode`）给 VS Code，`out/wispkit.cjs`（自包含，bin `wispkit`）给独立 CLI；`out/` 每次 `compile` 先清理 | `npm run compile` 退出 0；`node out/wispkit.cjs --help` / `--version` 退出 0；`require('./out/extension.cjs')` 只在 Node + `vscode` 桩下验证 |
| 统一测试 runner | mocha 全量迁到 vitest：旧 75 文件 / 1,225 条中 72 个文件迁入 `tests/unit/regression/**`，3 个重复文件由新树测试等价覆盖而退役，另去掉 1 条已删 shim 的 Buffer 契约；之后新增 `binary-save.test.ts` 5 条、`tests/contract/http/security.test.ts` 21 条，对等轮再增 `tests/contract/http/dsh-host.test.ts` 17 条、`tests/unit/adapters/inbound/http/message-extras.test.ts` 9 条，并扩展 router 到 17、markdown-render 到 9 | `npx vitest run --reporter=json`：对等轮后 **146 文件 / 1,680 条全部通过**（unit 140 文件 / 1,615 条 + contract 6 文件 / 63 条） |
| 独立宿主 | `wispkit open/web/serve`，回环 + token + realpath 白名单；共享前端经 `acquireVsCodeApi` 桩走 `/api/message`；安全加固见下行 | `npm run test:e2e`：退出 0，11 阶段，6 截图已刷新；`/favicon.ico` 回 204，打印 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`。仅覆盖列出的阶段，见限制页 |
| 独立端安全加固 | 所有 `subtree.fileAction` 源/目标、`saveText`/`newFile`/`newFolder` 父目录、`/view`、`graph3d.refresh` 的 `filePath`、`systemTerminal` folder、本地 `openExternal`/`copyPathToClipboard` 统一 `realpath` + 根校验；rename/new 名称拒绝分隔符/`..`/绝对路径/NUL；写入拒绝符号链接目标；`newFile`/`newFolder` 拒绝已存在目标；服务保留目录 `.wispkit` 拒绝用户文件写入（`不能写入 .wispkit 保留目录`）；JSON 请求体上限 2 MiB → 413；Mermaid 标题/源码用 `escapeHtml`/`jsonForScript` 转义防 `</script>`；每次 `compile` 先清理 `out/`；`.vscodeignore` 排除 `tsconfig.tests.json`；`.gitignore` 加 `/.wispkit/` 与 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | `tests/contract/http/security.test.ts` 21 条全过（含 `.WispkitView` / `.wispkit` junction 逃逸拒绝）；`npm run compile` 后 `out/` 无旧分片；E2E 打印 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`。不是独立渗透测试；HTML 仍同源宽松 CSP，只打开可信 HTML 且不暴露 token |
| 独立端自定义工具已禁用 | `wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`；不读取 tools 配置、不展开 `${path}`/`${folder}`、不启动任何进程；自定义工具仍是 VS Code 专属能力 | 20 条安全契约包含「根内写入 `tools.json` 并发起 `label`/`command` 请求仍被拒绝且不执行」；无浏览器端工具配置 UI；不要把它写成白名单执行 |
| E2E 强化 | 仍是 11 阶段 / 6 截图：阶段 9 子树断言真实行数据 `rows > 0`；阶段 10 资源树完整 `addGroup → rename → export → import（replace）→ remove`，且移除后导出不再含导入节点；阶段 11 用 `page.emulateMedia({ colorScheme: 'dark' })` 断言真实主题响应；`/favicon.ico` 由路由回 204；脚本把任何 404 响应 URL 收进 `notFoundUrls` 并打印（本次为空），`consoleErrors` 过滤含 `favicon` 的消息后断言其余为 0 | `npm run test:e2e` 退出 0，`E2E 全部通过 ✓`，`404 URL 列表: (无)`、`控制台非 favicon 错误数: 0`；视频/HTML 正常路径/XAML 降级/`.lnk` 表单/系统终端/对比/鉴权拒绝仍未覆盖 |
| 独立端 `.lnk` 保存 | Windows 可保存 `.lnk`：`wispkit.binary.save` → `saveShortcut`，复用 `PowerShellShortcutWriter` / `diffShortcutEdits`，只写回改动字段，路径经 `realpath` 根白名单；非 Windows 明确返回 `只有 Windows 能改写快捷方式。` | 5 条单测（`tests/unit/adapters/inbound/http/binary-save.test.ts`：非 Windows 报错、越界、坏字节、Windows 成功、无改动 info）+ Windows 真机 smoke（临时 `.lnk` 目标 `notepad` → `calc` 并读回成功）；浏览器 E2E 未点击该表单 |
| DSH 插件 | `packages/wispkit-dsh/` 发布壳 + `src/adapters/inbound/dsh/` 源码，独立包 `wispkit-dsh`。2026-12-26 时只注册 3D 工具 / 命令 / 侧栏面板 / 菜单；2026-12-28 对等轮后 Host（`host/main.ts` → `host/core.js`，`host/pure.js` 供自检，旧 `host/graph3d.js` 已移除）挂载共享独立端路由 `/wispkit`，Client 注册 10 个可编辑文档 provider（8 个格式自动 + `wispkit.readonlyAuto` 全局只读兜底 + 仅显式 `wispkit.text`）、3 个工具（3D / 子树 / 对比）、`Wispkit 资源管理` 面板（自定义资源管理 / 存储器）、对齐的 `explorerEntry`/`explorerBlank`/`tab` 菜单与命令；依赖 `dsh-ide-code` fork（`feat/extension-api`）的 `auto` / `openDocument` / `openTextDocument`；原版缺少这些 API 时能力探测只跳过可编辑 provider / 命令 / 菜单，3 个工具、面板与 3D/`.lnk`/`.exe` 菜单仍可用；资源树共享 `.WispkitView/resource-tree.json` | 自检 **24/24**；隔离可见 DSH + Edge + UIA 验收 **56/56**（`tests/artifacts/acceptance/real-host/dsh-visible/`；运行日志仅记录到已知上游 `open.ensure` 500；浏览器控制台错误为 0，所有步骤通过）；`tests/contract/http/dsh-host.test.ts` 17 条；旧隔离真机 DSH + Edge v2 汇总 16/16、可编辑文档 16/16 作为历史（后者属上游 `dsh-ide-code` 探针，不是 Wispkit 功能） |
| 测试类型历史债 | 已修复：测试夹具的严格类型错误（Phase B 快照 363 个）修到 0；`npm run typecheck` 改为 `tsc --noEmit && tsc -p tsconfig.tests.json`，两段与独立 `typecheck:tests` 均退出 0 | 363 只作 Phase B 历史快照；当前两段都 0 错，测试类型不再是非门禁旁路 |
| EX-07 受控残余风险 | `resource-tree` 应用核心保留模块级注入点 `setPathOps` / `setIdGenerator` / `setTempNameFactory`，由 `configureNodeResourceTreeRuntime(platform)` 在组合根启动时绑定 | 单宿主、单进程、单平台下安全；同一 Node 进程多平台/多实例会互相覆盖绑定。**未消除**，登记在本文与本仓 `nodejs-spec-refactor.zh-CN.md` EX-07，不写成已修复 |

三条踩过的坑：

1. **构建产物不等于已验证运行时**。`compile` 成功、`require` 能导出 `activate`，都证明不了 VS Code 的扩展宿主能激活新 CJS bundle——第四轮在 1.151.1 / 1.137.0 / 1.71.2 真实 GUI 中逐版打开 9 个编辑器与 2 个视图后才算有证据；同理 `out/wispkit.cjs` 在仓库里能跑，不等于在没有 `node_modules` 的干净机器上可分发，这类边界仍须写成未验证。
2. **「界面显示了表单」不等于「保存已实现」；「补上了消息分支」也要有证据才算完成**。独立端 `.lnk` 页面在 Windows 先是有编辑表单、`/api/message` 却没有 `wispkit.binary.save` 分支——当时能力矩阵按源码实际处理的消息如实登记为「独立端未实现快捷方式改写」，没有照抄 VS Code 的能力。后来 webcli 补上 `saveShortcut`（复用 `PowerShellShortcutWriter` / `diffShortcutEdits`，只写改动字段，路径经 `realpath` 根白名单，非 Windows 明确报错），并用 5 条单测与 Windows 真机 smoke（临时 `.lnk` 目标 `notepad` → `calc` 并读回）证明，文档才改写成「Windows 可保存、非 Windows 明确错误」。浏览器 E2E 至今没有点这个表单，所以仍不写成 E2E 已验证。
3. **安全边界要覆盖服务端触及的每条路径与每个可执行入口，不能只守住「页面入口」**。独立端早期只给读取路径做了根校验，写动作、源/目标与工具通道留下了缺口；第三轮把 `subtree.fileAction` 所有源/目标、保存/新建父目录、`/view`、`graph3d.refresh`、`systemTerminal` folder、本地打开/复制统一到 `realpath` + 根校验，给条目名加上分隔符/`..`/绝对路径/NUL 拒绝，写入拒绝符号链接目标，新建拒绝覆盖已存在目标，并保护服务保留目录 `.wispkit` 不被用户文件动作写入；JSON 请求体封顶 2 MiB → 413，并转义 Mermaid 标题/源码。更重要的是看过工具通道后，最终把独立端的 `wispkit.subtree.tool` **彻底禁用**：一律返回「独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。」，不读取任何 tools 配置、不展开模板、不启动进程——即使攻击者在根内写入 `tools.json` 并发起带 `label`/`command` 的请求也不执行任何东西。修复后用 21 条安全契约锁定（包含 `.wispkit` / `.WispkitView` 保留目录写入、符号链接写入、服务保留目录 junction 逃逸拒绝、根内新建与根外图片拒绝），而不是只改代码不留回归。HTML 同源宽松 CSP 的信任前提仍在，所以文档继续提示只打开可信 HTML、不要把 token 给不可信内容；单测/契约也不等于独立渗透测试。
