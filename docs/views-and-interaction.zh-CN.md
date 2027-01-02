---
type: Guide
title: 视图与交互
description: 十二个自定义编辑器、自定义资源管理、子树面板与 3D 可视化面板的界面组成、手势、快捷键与消息契约
tags: [views, interaction, webview, gestures]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-06T15:50:00+08:00 }
---

# 视图与交互

[English](views-and-interaction.md) | **中文** | [Español](views-and-interaction.es.md)

## 总表

| 视图 | viewType | 打开方式 | 优先级 |
|---|---|---|---|
| TreeMD | `wispkit.treemd` | `.tree.md` | `option` + `workbench.editorAssociations` |
| Drawcode | `wispkit.drawcode` | `.dll` `.so` `.out` `.a` `.o` | `default` |
| FlowScope | `wispkit.flowscope` | `.csv` `.tsv` `.parquet` `.mat` `.mf4` | `default` |
| 文档转换或生成图表… | `wispkit.convert` | 右键单个文件或目录。转换读取磁盘版本，请先保存编辑；相对输出路径从工作区根目录解析。 | 命令 |
| Markdown 浏览 | `wispkit.markdown` | 双击 `.md` / `.markdown` | `default`（接管） |
| 图片浏览 | `wispkit.image` | 双击 `.png` `.jpg` `.jpe` `.jpeg` `.jfif` `.bmp` `.gif` `.ico` `.webp` `.avif` `.apng` `.svg` `.heic` `.heif` `.tif` `.tiff` `.jxl` | `default`（接管） |
| 视频浏览 | `wispkit.video` | 双击 `.mp4` `.m4v` `.mov` `.webm` `.ogv` `.mkv` `.avi` `.wmv` `.flv` `.mpg` `.mpeg` `.m2ts` `.3gp` `.3g2` `.rm` `.rmvb` | `default`（接管） |
| HTML 浏览 | `wispkit.html` | 双击 `.html` / `.htm`；*Reopen Editor With…* / `wispkit.openWith` | `default`（接管） |
| XAML 浏览 | `wispkit.xaml` | 双击 `.xaml` | `default`（接管） |
| 只读文本 | `wispkit.text` | 全局只读模式开启后自动 | `option`（由 associations 驱动） |
| Windows 快捷方式 | `wispkit.shellLink` | *Reopen Editor With…* / `wispkit.openWith`；也由 `wispkit.shellLink.openBehavior` 决定是否进入 | `option`（显式切换） |
| 可执行文件 | `wispkit.executable` | *Reopen Editor With…* / `wispkit.openWith`；也由 `wispkit.executable.openBehavior` 决定是否进入 | `option`（显式切换） |
| 自定义资源管理 | `wispkit.resourceTree`（TreeView） | 活动栏 Wispkit 图标 → 「自定义资源管理」 | 非编辑器 |
| 子树面板 | `wispkit.subtree`（webviewPanel） | 资源管理器文件夹行右侧图标 / 命令 | 非编辑器 |
| Mermaid 浏览 | `wispkit.mermaid` | 双击 `.mmd` / `.mermaid` | `default`（接管） |
| 3D 可视化浏览 | `wispkit.graph3d`（webviewPanel） | 资源管理器里右键 `.md` / `.markdown` / `.mmd` / `.mermaid` → 「3D 可视化浏览」；或命令面板 | 非编辑器 |

`wispkit.openWith` 命令按扩展名选视图（`src/adapters/inbound/vscode/commands/open-with.ts` 的 `viewTypeFor`）；不匹配时弹出「Wispkit 没有适用于该文件类型的视图」。

## Markdown 视图（`wispkit.markdown`）

### 界面组成

```text
┌──────────┬──────────────────────────────────────────────┐
│  目录树   │  正文（内置 Markdown 预览同款排版）              │
│  h1..h6  │                                              │
│  （可拖宽/ │  代码块 / 表格 / mermaid / drawio / 图片       │
│   可收纳） │                                              │
└──────────┴──────────────────────────────────────────────┘
```

工具栏图标是内联 SVG sprite：标记里带 `width` / `height` 兜底，并在外部样式表之前内联一组最小关键样式。因此打开 Markdown 的瞬间不会出现「图标突然变得很大、加载完再跳回正常」的闪烁。

### 目录导航

- webview 内按 `h1..h6` 建树，**不依赖 `data-line` 源映射** —— 因此不需要编辑器↔预览的滚动同步协议。
- 滚动时跟随高亮当前章节；点击条目跳转并聚焦。
- 目录栏可拖拽调宽，**双击分隔条复位**；可一键收纳（收纳后正文占满）。
- 默认收录 Markdown 规范支持的全部六级标题（`h1..h6`）；`wispkit.toc.depth` 可收窄（默认 6），`wispkit.toc.enabled` 可整体关闭。

### 正文缩放与查找

- 工具栏提供 `− / 百分比 / +` 三级控件，共 13 个固定档位（50%–300%，含 100%）；点百分比回到 100%。`Ctrl+-` / `Ctrl+=` / `Ctrl+0` 与 `Ctrl+滚轮` 等价。缩放只作用于正文层，目录与工具栏不跟着放大；档位按文档记住，下次打开沿用。缩放会同时补偿 mermaid / drawio 的尺寸测量（它们会把 `getBoundingClientRect()` 的结果写回 CSS 像素，祖先 `zoom` 不补偿就会被放大两次）。
- `Ctrl+F` 呼出右上角查找栏：输入即高亮全部命中并显示 `当前/总数`；`Enter` / `Shift+Enter`、`F3` / `Shift+F3` 跳转，`Aa` 切换区分大小写，`Esc` 关闭并清除高亮。`Ctrl+F` 前若在正文里选中了文字，会直接用它预填查询。
- 现代引擎用 CSS Custom Highlight API 登记 `Range`，**不改 DOM**；旧引擎（没有该 API）退回 `<mark>` 包裹可单节点高亮的命中。搜索不进入 mermaid / drawio 图块与 SVG，避免第三方脚本异步替换后 Range 失效。

### 大文档性能

正文元素约 4000 个、或表格 / 代码块 / 图块约 40 个、或纯文字超过 18 万字时，正文层自动进入虚拟化：视口外的顶层块用 `content-visibility: auto` 跳过排版与绘制。**图块例外**——mermaid 扩展要在渲染后测量 SVG 才能定容器高度，跳过其布局会量到 0×0，因此含 svg / mermaid / drawio 的顶层块始终保持真实布局（CSS 类 `wispkit-virtualize-keep`），其余表格、代码块与段落照常跳过。目录的滚动高亮改为「缓存标题位置 + 二分查找」，只在宽度变化、正文重建或 `scrollHeight` 变化时重新测量；点目录跳到远处时对虚拟化块逐帧补正位置，直到连续 3 帧误差小于 1px（最长 1.2 秒；用户自己滚动或点击正文会立即取消补正）。查找期间临时关闭虚拟化，保证 `Range` 有布局、能准确高亮与跳转；关闭查找后自动恢复。

### 媒体右键菜单

| 右键对象 | 菜单项 | 点击后发生什么 |
|---|---|---|
| 普通图片 | 放大查看 / 另存为… / 复制路径 / 复制 Markdown 文本 | 另存为走系统保存对话框；复制路径取绝对路径；复制 Markdown 文本取原文里的 `![alt](src)` |
| mermaid 图 | 放大查看 / 另存为 SVG… / 复制源码 | 复制源码取 ` ```mermaid ` 围栏内的原文 |
| drawio 图 | 放大查看 / **用 Draw.io 编辑器打开** / 另存为 SVG… / 复制源码 | 见下节 |

「放大查看」是**占满主窗口的模态框**，支持滚轮缩放与按住右键拖动平移（与图片视图同一套 panzoom 实现），`Esc` 或点击遮罩关闭。

前端只上报 `{ action, kind, index, alt?, src? }`；**真实路径与源码由宿主回 Markdown 原文取**（`src/application/shared/media/parse.ts`，纯函数，20 条单测）。图片额外用 `alt` 交叉校验，索引错位也能救回。

### drawio 就地编辑

drawio 扩展 1.17.0 已把编辑交给新版 Markdown 编辑器（`markdown.codeBlockEditorProviders`），自定义编辑器里没有那套宿主，所以 Wispkit 自己接：

1. 从前端上报的 index 定位代码块，抽出 XML 内容；
2. 写成临时 `.drawio` 文件；
3. `vscode.openWith(..., 'hediet.vscode-drawio-text')` 打开；
4. 保存时**按内容重新定位**回写原文 —— 即使文档在别处被编辑过，也不会错位替换。

### 主题三态（浅色 / 跟随主题 / 深色）

工具栏右侧是一组三段式图标按钮：左「浅色」、中「跟随主题」、右「深色」，默认选中间。

- **跟随主题**：不强制任何颜色，继续读 VS Code 当前颜色主题的变量；VS Code 切换明暗时正文与图表一起变。
- **浅色 / 深色**：只强制 **Markdown 浏览器** 的明暗（`<html>` 上的 `wispkit-theme-*` 类 + 带 `!important` 的 `--vscode-*` 覆盖），不改 VS Code 自身主题，也不影响图片 / HTML / XAML 视图。调色板取 VS Code 默认 Light+ / Dark+；「强制」的含义就是不跟随，因此用户自定义颜色主题的配色不会带过来。
- 状态是**全局**的：在一个 Markdown 标签页里切换，所有已打开的 Markdown 视图立即同步；新视图从 `globalState`（`wispkit.markdown.themeMode`）继承，重启 VS Code 后仍保留。它**不是当前 md 文档**的属性。
- 强制模式会同时改写 `body` 的 `vscode-light` / `vscode-dark` 类，让内置 `markdown.css` 的边线规则与 mermaid 预览扩展的图表配色保持同一明暗；切回「跟随主题」时还原宿主真实类别。

### 编辑模式（光标段落就地编辑）

工具栏「编辑」是个滑动开关（`role="switch"`，开关态只看 `aria-checked`）。打开后**点正文任意一段**，那一段原地变成 `<textarea>`，其余段落保持渲染后的样子 —— 不分栏、不新开编辑器。

| 操作 | 行为 |
|---|---|
| 单击某一段 | 该段原地变成编辑框，内容是这一段对应的 Markdown 原文（verbatim，不补分隔空行） |
| `Enter` | 插入空行（`\n\n`）—— 单个回车在 CommonMark 里只是软换行，补成空行才真的分出新段落 |
| `Shift+Enter` | 段内软换行，留在同一段 |
| `Ctrl+Enter`（macOS `Cmd+Enter`） | 提交当前段：写回整篇源码并立即保存 |
| `Esc` | 放弃当前段的修改 |
| `Ctrl+S`（macOS `Cmd+S`） | 保存整篇；编辑框未提交时先提交 |

映射依据：内置引擎给每个块级 token 打 `data-line`（起始行），段落结束行按**下一个块的起始行减一**推断，末段以源码总行数兜底；区间左闭右开 `[start, end)`。这一层是纯函数（`media/shared/paragraph.js`），有单测覆盖 —— 嵌套结构（列表项、引用块、代码块内部）的边界是本方案最不精确的地方。

保存经 `WorkspaceEdit` 整篇替换，进正常撤销栈。整篇源码只在**进入编辑模式时**向宿主索取一次（`wispkit.requestSource`），纯预览不背这份开销。

### 消息契约

| 前端 → 宿主 | 载荷 | 宿主返回 |
|---|---|---|
| `wispkit.requestSource` | 无 | 源码文本 |
| `wispkit.render` | `requestId`、`text` | `{ requestId, html }`（宿主保留分支；段落编辑提交后由 `onDidChangeTextDocument` 自动重渲染，前端已不再主动发） |
| `wispkit.save` | `requestId`、`text` | `wispkit.saveResult { requestId, ok }` |
| `wispkit.media` | `action`、`kind`（`image`/`mermaid`/`drawio`）、`index`、`alt?`、`src?`、`data?` | 无（宿主自行执行） |
| `wispkit.openLink` | `href`（`<a>` 的**原始属性值**，不是浏览器解析后的绝对 URL） | 无（宿主相对文档目录解析后打开） |
| `wispkit.setTheme` | `mode`（`light` / `auto` / `dark`） | 宿主写入 `globalState` 后向**所有** Markdown 视图广播 `wispkit.theme { mode }` |

### 正文排版

内置 `markdown.css` 的字体/字号/行高读的是 `--markdown-font-family` / `--markdown-font-size` / `--markdown-line-height` 三个变量。Wispkit 把 `markdown.preview.*` 的设置喂给它们，所以正文与内置预览逐字一致。

换算照抄内置（`documentRenderer.ts:211-213`）：`fontSize` 拼 `px`，`lineHeight` **原样输出**（数字表示字号倍数，内置默认 1.6）。给 `lineHeight` 拼 `px` 会让行高变成 `1.6px`，正文、代码块、目录一起重叠 —— 这是实际踩过的坑，`tests/unit/regression/markdown/markdownPage.test.ts` 有防回归断言。**不要**给 `body` 写 `font` 简写，那会覆盖这三个变量。

## 图片视图（`wispkit.image`）

| 手势 | 行为 |
|---|---|
| 滚轮 | 直接缩放（不用按 Ctrl），以**光标位置为锚点**，视图中心不跳；`wispkit.image.wheelZoom=false` 时退回"需按 Ctrl" |
| 按住 `wispkit.image.dragButton`（默认右键）拖动 | 平移 |
| 双击 | 在「适应窗口」与「100%」之间切换 |
| 放大 ≥ 3× | 渲染切换为 `pixelated`，避免糊成一团 |

缩放步长由 `wispkit.zoom.wheelStep` 决定（默认 1.1），同一套 panzoom 也用于 Markdown 模态框与 XAML 渲染。

### 格式覆盖

- **内核直接解码**：PNG / JPG / JPEG / JFIF / BMP / GIF / ICO / WebP / AVIF / APNG / **SVG**。
- **SVG 走矢量缩放**：不写 `transform: scale()`，而是改 `<img>` 的布局宽高（panzoom 的 `scaleMode: 'box'`），放大时浏览器按矢量重画，不会变糊；右下角提示会标注「矢量图」。
- **没有内核解码器的格式**：HEIF / HEIC / TIFF / JXL。Chromium 不带这些解码器，引入 libheif 等 WASM 解码器要约数 MB，本扩展按「不加大依赖」的约定不打包。这几种文件仍由图片视图接管，但页面显示**解码失败原因**，并提供两个按钮：
  - 「用系统默认应用打开」—— 交给操作系统（Windows 装了 HEIF 扩展即可用照片应用看）；
  - 「复制路径」—— 复制绝对路径，便于自行转码或另开工具。
- 文件损坏或扩展名与实际内容不符时，同样落到这个兜底面板，不会只显示一片空白。

## 视频视图（`wispkit.video`）

| 操作 | 行为 |
|---|---|
| 双击常见视频 | 进入视频视图，使用 Chromium 原生 `<video controls>` 播放，不自带播放器、不引第三方库 |
| 播放 / 暂停 / 进度 / 音量 / 全屏 | 全部交给原生控件；双击画面切换全屏 |
| 右上角「系统播放器打开」 | 把文件交给操作系统默认播放器（`vscode.env.openExternal`） |
| 右上角「复制路径」 | 复制绝对路径到剪贴板 |
| 切换到其它标签页 | 自动暂停，避免后台继续出声 |

- **能否播放取决于运行时的编解码器**：H.264 / AAC 的 MP4、VP8 / VP9 的 WebM 通常可直接播放；MKV / AVI / WMV / FLV / RMVB 等容器多数只有兜底。页面在 `<video>` 报 `MEDIA_ERR_SRC_NOT_SUPPORTED` 时显示原因与「系统播放器打开」提示，不会静默黑屏。
- 状态栏显示「格式 · 分辨率 · 时长」，时长未知（流式文件）时显示「未知时长」。
- **没有注册 `.ts` / `.mts`**：它们是 TypeScript 源码的扩展名，注册成视频会把所有 TS 文件抢走；MPEG-TS 只覆盖 `.m2ts`。
- CSP 用 `media-src ${cspSource}` 放行 webview 资源源，脚本仍然只认 nonce；视频文件通过 `asWebviewUri` 直接加载，不复制、不转码。

## HTML 视图（`wispkit.html`）

- 采用**宽松 CSP**：放行内联脚本与 http(s) 资源 —— 浏览 HTML 本身就需要页面自带脚本能跑。
- 把 `href="vscode://file/<路径>[:<行号>]"` 改写成 `command:vscode.open?<args>`，并开启 webview 的 `enableCommandUris`；未改写的 `vscode://` 也在宿主白名单内。这是**无脚本兜底**：页面自己的 CSP 拦掉注入脚本时，这两类链接仍然可用。
- 注入 `out/web/html.js`（`<script defer>`）做**链接路由**：在 `document` 冒泡阶段截住 `<a>` 点击，把原始 `href` 经 `wispkit.openLink` 送回扩展。相对链接不会因为 `<base>` 被解析成 webview 资源 URL 而跳系统浏览器；`#锚点`、`command:` 以及外壳本就支持的 scheme（`http(s)` / `mailto` / 非 file 的 `vscode:`）不拦。
- 页面自己的 click 处理先执行；它调过 `preventDefault()` 的链接不会被抢（SPA 常用）。

## XAML 视图（`wispkit.xaml`）

### 界面

左侧源码栏（可编辑）+ 右侧渲染图，中间分隔条可拖动。源码栏可隐藏（`wispkit.xaml.codeVisible`），宽度受 `wispkit.xaml.codeWidth` 控制（默认 460px）。

- 源码区有**自研轻量高亮**：高亮层与 `<textarea>` 叠放，textarea 文字透明只留光标，因此输出必须与输入**逐字相同**（多一个少一个字符光标就会偏）。
- 渲染图支持滚轮缩放与拖动平移；点图可进全屏模态框。
- 改动后保存，写回原 `.xaml` 文件。

### 渲染调用链

1. 从 `.xaml` 所在目录**逐级向上**找 `bin/(Release|Debug)/<tfm>/*.dll`；
2. 调外部 .NET 进程，契约冻结为 `<renderer> render <in.xaml> <out.png> [--assembly <dll>]... [--width N] [--height N] [--class <T>] [--json]`；扩展侧只用到 `--assembly` 与 `--json`，stdout **最后一行**的单行 JSON 是唯一结果通道；
3. 根类型按 `--class`（扩展未传）→ XAML 的 `x:Class` → **根元素对应的 WPF 基类**（`<Window>` → `System.Windows.Window`、`<UserControl>` → …）依次尝试，每个候选都配「原样」与「去掉 `x:Class` + 事件处理器」两种文本变体，再用 `XamlObjectWriterSettings.RootObjectInstance` 让 XAML 往该实例上填内容（`mode=rootObjectInstance`）。真实窗口的构造函数普遍依赖 DI/App 单例、`new` 不出来，所以基类承载是主力路径；全都走不通才回退 `XamlReader.Parse`（`mode=parse`）；
4. 结果 PNG 回传到页面。

渲染失败时页面显示错误面板与常见原因提示，不会白屏。

## Mermaid 文件视图（`wispkit.mermaid`）

双击 `.mmd` / `.mermaid` 进入。宿主把整份源码交给 VS Code 内置的 Mermaid 预览脚本渲染，页面只有一条工具栏：

- 顶部徽标显示图种与节点 / 边数量（与 3D 面板共用 `src/application/graph3d/model/mermaid.ts` 的解析结果）；
- **3D 可视化浏览**：把这张图交给 `wispkit.graph3d`，下拉里只有 `1. 标题 · 图种 · N 节点 / M 边`；
- **源码**：在侧边用普通文本编辑器打开同一文件；
- **刷新**：重新读取文件并重渲染；编辑器里的文本变化会在 300 ms 防抖后原地更新。

图表由内置脚本在可用宽度内**水平居中**（与 Markdown 预览里的 Mermaid 图同一条渲染管线）：页面只保证 `.mermaid-wrapper` 占满整行，不再额外做 flex 居中 —— 否则内置脚本按 `(容器宽 − SVG 宽) / 2` 设的 `transform` 会被叠加两次，图会整体靠右。

没有可用的 Mermaid 预览脚本（例如 VS Code 版本过旧）时退化为源码模式：工具栏、3D 入口与状态徽标不变，正文改为 `<pre>`，顶部提示条说明原因。

消息契约：前端 → 宿主为 `wispkit.mmd.refresh` / `wispkit.mmd.openSource` / `wispkit.mmd.open3d`；宿主 → 前端只有 `wispkit.mmd.update { source, status, hint? }`。前端收到更新后改写 `.mermaid` 容器的 textContent，并派发内置脚本监听的 `vscode.markdown.updateContent`。

## 只读文本视图（`wispkit.text`）

- 全局只读模式开启后，`.ts` / `.json` / `.txt` / `.log` 等（由 `wispkit.readonly.extensions` 决定）打开时换成只读预览。
- 只读**文件头若干字节**（`wispkit.readonly.previewBytes`，默认 64 KB），再按 `wispkit.readonly.previewLines`（默认 800 行）截断。
- 页面含行号与**自研通用语法高亮**（注释/字符串/数字/关键字级别，非 TextMate 精确着色）。
- 右下角悬浮「解锁编辑」：点了改用原生编辑器打开（可编辑），并在本次会话内放行该文件。
- 已被 Wispkit 接管的浏览视图（Markdown / HTML / XAML / 图片）**不受只读模式影响** —— 它们本来就是浏览视图，而截断 Markdown 会渲染出残缺结果。

## 快捷方式属性页（`wispkit.shellLink`）

Windows 的 `.lnk` 是一个记录「指向什么」的小二进制文件。这个视图把它解析出来，报告目标路径、工作目录、启动参数、图标位置、卷标、创建机器与标志位，全程不启动任何程序。它注册为 **`default` 编辑器**，所以双击 `.lnk` 直接进这个属性页；仍可通过 *Reopen Editor With…* 切回文本编辑器。

**目标路径的编码。** `.lnk` 里的字符串分两种：Unicode 时按 UTF-16LE 读，非 Unicode 时用的是**系统 ANSI 代码页**（简体中文 Windows 是 GBK/cp936），不是 latin1。解码顺序是「先试 UTF-8 → 再试 GBK → 最后才降级 latin1」，任何一步失败都不会抛异常。被替换掉的失效形态是：路径里中文显示成 `03-Èí¼þÉè¼ÆËµÃ÷£¨SDD£©.pdf` 这样的乱码。

**打开一个 `.lnk` 会发生什么**由 `wispkit.shellLink.openBehavior` 决定：

| 取值 | 行为 |
|---|---|
| `system`（默认） | 交给 Windows —— 与资源管理器里双击完全一致 |
| `internal` | 在 Wispkit 里打开目标：文件夹进子树面板，文件用对应视图打开 |
| `ask` | 每次询问走哪一种 |

当行为是 `internal` 且目标看起来是文件夹时，`wispkit.shellLink.folderTarget` 决定落点：`subtree`（默认）为该文件夹打开子树面板，`system` 交给系统文件管理器。

**编辑**（仅 Windows）会改写目标路径、工作目录、启动参数与备注，走的是 Windows 脚本宿主的快捷方式对象：先打开已有快捷方式，只保存用户真正改过的字段，因此图标、热键以及文件里的其它内容都原样保留。把 `wispkit.shellLink.allowEdit` 设为 `false` 会隐藏表单，页面变回只读。

**工作目录。** 启动快捷方式**不会**覆盖它自己记录的起始目录。双击就是这个行为，外面再套一层目录会悄悄改变快捷方式的含义。

## 可执行文件属性页（`wispkit.executable`）

在这里打开一个 `.exe` 会显示它的 PE 结构：格式（`PE32` 或 `PE32+`）、架构、子系统、是否为 DLL、是否带 .NET 程序集、入口点 RVA、映像基址、节表与版本资源。它同样是 **`default` 编辑器**，所以双击 `.exe` 进这个属性页而不是交给文本编辑器（VS Code 本来也无法以文本形式打开 `.exe`）；「运行它」由下面 `openBehavior` 的 `system` 分支或页面上的按钮负责。

`wispkit.executable.openBehavior` 决定「打开」是什么意思：

| 取值 | 行为 |
|---|---|
| `system`（默认） | 启动该可执行文件 |
| `viewer` | 打开这个属性页 |
| `ask` | 先询问 |

**工作目录。** 从 Wispkit 启动的可执行文件以**它自己所在目录**作为工作目录（宿主侧用 `Start-Process -WorkingDirectory`），因此那些在自己旁边找文件的程序能找到。快捷方式是相反的一侧——见上一节。

**命令。** 这两类文件的资源管理器行上贡献了六个右键命令，各自出现在适用的类型上：`wispkit.openDefault`（按配置的方式打开）、`wispkit.shellLink.openSystem`、`wispkit.shellLink.openTarget`、`wispkit.shellLink.openViewer`、`wispkit.executable.openSystem` 与 `wispkit.executable.openViewer`。

## 自定义资源管理（`wispkit.resourceTree`）

### 入口与界面

活动栏左侧的 **Wispkit** 图标（`media/wispkit-activity.svg`）打开「自定义资源管理」视图。它是原生 `TreeView`（不是 webview），所以外观、展开 / 折叠、拖拽与右键菜单都跟随 VS Code 当前主题。

- **没有工作区**：视图正文提示「请先打开一个工作区文件夹；资源树会保存在第一个工作区的 `.WispkitView/resource-tree.json`。」
- **空树**：欢迎页给出「新建虚拟组」「添加文件夹」两个入口，并说明不会移动或删除磁盘文件。
- **视图描述**：标题右侧显示当前存储文件的工作区相对路径；工作区外或非 `file` 工作区显示绝对路径 / URI。
- **配置错误 / 读取失败**：视图正文常驻诊断信息（占位符无法解析、JSON 非法、路径是目录…），当前树保持不变。

### 两种节点：虚拟组 vs 文件夹

| 节点 | 图标 | 对应磁盘 | 说明 |
|---|---|---|---|
| 虚拟组（`group`） | `folder-library` | **不对应任何磁盘文件夹** | 只用于命名与归类；可包含虚拟组或文件夹；单击明确提示不能浏览 |
| 文件夹（`folder`） | `folder`；异常时 `warning` | 真实目录，`path` 保存绝对路径或工作区占位符 | 单击在子树面板打开；可包含子节点 |

- 两种节点**都可以有子节点**，因此「任意层级」由同一套规则表达。默认上限：总节点 2000、单层子项 200、深度 12。
- 文件夹的 `description` 显示工作区相对路径（工作区外的文件夹显示绝对路径）；路径不存在 / 指向文件 / 占位符解析失败时分别显示 `⚠ 文件夹不存在` / `⚠ 不是文件夹` / `⚠ 路径无法解析`，图标变警告色。
- 重命名、移动、删除只作用于这棵树：**不会重命名、移动或删除磁盘上的任何文件**。

### 视图标题命令

| 命令 | 位置 | 行为 |
|---|---|---|
| 新建虚拟组 | 标题栏 | 在根或选中节点下新建虚拟组 |
| 添加文件夹 | 标题栏 | 打开系统文件夹选择器；可多选，逐个加为文件夹节点；非目录条目跳过并提示 |
| 刷新 | 标题栏 | 重新读取 JSON；非法 JSON / 读取失败时保留当前树并提示，不会覆盖文件 |
| 导入资源树… | 标题栏溢出菜单 | 选择 JSON，确认后**整体替换**当前树；非法文件在确认框之前就被拒绝 |
| 导出资源树… | 标题栏溢出菜单 | 把当前树写到用户选择的 JSON 文件 |
| 打开资源树 JSON | 标题栏溢出菜单 | 打开当前存储文件；文件不存在时先写入当前树（初次使用即空树） |

### 条目右键命令

| 命令 | 作用于 | 行为 |
|---|---|---|
| 浏览文件夹 | 文件夹（悬停内联图标 / 右键菜单） | 在子树面板打开该目录 |
| 复制路径 | 文件夹（右键菜单） | 复制该文件夹的绝对路径到系统剪贴板；只解析占位符，不要求目录当前存在（离线网盘也能复制） |
| 在内置终端中打开 | 文件夹（行尾内联图标 / 右键菜单） | 在 VS Code 集成终端里打开该目录，终端标签用显示名 / 别名 |
| 系统终端打开 | 文件夹（右键菜单子菜单） | 打开独立于 VS Code 的系统终端窗口。Windows：命令提示符 (cmd)、PowerShell、命令提示符 (管理员)、PowerShell (管理员)；macOS：Terminal.app；Linux：按 gnome-terminal → konsole → xfce4-terminal → xterm 自动回退。管理员选项会弹出 UAC 提权确认 |
| 在 VS Code 中打开 | 文件夹（右键菜单） | 把该目录作为工作区在**新窗口**打开，不替换当前窗口 |
| 在系统资源管理器中打开 | 文件夹（右键菜单） | 交给操作系统打开该目录（Windows 为资源管理器） |
| 新建虚拟组 / 添加文件夹 | 组或文件夹 | 在该节点下新建子节点 |
| 重命名 | 组或文件夹 | 只改树里的显示名，不重命名磁盘目录 |
| 移动到… | 组或文件夹 | 快速选择目标组 / 文件夹（含「根目录」）；拒绝移进自身或后代 |
| 上移 / 下移 | 组或文件夹 | 在同一父级内调整顺序 |
| 删除 | 组或文件夹 | 确认后从树里删除（含子树）；**不删除磁盘文件** |

资源管理器里右键**文件夹**还有「添加到自定义资源管理」，加到根目录。单选时输入显示名；多选时直接以文件夹名批量添加（不逐个弹输入框），文件等非目录条目跳过并汇总提示；同一批次内相同路径只加一次。

### 拖拽

| 来源 → 目标 | 行为 |
|---|---|
| 视图内条目 → 组 / 文件夹 | 移动节点（可多选一起拖）；目标位于节点自身或后代内部的不会被移动 |
| 视图内条目 → 空白处 | 移到根目录 |
| 资源管理器文件夹 → 组 / 文件夹 / 空白处 | 添加为文件夹节点；拖到容器内成为子节点；非目录条目跳过并提示 |

内部拖拽走私有 MIME（`application/vnd.code.tree.wispkit.resourcetree`），外部拖入走 `text/uri-list`；宿主在落点处会再次校验节点类型与环，非法移动不改动树。

### 存储与刷新

- 默认保存在**第一个工作区**的 `.WispkitView/resource-tree.json`；可用 `wispkit.resourceTree.file` 改（相对第一个工作区，支持 `${workspaceFolder}` / `${workspaceFolder:名称}` / `${workspaceFolder:序号}` 与绝对路径）。
- 文件是普通 JSON：`{ "version": 1, "roots": [...] }`。每次增删改移都会自动写回，写入采用「同目录临时文件 + rename」。
- **外部编辑后不会自动出现**：扩展没有监听这个文件，改完 JSON 要在视图标题点「刷新」。刷新会尽量保留展开 / 选中状态。
- 非法 JSON、目录、无权限：刷新失败并说明原因，当前树与文件内容都保持不变；修改 `wispkit.resourceTree.file` 后会自动重载新文件。

### 存储器区域（`wispkit.storage`）

「自定义资源管理」下方的 **存储器** 视图默认**收纳**（`visibility: "collapsed"`），点标题展开时才枚举系统设备，避免每次启动都拉 PowerShell。

| 层级 | 内容 | 说明 |
|---|---|---|
| 设备 | 物理磁盘、U 盘、网络位置、光盘 / 其他卷 | Windows 来自 `Win32_DiskDrive` / `Win32_LogicalDisk`；U 盘按 Removable / USB 标记使用 `plug` 图标；网络驱动器归入「网络位置」 |
| 分区 / 挂载点 | `C: 卷标`、`D: 卷标`、`Z:\`、`/mnt/share` | 有盘符 / 挂载路径的分区直接作为挂载点；未挂载分区显示为信息行，不会伪装成可浏览目录 |

- 挂载点条目与上方资源树的文件夹节点**外观与右键菜单一致**：`folder` 图标、单击在子树面板打开，右键提供浏览文件夹 / 复制路径 / 内联终端 / 系统终端打开 / 在 VS Code 中打开 / 在系统资源管理器中打开。重命名 / 移动 / 删除等只对 JSON 节点有意义的操作不会出现在系统卷上。
- 标题栏「刷新存储器」强制重新枚举；视图重新可见且缓存超过 30 秒时也会静默刷新（插拔 U 盘后无需重启）。
- 枚举失败（PowerShell 被策略禁用、容器内无 `/proc/mounts` 等）时视图正文显示诊断，并保留可重试的刷新入口；Windows 上 CIM 失败会退化为 `Get-PSDrive` 只列盘符。

## 子树面板（`wispkit.subtree`）

### 打开方式

资源管理器里每个**文件夹行**右侧两个图标：左边「展示」（`wispkit.wispkitView.open`）、右边「子树浏览」（`wispkit.subtree.open`）。两个命令都只在该行是文件夹时出现，且不在命令面板里出现。

**同一文件夹复用同一个面板**：重复点击只 reveal 已存在的面板，不会开一堆。

### 界面

```text
┌────────────────────────────────────────────────────────┐
│ 表头：名称 | 大小 | 类型 | 修改时间 | 创建时间 | 用户     │
├────────────────────────────────────────────────────────┤
│ ▸ 目录A                                                 │
│   ▸ 目录B                                               │
│     文件.txt                                            │
├────────────────────────────────────────────────────────┤
│ 右侧操作区：文件操作（剪切/复制/粘贴/重命名/删除/新建/比较）│
│             扩展命令（带来源徽标）· 自定义工具            │
└────────────────────────────────────────────────────────┘
```

- **懒加载**：展开某一层才读那一层，不一次递归整棵树。
- **列可配置**：严格按 `wispkit.subtree.columns` 顺序渲染；表头与数据行共用 `--wispkit-col-*` 变量保证对齐。取不到的属性显示 `-` 而不是崩（`atime`、POSIX 权限位恒为 `-`）。
- **文件图标**：`.lnk` 与 `.exe` 行显示的是**文件自带**的图标 —— Windows 上走的就是资源管理器画图标那套 shell 关联，所以快捷方式看到的是它指向的那个程序的图标，而不是一个通用的链接符号。其余文件回退到用户的图标主题，再回退到内置 sprite；真实图标读不到时用主题图标，绝不用占位图冒充。
- **按键跳转**：按字母或数字跳到以它开头的第一个条目，再按同一个字符会继续往下并循环回来。字母、数字与中文名都按前缀匹配 —— 中文用的是输入法落字的文本，不涉及拼音表。把 `wispkit.subtree.typeAhead` 设为 `false` 即可关闭。
- **排序**：点表头按该列排序，纯逻辑在 `src/application/subtree/model/sort.ts`。

### 右侧操作区的三类操作

| 类别 | 来源 | 说明 |
|---|---|---|
| 文件操作（native） | Wispkit 自研 | 剪切 / 复制 / 粘贴 / 新建文件 / 新建文件夹 / 重命名 / 移动到… / 删除 / 比较，以及**打开类**：用默认应用打开、在 VS Code 中打开、在系统资源管理器中打开、在内置终端打开、系统终端打开。**不自研就用不了**：内置 `filesExplorer.*` 命令不接受外部 URI 参数 |
| 扩展贡献命令 | 自动收集 | 遍历已装扩展的 `contributes.menus['explorer/context']`，**按扩展分组**，执行前校验命令存在 |
| 内置白名单 | 手工列 | 执行前用 `commands.getCommands(true)` 校验；不存在就明说，不静默 |
| 自定义工具 | `wispkit.subtree.tools` | 支持 `${file}` `${dir}` `${name}` `${workspaceFolder}`；四种执行方式见下表 |

| `shell` | 行为 |
|---|---|
| `silent` | 后台执行，不弹窗 |
| `currentTerminal` | 写入当前活动终端 |
| `newTerminal` | 新建终端并写入 |
| `external` | 脱离进程启动系统终端窗口 |

**对象是「表格选中条目」而不是资源管理器选中条目** —— 右侧所有按钮都作用于子树面板里当前选中的那一行。

**贡献命令按扩展分组，且标签必须可读。** 动作区与右键菜单按每个已装扩展各列一组，而不是并成一条「扩展提供」清单；每组以该扩展自己的 `displayName` 作标题（当清单用未解析的 `%key%` 命名时，退回它的 `name`，再退回它的 id）。命令标签取自 `contributes.commands`，标题是占位符时经 `package.nls*.json` 解析。标题完全解析不出来时，标签由命令 id 派生，而不是留成一个键 —— 被替换掉的失效形态是：一条命令显示成 `Title`，另外三条都显示成彼此不分的 `Open`。同一扩展里仍会撞名的两条命令，用其完整 id 区分。

**「打开」这一组全是自己实现的，不借用内置同名命令。** 三条命令都先按同一口径定目标目录：选中的是文件夹就用它本身，是文件就用它所在的目录。

- **在内置终端打开**（`wispkit.subtree.openInTerminal`）—— 用 `createTerminal({ cwd })` 建一个编辑器自己管的终端。**没有复用 `openInTerminal`**：那不是 VS Code 内置命令，而是「Open in Terminal」扩展贡献的；没装那个扩展时它会从菜单里静默消失。
- **在 VS Code 中打开**（`wispkit.subtree.openInVSCode`）—— 用 `vscode.openFolder` **并显式传 `{ forceNewWindow: true }`**。不传第二参时 VS Code 会弹窗问「是否在新窗口打开」，标签写「打开」而实际在问，是行为与文案不符。
- **在系统资源管理器中打开**（`wispkit.subtree.openInSystemExplorer`）—— 把**目录路径**交给操作系统的 shell 启动器（Windows 上是 `Start-Process`，即资源管理器双击那套）。它与**在系统文件管理器中显示**（内置 `revealFileInOS`）刻意并存：后者是在父目录里定位选中那个文件，语义正好相反。**不用 `env.openExternal`**：它收的是 URI，Windows 上对目录 URI 会报「系统找不到指定的文件 (0x2)」，而该路径明明存在。
- **用默认应用打开**（`wispkit.subtree.openDefault`）—— 把文件路径交给同一个 shell 启动器，效果等同双击。选中项里只要有文件夹就置灰：那样会再开一个窗口，而那已经由「在 VS Code 中打开」负责。**没有复用内置 `vscode.open`**：内置命令要先过 `getCommands(true)` 校验，缺失时整条静默消失；自己实现还能把失败报成一条看得见的状态。

**命令组的先后顺序对齐资源管理器**：打开类 → 路径 → 剪贴板 → 编辑 → 比较。资源管理器的右键习惯是「第一眼就能打开、破坏性操作永远在最下面」，所以「删除」从原来的第二组挪到了编辑组末尾。编辑组内部的顺序也是**新建文件 / 新建文件夹 → 重命名 → 移动到… → 删除**，与资源管理器一致。

**系统终端打开**（`wispkit.subtree.systemTerminal`）与上面三个的区别是它跑在独立窗口里，编辑器关掉它也还在。它的子菜单只列当前平台真有的终端 —— Windows 是 cmd 与 PowerShell（各带一个管理员变体），macOS 是 Terminal.app，Linux 是桌面终端 —— 并且终端落在选中的文件夹里，选中的是文件时落在它所在的文件夹。

**移动到…**（`wispkit.subtree.moveTo`）先弹系统目录选择器，再逐个搬过去：同在单卷内走 `workspace.fs.rename`，跨卷（Windows 上 C: → D: 就是这样）rename 会失败，于是退化成「复制 + 删除」，而不是直接报错让用户手动搬。搬进自己的子目录和搬到自己身上都会被拒，并说明原因。

### 拖放

- **拖入**：把资源管理器里的文件 / 文件夹、文本、HTML、图片或链接拖到树或某个文件夹行上。
  - 能解析出源路径（`text/uri-list` 或 `text/plain` 里的绝对路径）→ 询问**复制 / 移动**；同名时再问**覆盖 / 自动重命名 / 取消**。移动优先 `workspace.fs.rename`，跨卷时退回复制 + 删除（删除进回收站）。
  - 只有内容、没有源路径的 File（系统直接拖入）→ 询问**复制 / 移动**；受 webview 限制拿不到源路径，选移动会明确提示只能复制。
  - 文本 / HTML / 图片 data URL / 链接等「其他类型资源」→ 先选**存储类型**（如 `.txt` / `.md` / `.url`，一个资源支持的多种类型都会列出来），再填**文件名**；默认名取内容第一段有意义的文字（HTML 优先 `<title>`，URL 取路径最后一段或主机名），抽不出就留空，不强行编名字。
- **树内 Ctrl 拖动 = 移动**：拖动条目（同面板内拖动，或在左右两个子树面板之间互拖）时按住 **Ctrl**（macOS 为 **Cmd**），直接按「移动」执行，不再弹「复制 / 移动」。判定同时看 dragstart 与 drop 的键态 —— 先按下 Ctrl 再拖、松手前已放开也算；目标文件夹高亮会从复制蓝变成移动绿。同名冲突仍会问**覆盖 / 自动重命名 / 取消**。**系统拖入不适用**：Windows 资源管理器里 Ctrl 本身是「复制」，反过来解释会误删源文件。
- **拖出**：拖拽由 Pointer Events 实现，**不使用 HTML5 原生拖拽** —— VS Code webview 里 `draggable=true` 会进入原生 OLE 拖拽循环并把主进程卡死（拖到系统资源管理器时必现）。拖到树内 = 复制 / Ctrl 移动；拖到 webview 之外松手时，宿主会命中光标下的资源管理器窗口并复制 / 移动到该窗口的当前目录（按住 Ctrl = 移动，多选完整带出）；如果光标不在资源管理器窗口上，则把文件放入 Windows 剪贴板，可在资源管理器里 `Ctrl+V` 粘贴。
- **系统文件拖入不需要按 Shift**：VS Code 的 webview 默认会把「全是文件」的拖拽转交编辑器（临时把 iframe 设为 `pointer-events: none`），过去只有按住 Shift 才能让页面收到 drop。现在前端在 document 的**捕获阶段**拦截纯文件拖拽：`dragenter` 先 `preventDefault()`（pre script 看到 `defaultPrevented` 会直接返回，不再通知宿主禁用 iframe），同时 `stopPropagation()` 让 dragover / drop 到不了 window 上的转发逻辑。文件可以直接拖进树里；OS 拖入同样因为没有源路径而只能复制。

### 消息契约

| 前端 → 宿主 | 说明 |
|---|---|
| `wispkit.subtree.read` | 读取某一层目录（懒加载） |
| `wispkit.subtree.sort` | 按列排序 |
| `wispkit.subtree.command` | 执行扩展/内置命令 |
| `wispkit.subtree.fileAction` | 文件操作，具体分支 `cut` / `copy` / `paste` / `rename` / `delete` / `newFile` / `newFolder` / `compare` / `moveTo` / `openDefault` / `openInVSCode` / `openInSystemExplorer` / `openInTerminal` / `systemTerminal` |
| `wispkit.subtree.systemTerminal` | 启动系统终端：`kind` 指定平台终端（如 `windows-powershell-admin`），`paths` 带选中项 |
| `wispkit.subtree.tool` | 执行自定义工具 |
| `wispkit.subtree.open` | 打开/定位条目 |
| `wispkit.subtree.drop` | 拖入资源的原始内容（`targetDir` + `files` 字节 + `strings`），宿主负责询问与落盘；`internalDrag` + `moveRequested` 表示「来自子树内部拖拽且按着 Ctrl/Cmd」，宿主据此跳过复制/移动询问、直接移动 |

## 3D 可视化浏览（`wispkit.graph3d`）

### 打开方式

| 入口 | 行为 |
|---|---|
| 资源管理器里右键 `.md` / `.markdown` / `.mmd` / `.mermaid` → **3D 可视化浏览** | 菜单项只在这些扩展名上出现；打开当前文件（`.mmd` / `.mermaid` 整份文件解析为一张图） |
| 命令面板 → `Wispkit: 3D 可视化浏览` | 优先用活动 Markdown 编辑器 / 标签；活动文件不是 Markdown / Mermaid 时提示只支持这些扩展名；没有活动文件时提示先右键或打开一个 Markdown / Mermaid 文件 |

**同一文件复用同一个面板**：再次执行只 reveal 已存在的面板，不会叠加新标签。这个面板是 `webviewPanel`（不是自定义编辑器），不参与打开方式竞争。

### 界面组成

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│ 左图元素 [下拉]  右图元素 [下拉] │ 合并左右 重置视角 刷新 │ 布局 [下拉] 间隔 [滑杆] 1.00× [x]显示数据流名称 状态 │
├───────────────────────────────────┬──────────────────────────────────────────┤
│ 左侧：名称 + N 节点 · M 边          │ 右侧：名称 + N 节点 · M 边                │
│        3D 场景                      │        3D 场景                            │
│  左键拖动旋转 · 右键拖动平移 · 滚轮缩放 · 悬停节点看注释                        │
└───────────────────────────────────┴──────────────────────────────────────────┘
```

- **左右下拉**：每项显示 `序号. 名称 · N 节点 / M 边`，另有「（不选）」。初始左侧选第 1 个图元素、右侧不选；只选一侧时该侧占满整个面板。
- **合并左右**：两侧都选中才可用。合并后左右栏与分隔条隐藏，只显示「合并视图」，按钮变「取消合并」。
- **重置视角**：把相机复位到能看全整张图的方向与距离。
- **刷新**：重新读取并解析当前文件。仍然存在的左右选择按 id / name 恢复；用户主动选的「不选」保持不变；文档从没有图元素变成有图元素时自动选第 1 个。刷新按钮在 8 秒后自动恢复可用（避免请求丢失时永久禁用）。
- **布局**：下拉可选「自动（按拓扑）」「紧凑分层」「互斥 · 紧凑分层」「Louvain 壳内 FR-3D」「径向树」「分层环」「3D 力导向」「互斥 · 3D 力导向」，切换后立即重新布局。两种「互斥」算法在合并视图里把左右两张图各自的核心节点推到布局左右两端，同名合并出来的融合节点留在中间（一侧是另一侧超集时，融合节点留在原地、另一侧的独占节点被推到外侧），状态行会标出「左核 / 右核」；没有合并（单图）时自动退回对应的基础算法。
- **间隔**：0.25×–3×，拖动停下约 90 ms 后重新布局；相机距离按新的包围半径等比缩放，整张图仍在视口内。
- **显示数据流名称**：默认勾选。勾选时每条边中点上方显示边名称（与节点气泡同款 Sprite 文字）；悬空边的名称移到靠近悬空端的一侧，避免长名称压住真实节点的气泡文字。取消勾选立即隐藏，不重新布局。左右分栏与合并视图同步生效。
- **void 悬空占位**：Mermaid 节点标签恰好是 `void`（忽略首尾空白与大小写，例如 Drawcode 导出「对侧未创建」的模块交联图）时不画气泡；与它相连的流变成从真实节点伸向空处的**悬空边**。悬空方向会避开已有连线与附近气泡，同一节点周围的多条悬空边按角度散开，长度取在常规边距附近；箭头保持原 source → target 方向（`void → 节点` 指向真实节点，`节点 → void` 指向悬空端）。下拉与统计的节点数不含 `void`，边数照常包含悬空边，状态行追加「N 悬空」。孤立或只与其它 `void` 相连的节点保留；ASCII 树里的 `void` 不做此处理。
- **悬停注释 tooltip**：鼠标移到带注释节点的气泡区域内时，光标旁显示「节点名称 + 注释」；移出气泡、开始拖动或滚轮缩放时自动隐藏。没有注释的节点不弹 tooltip。
- **长名称完整显示**：名称较长且没有手动换行时，先把空格、斜杠、反斜杠、横杠换成换行；再按气泡可用区域的宽高比自适应折行。主文字**一个字符都不会被截掉**，纹理超过 2048 时只缩小字号；文字块按气泡球的内接矩形缩放，四角都在气泡轮廓内。
- **图片气泡**：节点名称写成 Markdown 链接 `[文字](图片路径)`（也接受 `![文字](路径)`），且路径指向存在、可解析的图片（png / jpg / jpeg / jpe / gif / webp / bmp / ico / avif，单张 ≤ 16 MB）时，气泡里**不显示文字**，改为显示图片。图片按原始宽高比缩放，四角正好落在气泡球面上，并始终面向相机；文件不存在、不是图片扩展名、文件头不可识别或前端解码失败时自动退回显示文字。相对路径基于当前 Markdown / Mermaid 文件所在目录，支持 Windows 绝对路径（含盘符 / UNC）与 `file:` URI。
- **分隔条**：两侧都选中时出现，拖动调整左右占比并夹在 **15%–85%**，**双击复位 50% / 50%**。
- **状态栏**：显示解析结果、合并了多少个同名节点、刷新与错误信息；错误用错误色。
- 每个 3D 场景底部有操作提示；没有 WebGL 时该场景显示错误层而不是白屏。

### 手势

| 手势 | 行为 |
|---|---|
| 左键拖动 | 旋转视角（带阻尼） |
| 右键拖动 | 平移视角；画布上的浏览器右键菜单被抑制 |
| 滚轮 | 缩放（拉近 / 拉远） |
| 悬停节点气泡 | 若该节点有注释，在光标旁显示注释 tooltip；拖动 / 缩放时隐藏 |
| 触摸：单指 / 双指 | 单指旋转；双指缩放 + 平移 |
| `Esc` | 合并状态下取消合并，回到左右分栏 |
| 拖动分隔条 / 双击 | 调整 / 复位左右占比（见上） |

### 图元素命名规则

- 只收集两类元素：围栏代码块里的 **Mermaid**（` ```mermaid `），以及围栏或正文里的 **ASCII / 制表符树**。独立 Mermaid 文件（`.mmd` / `.mermaid`）整份解析为一个图元素，名字优先取文件里的 `title`，其次文件名。
- 名字优先级：Mermaid 的 `title`（frontmatter 或 `title` 指令）> **最近的 Markdown 标题**（`#`..`######`，围栏里的标题不算）> 图里第一个非空节点标签 > 文件名兜底。
- 名字末尾追加图种，例如 `构建流程 · 流程图`、`src · ASCII 树`、`登录时序 · 时序图`；未知 Mermaid 图种显示 `Mermaid 图`。
- **同名元素自动追加 `(2)`、`(3)`**，下拉框里永远能区分。
- 面板标题显示 `3D：文件名（N）`，N 为图元素数量；下拉项额外带节点 / 边计数。

### 条目注释识别

注释会挂到节点上，3D 里悬停气泡时用 tooltip 显示；不会混进节点标签，也不参与同名合并的比较。

- **ASCII / 制表符树**：
  - 行尾注释：`├── src   # 源码目录`、`└── main.ts   // 入口`。注释标记必须有前导空白，因此 `C#`、`F#` 等标签里的 `#` 不会被切开。
  - 整行注释：`│   # 这是注释`（可带树形前缀），挂到最近一个节点。
  - 折行注释：注释行没重复写 `#` 时，只有缩进列 **≥ 注释起始列** 才并进注释；否则仍按标签折行处理，避免把长标签误吞成注释。
  - 连续多行注释用 `\n` 连接；单节点最多保留 12 行 / 1200 字符。
- **Mermaid**：`%% 注释` 整行注释挂到**下一行新建**的节点；语句末尾的 `%% 注释` 属于同一行新建的节点；连续整行注释合并为多行。`%%{init: …}%%` 等指令不算注释。注释落在多个新建节点上时（例如 `A --> B`）会同时挂给它们。
- **合并视图**：同名节点合并时，两侧注释按行去重后合并，tooltip 里能看到双方内容。

### 合并同名节点规则

- **只跨左右两个图元素合并**；同一张图内部的同名节点不合并，避免把重复出现的普通节点误当实体。
- 名称比较：`trim`、连续空白压成一个空格、去掉首尾引号 / 反引号、大小写不敏感；中文不受大小写影响。
- 合并后保留左侧节点（id 与标签），右侧同名节点的 `detail` 去重后并入（最多 24 条），`comment` 按行去重合并；右侧未匹配节点用 `r:` 前缀重新分配 id，右侧分组 id 也做同样重映射，避免撞车。
- 边全部保留：左侧原样，右侧端点重映射；`source + target + label + dashed` 完全相同的边去重，因此两个图会通过共享节点连成一个整体。
- 没有同名节点时，两侧仍放进同一个 3D 场景但保持独立；状态栏与统计会明确给出实际合并数量（0 时也会说明）。
- 合并视图的统计行会带 `已合并 N 个同名节点…` 或 `两侧没有同名节点…` 的说明。

### 消息契约

| 前端 → 宿主 | 载荷 | 宿主返回 |
|---|---|---|
| `wispkit.graph3d.refresh` | 无 | `wispkit.graph3d.elements { elements, message }`；失败时 `wispkit.graph3d.error { message }` |

## 共享交互组件

| 文件 | 被谁用 | 职责 |
|---|---|---|
| `media/shared/panzoom.js` | 图片视图、Markdown 模态框、XAML 渲染 | 滚轮缩放（光标锚点）+ 拖动平移 + 双击 fit |
| `media/shared/lightbox.js` | Markdown 模态框 | 全屏遮罩、`Esc` 关闭 |
| `media/shared/toc.js` | Markdown 视图 | 建树、跟随高亮、折叠 |
| `media/shared/contextmenu.js` | Markdown / 子树 | 菜单定位、命中、关闭 |
| `media/shared/paragraph.js` | Markdown 编辑模式 | 段落 ↔ 源码行的映射与切片 |

## 独立本地 Web / CLI 页面（`out/wispkit.cjs`）

独立宿主从回环 HTTP 服务提供共享前端 bundle。那里没有 `vscode` 对象：`handlers/view.ts` 注入一个 `acquireVsCodeApi` 桩，它的 `postMessage` 变成 `POST ${basePath}/api/message`（自动补上页面的 `path` 与 `root`），`getState` / `setState` 为空实现；在 iframe 里还暴露 `window.__wispkitBridge` 用于脏状态与强制保存。`/` 的外壳（由 `wispkit web --open` 打开；`wispkit open` / `wispkit serve` 仍直接打开目标视图）是 **Wispkit 工作台**：顶栏 + 宽屏常驻侧栏（窄屏折叠为抽屉）、多标签（Wispkit 资源管理器 / 文件 / 对比 / 设置，以及动态的文件、子树与能力视图标签）、能力视图切换、`localStorage` 会话状态与跟随系统的明暗主题；它是浏览器页面，不是 VS Code 活动栏。**Wispkit 资源管理器**与 Android WebView 多标签壳（`/app`）的「Wispkit 资源管理器」标签共用 `media/shared/resource-manager.js` + `media/resource-manager.css`，以 VS Code 的 `wispkit.resourceTree` + `wispkit.storage` 视图为基准：`自定义资源管理`（虚拟分组 / 文件夹资源树、`${workspaceFolder}` 占位符、CRUD、拖放、移动、导入导出、打开 JSON、在子树 / 对比 / 系统资源管理器 / 系统终端中打开、复制路径等）与 `存储器`（设备 / 挂载点列表与允许根门控）。工作区文件浏览移到单独的 `文件` 标签（面包屑、筛选、行菜单）；Android 壳同样有 `文件` 标签并保留原工作区浏览 / 原路径 / 压缩包 / 终端 / 工作区切换流程。视图路由：`--view <kind>` 优先；否则目录进 `subtree`，文件按扩展名路由。完整安全模型与路由表见[架构](architecture.zh-CN.md#独立本地-web-cli-宿主outwispkitcjs)；本表只记录交互面。

| 独立端页面 | 打开方式 | 在本宿主里的交互与边界 |
|---|---|---|
| 工作台外壳 | `/`、`wispkit web --open` | 顶栏（品牌、工作区、当前标题、主题 / 重载）+ 宽屏常驻侧栏 / 窄屏抽屉；标签：Wispkit 资源管理器、文件、对比、设置，以及动态文件 / 子树 / 能力视图标签；能力视图 chips、工作区与关于面板、设置页（语言、主题、工作区与允许根、能力与限制）；主题切换写 `data-theme`；token 取自打印出的 URL 并保存为 HttpOnly cookie。`wispkit open` / `wispkit serve` 仍直接打开目标 `/view` |
| Wispkit 资源管理器 | 工作台或 Android 壳的「Wispkit 资源管理器」标签 | 子标签 `自定义资源管理` / `存储器`；对齐 VS Code 的 `wispkit.resourceTree` + `wispkit.storage`，详见下方说明 |
| 文件 | 工作台或 Android 壳的「文件」标签 | 工作区文件浏览：面包屑、筛选、行菜单（打开 / 在子树中打开 / 对比此目录 / 复制路径 / 系统资源管理器 / 系统终端）。原文件树能力的新位置，不再是 Wispkit 资源管理器 |
| Markdown | `.md` / `.markdown`，或 `--view markdown` | 正文由 `markdown-it` 生成（`html: false`，相对图片改写到 `/file`，注入 `data-line` 源映射属性），再加共享 `media/markdown.js` 前端：目录、缩放、查找、主题、媒体右键菜单，以及可用的段落就地编辑（`wispkit.requestSource` 取源码，`wispkit.save` 写回）。**不可用**：第三方预览脚本 / 样式、`markdown.api.render`、drawio 编辑、数学公式或代码高亮主题；Mermaid 围栏由随包库渲染，页面跟随 `?theme` / `?lang`（回退 Accept-Language）。E2E 检查标题、正文、工具栏，并用直接 POST 验证 API 级保存（不是 UI 点击）；可见 Edge 验收覆盖真实页面 |
| Mermaid 2D | `.mmd` / `.mermaid`，或 `--view mermaid` | 专门页面加载 `/assets/mermaid-lib.js` 并调用 `window.mermaid.render`；按钮为「渲染 / 源码 / 3D 可视化浏览」（跳到 `graph3d`）。E2E 只断言 `#wispkit-mmd-stage` 存在且 `window.mermaid` 已定义 |
| 图片 | 已知图片扩展名，或 `--view image` | 共享图片页经 `/file?path=…` 加载：滚轮缩放、拖动平移、双击 fit；工具栏 / 右键菜单只支持复制路径或外部打开，「另存为」未接通。E2E 检查图片解码成功（`naturalWidth > 0`） |
| 视频 | 已知视频扩展名，或 `--view video` | 共享 `<video>` 页经 `/file` 加载，服务端支持单区间 `Range`（206 + `Content-Range`，非法区间 416）；系统播放器兜底走外部打开。播放 UI 本身不在 E2E 内 |
| HTML | `.html` / `.htm`，或 `--view html` | `buildHtmlFromSource` 用宽松 CSP，`<base>` 指向 `/dir/?p=<dir>&r=`，让相对 CSS / JS / 图片经回环服务解析；没有 `vscode://` 链接路由，也没有 iframe 沙箱。**只打开可信 HTML，绝不把会话 token 暴露给不可信内容**：页面里的脚本与服务同源，但它能请求的文件动作仍被限制在根白名单内，自定义工具在独立端已禁用 |
| XAML | `.xaml` / `.xaml.cs`，或 `--view xaml` | Windows 上找到 `.NET` 渲染器（先查 `WISPKIT_XAML_RENDERER`，再查相对 cwd 的 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe`）时，同一渲染器产出 PNG 与高亮源码并排显示；用当前编辑器文本重渲染走 `wispkit.renderXaml`，返回 `{ type: 'wispkit.xamlRendered', … }`；否则页面只显示源码与失败原因（不渲染）。预览临时文件落在 `<root>/.wispkit/xaml-render` |
| 只读文本 | 其它扩展名，或 `--view readonly` | 共享只读页面，带行号 / 高亮；适配器先读整份文件，再把预览截到 64 KB / 800 行；没有「解锁回原生编辑器」按钮，也没有全局只读模式 |
| `.lnk` / `.exe` 属性页 | `.lnk` / `.exe`，或 `--view binary` | 解析并展示属性分区；「用系统打开」发 `wispkit.binary.openSystem`。Windows 的 `.lnk` 页面会渲染编辑表单（`allowEdit: true`）且保存可用：提交发 `wispkit.binary.save`，服务端先按根 `realpath` 白名单校验 `.lnk`，再只对改动字段（目标路径 / 参数 / 工作目录 / 备注）做 diff 并经 `PowerShellShortcutWriter` 写回，成功回 `已保存，属性已刷新。`（无改动 → `没有需要保存的改动。`）。非 Windows 不渲染表单，保存请求被明确拒绝为 `只有 Windows 能改写快捷方式。`。Windows 真机 smoke 通过（临时 `.lnk` 目标 `notepad` → `calc` 并读回）；单测覆盖非 Windows 报错、越界、坏字节、成功与无改动；浏览器 E2E 未点击该表单 |
| 子树 | 一个目录，或 `--view subtree` | 固定列：名称 / 大小 / 类型 / 修改时间；排序、读取、新建文件/文件夹、重命名、剪切/复制/粘贴、删除、移动、经系统打开。这些动作的所有源/目标路径都经 `realpath` + 根校验，rename/new 名称拒绝分隔符、`..`、绝对路径与 NUL。写入拒绝符号链接目标（`拒绝写入符号链接`），`newFile`/`newFolder` 拒绝已存在目标，用户文件动作命中服务保留目录 `.wispkit` 与 `.WispkitView` 内目标时被拒（`不能写入 .wispkit 保留目录`）。**独立端已禁用自定义工具执行**：`wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`；不读取任何 tools 配置、不展开 `${path}`/`${folder}` 模板、不启动进程（自定义工具仍是 VS Code 专属能力）。系统终端消息存在并校验 folder 在根内；E2E 断言子树真实行（`rows > 0`），但不点击文件操作或终端。没有工具配置 UI、没有图标主题、没有拖出。消息名见[架构](architecture.zh-CN.md#独立本地-web-cli-宿主outwispkitcjs) |
| 对比 | `--view compare` 加一个目录路径 | 双栏目录视图：左 = 传入目录，右 = 允许根 `realRoot`（第四轮修正；原用户主目录在白名单外会被拒）；共享排序与文件操作经消息、源/目标经根校验；`navigate/up/refresh` 已实现；`/api/diff?left=&right=` 对根内两个文本文件返回 unified diff（3 行上下文）。可见 Edge 验收已覆盖双栏渲染与输入路径跳转（23/23），headless E2E 未覆盖 |
| 存储器 / 资源树 | `--view storage` | 只读列出本机设备与挂载点；挂载行带「浏览 / 复制路径 / 资源管理器」按钮，文件夹行也提供同样动作；工具栏带「刷新 / 对比浏览 / 打开资源树 JSON / 导出 JSON」，导入支持替换 / 合并。下面是独立端资源树编辑器（加组 / 文件夹、改名、上移 / 下移、加子节点、删除、导出、导入），持久化在 `<root>/.WispkitView/resource-tree.json`，与 VS Code 和 DSH 共享；`GET /api/resource-tree` 返回 `file`，`ensure` 把当前树写盘并按需创建文件。强化后的 E2E 断言完整 `addGroup → rename → export → import（replace）→ remove` 往返；不提供 OS 挂载 / 卸载 |
| 3D 图 | `.md` / `.mmd` 加 `--view graph3d`，或 Mermaid 页的 3D 按钮 | 共享 graph3d 页面加载 three.js bundle `/assets/graph3d.js`；左右选择、合并、布局与相机手势同 VS Code 面板；需要 WebGL；E2E 只检查 canvas 已创建 |

**独立端 / Android 资源管理器（Wispkit 资源管理器标签）。** 桌面工作台与 Android WebView 多标签壳（`/app`）的该标签共用同一份 `media/shared/resource-manager.js`（样式 `media/resource-manager.css`），DOM 钩子与交互一致。`自定义资源管理` 读取/写回 `<root>/.WispkitView/resource-tree.json`（与 VS Code、DSH 共享；路径占位符 `${workspaceFolder}` / `${workspaceFolder:name}` 按当前工作区 root 解析）：新建虚拟组、添加文件夹（名称 + 路径 + `/api/tree` 目录选择器）、重命名、上移 / 下移、移动到…、删除（只删资源树条目，不动磁盘）、拖放、导入（替换 / 合并）、导出、打开 JSON、对比浏览；文件夹/分组右键与 `⋯` 菜单还提供浏览（子树）、复制路径、系统资源管理器、系统终端（Windows：cmd / PowerShell / 管理员变体；其他平台：系统终端）、Android 内置终端。`存储器` 列出 `/api/storage` 的设备与挂载点（设备类型图标、大小/描述、挂载路径、刷新），挂载点可按允许根门控执行浏览 / 复制路径 / 系统资源管理器 / 系统终端；Android 壳不显示桌面专属的系统动作。工作台的 `文件` 标签与 Android 壳的 `文件` 标签使用 `/api/tree` 做工作区浏览（Android 侧保留原路径、压缩包工作区与导入流程），与资源管理器分开。没有：文件夹状态警告、外部编辑监听、OS 挂载/卸载。旧 `--view storage` 页面仍保留给 `--view storage`；UI 入口以「Wispkit 资源管理器」标签为准。资源管理器浏览器验收见 `tests/e2e/resource-manager.e2e.mjs`（桌面 + `/app` 共 18 步），可见 Edge 验收 23/23 也覆盖了存储设备、挂载子行、新建组与删除。

## DSH 插件交互（`wispkit-dsh`）

DSH 插件通过 `dsh-ide-code` 的 `ideCode` 服务（API v2，`inject: ['ideCode']`）注册，使用我们的 fork（`feat/extension-api`）。所有注册都包在 `ctx.effect` 里，插件卸载时由 Cordis 清理。Host 把共享独立端 HTTP 路由挂载到 `/wispkit`，Client 把同样的页面嵌进 iframe（HTML 页面放进不带 `allow-same-origin` 的沙箱）。缺少 fork 新增能力（`registerEditableDocument` 的 `auto`、`openDocument(path, { providerId })`、`openTextDocument(path, { line?, column? })`）时，能力探测会跳过可编辑 provider / 命令 / 菜单，因此原版 `dsh-ide-code` 仍可得到 4 个工具、资源管理面板与 3D/`.lnk`/`.exe` 菜单。

### 默认接管的文档

| Provider ID | 匹配 | 交互 |
|---|---|---|
| `wispkit.treemd` | `.tree.md` | 直接编辑选中的树文档，校验并保存；外部修改触发冲突检查。 |
| `wispkit.drawcode` | `.dll` `.so` `.out` `.a` `.o` | 查看元数据和模块交联，导出 Drawio、Mermaid、Markdown 或 JSON。 |
| `wispkit.flowscope` | `.csv` `.tsv` `.parquet` `.mat` `.mf4` | 选择字段绘图、筛选表格、查看统计并导出选区。 |
| `wispkit.markdown` | `.md` / `.markdown` | `/wispkit/view?view=markdown` 共享 Markdown 页：目录、缩放、查找、主题、媒体右键菜单、内置 Mermaid 围栏渲染，以及可用的段落就地编辑；脏状态 / 保存经 `window.__wispkitBridge` 同步。边界与独立端相同：没有第三方预览脚本 / 样式、drawio、数学公式或代码高亮主题 |
| `wispkit.mermaid` | `.mmd` / `.mermaid` | 共享 `.mmd` 页面 + 内联 `mermaid-lib.js`；渲染 / 源码 / 打开 3D 按钮 |
| `wispkit.image` | 图片扩展名 | 经 `/wispkit/file` 的共享图片页；缩放 / 平移；右键菜单只支持复制路径 / 外部打开（无另存为） |
| `wispkit.video` | 视频扩展名 | 经 `/wispkit/file` 的共享 `<video>` 页，支持 Range |
| `wispkit.html` | `.html` / `.htm` | 共享宽松 CSP 页放进**不带 `allow-same-origin` 的沙箱 iframe**；相对样式表 / 脚本原地改写为 `data:` URL（保留 `media`、`type=module`、`defer` 等属性；递归内联 CSS `@import`/`url()`、模块 import 与 `srcset`；内联 `style` 属性不改写），`img`/`source` 的 `src`/`srcset` 变成 data URL，CSP 放行 `data:`，且不注入 DSH 会话桥；外部 http(s) 资源保持外链；没有 `vscode://` 路由。`<head>` 注入的链接脚本把点击通过 postMessage 交给 DSH Client：相对链接与 `vscode://file/...` 默认在 IDE 内打开（带行号），外部链接走系统打开器，关闭「在 IDE 内打开链接」后回落系统打开器；页面按设计无法使用同源 API / cookie / localStorage——只打开可信 HTML |
| `wispkit.xaml` | `.xaml` | 共享「源码 + 渲染」页；`wispkit.renderXaml` 用当前文本重渲染；Windows 上先查 `WISPKIT_XAML_RENDERER`，再查随包 `xaml-render/XamlRender.exe`，最后查仓库 / cwd 路径；临时文件在 `<root>/.wispkit/xaml-render`（临时源码在 `finally` 中删除、失败 PNG 删除、超过 6 小时的预览清理；`safe-dir.ts` 拒绝符号链接 / junction 逃逸）；否则只显示源码与原因 |
| `wispkit.shellLink` | `.lnk` | 共享二进制属性页；资源管理器 / 标签菜单新增 openDefault / openSystem / openTarget / openViewer |
| `wispkit.executable` | `.exe` | 共享二进制属性页；资源管理器 / 标签菜单新增 openDefault / openSystem / openViewer |
| `wispkit.readonlyAuto` | 全局只读开启时的非格式文件（`auto: true`、优先级 50） | 兜底 provider：仅在 `wispkit.toggleReadOnly` 切换会话级全局只读开关后匹配未被格式 provider 接管的文件（默认关闭）；共享截断只读页 |
| `wispkit.text` | 仅显式（`auto: false`） | 只通过「用 Wispkit 只读打开」/ `wispkit.openReadonly` 或显式 provider id 打开；默认不会被 Wispkit 自动接管 `note.txt`；共享截断只读页，无关联 / 解锁 |

### 工具

| 工具 ID | 交互 |
|---|---|
| `wispkit.convert` | 右键单个文件或目录。转换读取磁盘版本，请先保存编辑；相对输出路径从工作区根目录解析。 |
| `wispkit.graph3d` | 复用共享 3D 页的 iframe 工具页：左右图选择、合并、布局、相机手势、节点图片；从「3D 可视化浏览」菜单、`wispkit.openGraph3d` / `wispkit.graph3d.open`，或 `openWith: wispkit.graph3d` 的文件夹 `.WispkitView` 入口打开 |
| `wispkit.subtree` | 复用独立端子树页的 iframe 工具页（跟随宿主主题/语言，明暗主题可读、中文界面、铺满高度）；从资源管理器文件夹菜单「浏览子树」或资源管理面板点击文件夹打开。固定列、禁用自定义工具（独立宿主禁用）、无图标主题 / 拖出 |
| `wispkit.compare` | 复用独立端双栏对比页 + `/wispkit/api/diff` 的 iframe 工具页；从资源管理面板的「对比浏览」或文件夹菜单打开 |

### 侧栏面板 `wispkit.panel`（`Wispkit 资源管理`）

| 标签页 | 交互 |
|---|---|
| `自定义资源管理` | 纯图标工具栏：新建虚拟组 / 添加文件夹 / 刷新 / 对比浏览 / 导出 / 导入 / 打开 JSON（悬浮显示 tooltip）；树行完整显示名称并以全路径作为 tooltip，支持重命名、上移 / 下移、加子节点、删除、内部拖拽到组/文件夹或空白处（移到根），右键动作含浏览文件夹 / 复制路径 / 在系统资源管理器中打开 / 对比浏览 / 系统终端 / 新建虚拟组 / 添加文件夹 / 重命名 / 移动到… / 上移 / 下移 / 删除。资源管理器文件夹菜单「添加到自定义资源管理」把文件夹加到根。存储为 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code 和独立端共享；「打开 JSON」先 `ensure` 再 `openTextDocument`（被拒时回退外部打开）。不可用：工作区占位符、文件夹状态警告、外部编辑监听、从 DSH 资源管理器拖入、在 VS Code 中打开 / 集成终端 |
| `存储器` | 经 `/wispkit/api/storage` 枚举宿主存储设备（两列卡片）；挂载行带「浏览 / 复制路径 / 资源管理器 / 终端」按钮，根外挂载点的路径动作禁用并给出提示（不再跳进错误页），动作结果以面板内联通知显示。不提供 OS 挂载 / 卸载 / 弹出 |

### 资源管理面板内的设置模态框（`Wispkit 设置`）

独立的 `wispkit.settings` 活动栏面板已移除。资源管理头部提供设置图标按钮（命令 `wispkit.settings.open` 也会打开资源管理并弹出同一模态框）：链接打开方式（`openLinksInIde`，默认开启，localStorage 持久化）、Mermaid 图表主题（`mermaidTheme`，对新打开 Markdown 生效）、删除节点前确认（`confirmDelete`，默认开启）、全局只读模式（`wispkit.readonlyAuto`）、默认接管格式、允许根目录、插件/API 信息与「恢复默认设置」。模态框通过 body portal 应用面板配色变量，避免被 DSH 右侧停靠会话遮挡。
### 菜单与命令

| 面 | 条目 |
|---|---|
| `explorerEntry` | `3D 可视化浏览`（`.md`/`.markdown`/`.mmd`/`.mermaid`）、`用 Wispkit 打开`、`用 DSH 文本编辑器打开`、`用 Wispkit 只读打开`；`.lnk`：`按默认方式打开`、`用系统方式打开`、`在 Wispkit 里打开目标`、`查看快捷方式属性`；`.exe`：`按默认方式打开`、`用系统方式运行`、`查看 PE 结构`；文件夹：`展示（.WispkitView）`、`浏览子树`、`添加到自定义资源管理` |
| `explorerBlank` | `刷新 Wispkit 资源管理` |
| `tab` | `3D 可视化浏览`、`用 Wispkit 打开`、`用 DSH 文本编辑器打开`、`按默认方式打开`（`.lnk`/`.exe`）、`.lnk` `在 Wispkit 里打开目标`、`.exe` `用系统方式运行` |
| 命令 | 与 VS Code id 对齐（`wispkit.openWith`、`wispkit.openDefault`、`wispkit.shellLink.*`、`wispkit.executable.*`、`wispkit.subtree.open`、`wispkit.wispkitView.open`、`wispkit.resourceTree.*`、`wispkit.storage.refresh`），另有 `wispkit.openGraph3d` 别名、`wispkit.reopenAsText`、`wispkit.openReadonly`、`wispkit.toggleReadOnly`（为后续打开切换 `wispkit.readonlyAuto` 兜底）、`wispkit.settings.open`。节点级资源树命令经面板命令总线处理：有选中 / 匹配节点时打开对应弹窗或执行动作，否则打开面板并给出提示。`用 DSH 文本编辑器打开` 调用 `openTextDocument`：把干净的可编辑标签转为 DSH 文本编辑器，可编辑标签有未保存修改时返回 `false`（不静默丢改动）。`用 Wispkit 打开` 调用 `openDocument(path, { providerId })` 显式重新接管标签 |

DSH 中的限制：HTML 沙箱使页面无法使用同源 API；没有第三方 Markdown 预览脚本 / 样式、drawio、数学公式或代码高亮主题（Mermaid 围栏使用随包库）；可编辑文档没有自动保存、草稿/会话恢复、LSP/AI 集成或外部变更重载；`openTextDocument` 拒绝有未保存修改的可编辑标签；行号定位仅在目标以 DSH 文本编辑器打开时生效（Wispkit 可编辑页不滚动到指定行）；资源树没有占位符、文件夹状态警告或外部监听；不支持从 DSH 资源管理器拖入与 OS 挂载 / 卸载；自定义工具仍禁用；没有 VS Code 集成终端、编辑器标题 / 行内图标、在 VS Code 中打开或完整 VS Code 设置 UI（仅基础 Wispkit 设置面板）；Electron 原生快捷键仍未实测（Web 形态没有 Electron 宿主）。插件不持久化打开的标签 / 工具状态，重载 DSH 后需重新打开页面。

证据：`tests/dsh/selftest.mjs` **24/24**；`tools/acceptance/dsh-visible.mjs` 在隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge + UIA 下 **56/56 步**——覆盖 10 个 provider、默认打开格式（全高主题中文页 + Mermaid SVG）、设置面板默认开启 IDE 内链接、`note.txt` 不被劫持、资源 CRUD / 资源管理器添加 / 存储器卡片与根外禁用、缺失清单提示、3D / 子树 / 对比工具、菜单、先切文本再重新用 Wispkit 打开、Markdown 编辑经宿主桥保存、Markdown/HTML 相对与 `vscode://file/` 链接 IDE 内打开、命令面板、刷新与 UIA；证据在 `tests/artifacts/acceptance/real-host/dsh-visible/`（运行日志仅记录到已知上游 `open.ensure` 500；浏览器控制台错误为 0，56 步全部通过）。旧 `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（16/16、上游可编辑文档探针 16/16）作为历史证据保留。构建、隔离安装与证据细节见[构建与验证](build-and-verify.zh-CN.md#dsh-插件packageswispkit-dshwispkit-dsh)与[插件 README](../packages/wispkit-dsh/README.md)。
