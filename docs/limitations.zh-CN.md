---
type: Guide
title: 已知限制与未验证项
description: Wispkit 做不到的事、每条限制的成因（含 3D 图种覆盖、ASCII 树边界与大图上限、资源树的磁盘 / 并发 / 多根边界），以及从未在真机验证过的内容
tags: [limitations, unverified, honesty]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-06T15:50:00+08:00 }
---

# 已知限制与未验证项

[English](limitations.md) | **中文** | [Español](limitations.es.md)

这一篇只写"做不到"和"没验证过"。**未验证不等于已知不行** —— 两者分开列。

## 打开文件与转换文档

- **mdbook**：Word 往返转换并非无损；输出 Word 时 Mermaid 保留为源码，适配器不会运行配置里的浏览器命令。文件夹组书使用 `book.yaml` 或 `book.yml`，没有清单时在内存中生成。
- **Drawcode**: PE/CLI 解析依赖随包元数据工具与 .NET 10 或更高版本运行时。 缺失或不支持的元数据可能只能显示诊断。源码出图不编辑已有 Drawio 文件。
- **FlowScope**: 完整 FlowScope 需要与宿主系统及 CPU 匹配的 DuckDB 原生库。MAT v5 另需 Python、NumPy 和 SciPy。 轻量兼容模式只读 UTF-8 CSV/TSV（上限 4 MiB、50,000 行、200 列、250,000 个单元格）。 可用 `WISPKIT_FLOWSCOPE_PORTABLE=1` 强制使用轻量模式。嵌入页限当前数据集，不提供上游脚本执行器和 MCP。
- **TreeMD**：不支持超过 64 MiB 的文件。保存要求会话可写且文件版本匹配；如有冲突请先处理再重试。
- DSH 需配套 `dsh-ide-code` 的 `feat/extension-api` 分支（API v2）；`keepAlive` 用于切换标签时保留页面，`refreshExplorer` 用于刷新生成结果。保留页面不等于重启后恢复草稿。 下方实测数据是历史基线，不代表本次集成的测试结果或包体积。

## 一、能力限制

### 1. 没有编辑器↔预览的滚动同步

- **现象**：在 Markdown 源码里滚动，预览不跟着动；反之亦然。
- **成因**：实现目录导航时走的是 webview 内按 `h1..h6` 建树，**不依赖 `data-line` 源映射**。滚动同步需要整套 `data-line`/`code-line` 协议，等于复刻内置预览的滚动同步机制。
- **规避**：目录导航的高亮与定位不依赖它，点击目录条目仍能准确跳转。
- **验证**：看 `src/markdown/` 下没有 scroll-sync 相关模块。

### 2. Simple Browser 无法被接管

- **现象**：HTML 文件在 Simple Browser 里打开时，Wispkit 的 `vscode://file/` 跳转能力不生效。
- **成因**：Simple Browser 是由命令创建的 `webviewPanel`（`onWebviewPanel:simpleBrowser.view`），**不走 customEditors 竞争**，扩展没有接管入口。
- **规避**：用 Wispkit 自己的 HTML 视图打开同一文件。

### 3. HTML 视图使用宽松 CSP

- **现象**：HTML 视图允许内联脚本与 http(s) 资源，安全等级低于 Markdown/XAML 视图的 Strict 策略。
- **成因**：浏览 HTML 本身就需要页面自带脚本能跑；收紧 CSP 会让大多数真实页面失效。风险等级与内置 Simple Browser 相当。
- **规避**：**不要用 HTML 视图打开不可信来源的 HTML。** DSH 的 HTML provider 额外加了不带 `allow-same-origin` 的 iframe 沙箱（见第 41 条）；独立端页面仍是同源且无沙箱。

### 4. Markdown / Mermaid / 图片 / 视频 / HTML / XAML 会接管默认打开方式

- **现象**：装完扩展后双击 `.md`、`.mmd` / `.mermaid`、图片、视频、`.html` 与 `.xaml`，进的是 Wispkit 视图而不是内置编辑器 / 浏览器。
- **成因**：这六个视图在 `package.json` 里是 `priority: default`（要"双击即进"就必须这样；HTML 也必须默认接管，否则内置编辑器里点链接没有任何反应）。
- **规避**：右键文件 → *Reopen Editor With…* 选内置编辑器；或用 `workbench.editorAssociations` 固定。
- **注意**：**只有只读文本是 `option` 优先级**，默认不抢打开方式，由 `workbench.editorAssociations` 驱动。
- **升级后**：安装新版本后必须 **Reload Window** 才生效 —— 扩展宿主只在窗口加载时启动，不重载的话旧版本会一直运行。重载之后，**已经打开的标签页仍保留原来的编辑器类型**：旧版本用内置预览打开的 SVG，升级后要关掉重新打开（或右键 → *Reopen Editor With…* → **Wispkit Image**）才会进新视图。

### 5. mermaid 默认缩放依赖内置扩展

- **现象**：`contributes.configurationDefaults` 把 `markdown-mermaid.mouseNavigation.enabled` 抬成 `always`，让 mermaid 图默认可缩放。
- **成因**：这个默认值只在装了 `mermaid-markdown-features`（VS Code 自带）时才有意义；未装时是无害的未注册键。用户显式改过该设置时，用户值优先。

### 6. XAML 渲染是静态快照

- **现象**：渲染出的图只有排版，没有数据、没有交互。
- **成因**：渲染器在独立进程里用 XAML 解析器构造控件树后离屏渲染成 PNG —— **没有 DataContext、不跑事件处理器、不启动消息循环**。
- **后果**：`{Binding}` 渲染为空、`BlazorWebView` 渲染为空白（**后者是正确行为**，UI 在 Razor 里，XAML 只剩宿主控件）、`App.xaml` 渲染不了（`Application` 根在进程内只能一个实例，且本就不是可视视图）。
- **适用**：看排版，不适合看运行态。

### 7. `x:Class` 引用的类型必须已编译

- **现象**：项目没编译过（找不到 `bin/(Release|Debug)/<tfm>/*.dll`）时，带 `x:Class` 的 XAML 渲染失败。
- **成因**：渲染器优先走「加载已编译程序集 + `RootObjectInstance`」路线，根类型必须存在；没有 `x:Class` 时才回退 `XamlReader.Parse`。
- **规避**：先 `dotnet build` 目标项目。

### 8. 编辑模式没有语法高亮

- **现象**：Markdown 段落编辑框是纯 `<textarea>`，XAML 源码区也只有自研轻量高亮。
- **成因**：换来的是与行号栏的**像素级对齐**和零第三方依赖（自研高亮必须保证输出与输入逐字相同，否则光标会偏）。
- **规避**：需要高亮时用 *Reopen Editor With…* 切到 VS Code 原生编辑器。

### 9. 只读模式不作用于 Wispkit 自己的浏览视图

- **现象**：Markdown / HTML / XAML / 图片 / 视频在只读模式下仍按原样打开。
- **成因**：它们本来就是浏览视图（不写文件），而**截断 Markdown 会渲染出残缺结果**。
- **例外**：XAML 视图的源码区仍可编辑 —— 这一条将来会随只读模式一起收紧。

### 10. 只读模式换编辑器时有一次标签替换

- **现象**：开启只读模式后打开一个文本文件，会看到"原生编辑器标签关掉、只读预览顶上"。
- **成因**：拦截发生在文件已经被原生编辑器打开之后（`onDidOpenTextDocument` 时机），无法在打开前替换。
- **例外**：peek / diff / 后台打开的文件不会被拦截。

### 11. 子树视图的 `atime` 与 POSIX 权限位恒为 `-`

- **成因**：VS Code 的 `FileStat` 不暴露这两项，扩展拿不到。
- **规避**：无（除非自己 `fs.stat`，但那就绕开了 `workspace.fs` 的远端支持）。

### 12. 字体形态的图标主题不回退

- **现象**：用 Seti 这类**字体形态**（自带 `fonts` 定义）的图标主题时，子树图标与资源管理器不一致。
- **成因**：`parseIconTheme` 只解析 SVG 形态的主题（`iconDefinitions` 里是 svg 路径）；字体主题整体解析失败，回退到自绘 sprite。
- **规避**：换成 SVG 形态的主题（如本机验证用的 modern icons）。

### 13. 内置资源管理器命令白名单未逐个真机核实

- **现象**：操作区里的内置命令（`revealInExplorer`、`copyFilePath` 等）没有逐个在真机点过。
- **成因**：VS Code 的内置资源管理器命令**没有可枚举清单**（不在任何扩展的 `contributes` 里），只能手工列。
- **保护**：执行前一律用 `commands.getCommands(true)` 校验，不存在就弹出说明，**不静默**；参数类型不符会当场抛错并显示原因。

### 14. 子树文件操作是自研的，不是内置命令

- **成因**：内置 `filesExplorer.rename` / `explorer.newFile` / `filesExplorer.paste` 不接受外部 URI 参数，无法作用于面板里选中的条目，所以剪切/复制/粘贴/重命名/删除/新建/比较全部自研（`src/application/subtree/model/file-actions.ts`）。
- **含义**：这些操作的行为细节（冲突提示、回收站、递归复制）由 Wispkit 决定，不保证与资源管理器逐字一致。

### 15. 3D 可视化只解析拓扑，不还原 Mermaid 原图

- **现象**：3D 面板里的节点、边和分组来自 Wispkit 自己的轻量解析器，不是 Mermaid 渲染出的 SVG；主题、颜色、精确线型、`classDef`、`style`、`click`、`accTitle` / `accDescr` 都不会体现在 3D 里。条目注释会识别并挂到节点上（ASCII 树的行尾 / 整行注释、Mermaid 的 `%%` 注释），但只以悬停 tooltip 的纯文本呈现，不还原原图里的注释位置与排版。
- **支持的图种**：`flowchart` / `graph`（含 `-elk`）、`sequenceDiagram`、`classDiagram`、`stateDiagram` / `stateDiagram-v2`、`erDiagram`、`mindmap`、`gitGraph`、`journey`、`gantt`、`timeline`、`pie`、`quadrantChart`。这些图种按语义把节点 / 边 / 分组归一化后再布局。
- **未支持图种**：`requirementDiagram`、`C4Context`、`sankey-beta`、`block-beta`、`architecture-beta`、`packet-beta`、`xychart-beta` 以及无法识别的 Mermaid 内容，使用**通用兜底**：按阅读顺序把内容行串成一条链，并在统计旁标注「使用通用兜底解析（按行串成链）」；语义（层级、流量、坐标）会丢失。
- **语法错误**：解析器尽量保留已识别的节点 / 边，并在 `note` 里说明；不会让整个面板崩溃。
- **规避**：需要与 Mermaid 原图一致的样式时，用 Markdown 视图本身看；3D 只用于看结构。

### 16. 裸 ASCII 树的识别是保守的

- **支持**：围栏语言为 `""` / `text` / `txt` / `plain` / `plaintext` / `ascii` / `tree` / `log` / `none` 时的树；以及正文里没有围栏、但至少有两行**带标签连接线**的树。
- **连接线**：Unicode `├──` / `└──` / `│` 等（1–8 个横线），或 ASCII `|--` / `+--` / `` `-- `` / `\--`（2–8 个横线）。只有一行的连接线不算树；纯框线 / 表格边框（`+---+`、`┌── x ──┐`）会被排除。
- **正文裸树边界**：正文行不能是 Markdown 结构（ATX 标题、引用、列表、表格、HTML、分隔线、链接引用定义）；空行结束一个块；缩进但没有连接线的行并进上一个节点标签（折行）；顶格的第二棵树根只有在下一行又是连接线时才会被收进同一块；缩进深度上限 30 层。
- **不识别**：只用空格缩进、没有任何连接线的层级；只有一个连接线的片段；写在 ` ```js ` 等非 ASCII 围栏里的树；Mermaid 写在非 `mermaid` 围栏里的内容。
- **截断**：单个 ASCII 树最多 600 个节点，超过后停止解析（不会额外提示，见下一条）。

### 17. 3D 图元素与节点上限、超大图性能

| 上限 | 值 | 行为 |
|---|---:|---|
| 每篇 Markdown 的图元素 | **200** | 超出的元素直接不收集（静默截断） |
| 单个 Mermaid 图节点 | **600** | 截断为前 600 个，统计旁给出「节点数超过 600…」 |
| 单个 ASCII 树节点 | **600** | 到达上限后停止添加节点（ASCII 解析没有截断提示） |

- **布局成本**：树 / 分层布局接近线性，但类图 / ER 等有环图会走**确定性力导向**，距离计算是 O(n²)（最多 170 次迭代 + 36 轮重叠消除）；每个节点生成一张 Canvas 纹理 Sprite，每条边生成 TubeGeometry 与箭头锥体。数百节点时布局时间与显存开销都会明显上升。
- **实测边界**：单测覆盖到 600 节点截断与布局确定性；真机 3D 端到端样本只有 3–8 个节点的图（见[构建与验证](build-and-verify.zh-CN.md#3d-bundle-与端到端探针)），**没有在 200 元素 / 600 节点的真实文档上做过压力测试**。
- **规避**：超大文档先在 Markdown 里拆成多个小图再分别看；3D 面板里可以调大间隔减少文字重叠，但不会减少节点数。

### 18. 3D 场景需要 WebGL

- **现象**：宿主 / 显卡驱动禁用 WebGL 时，3D 场景无法创建，面板显示「无法创建 WebGL 上下文：…」错误层。
- **成因**：three.js 的 `WebGLRenderer` 依赖真实 WebGL 上下文；没有 2D 或 SVG 降级路径。
- **规避**：启用硬件加速或换一台支持 WebGL 的机器；只看结构时用 Markdown 视图里的 Mermaid / ASCII 树。

### 19. 虚拟组不对应磁盘

- **现象**：虚拟组（`group`）在树里看起来像文件夹，但单击提示「虚拟分组不对应真实文件夹，不能浏览。」；它下面可以挂文件夹或子组。
- **成因**：`group` 节点只有 `id` / `name` / `children`，没有 `path`（`src/application/resource-tree/model.ts`）。它只是树里的命名与归类容器。
- **含义**：重命名 / 移动 / 删除虚拟组只改 JSON；删除确认框明确写「不会删除磁盘上的任何文件」。需要真实目录时请用「添加文件夹」。

### 20. 工作区外绝对路径换机 / 换工作区后失效

- **现象**：工作区外的文件夹以 POSIX 风格绝对路径存进 JSON（如 `D:/shared/docs`）。换一台机器、改盘符或移动目录后，这些行显示 `⚠ 文件夹不存在`，点击提示路径不存在。
- **成因**：`paths.ts` 只对**工作区内**的路径使用 `${workspaceFolder}` 占位符；工作区外没有可移植的锚点，只能存绝对路径。
- **边界**：`${workspaceFolder}` 始终指**第一个**工作区；`${workspaceFolder:名称}` / `${workspaceFolder:序号}` 在对应根不存在时解析失败（`⚠ 路径无法解析`），不会静默指向别处。没有占位符的相对路径按第一个工作区解析。
- **规避**：工作区内的目录尽量让扩展自动写成占位符；跨机器共享的树请把目录放进工作区，或导入后批量改路径。

### 21. 外部并发编辑与覆盖风险

- **现象**：在 VS Code 里直接改 `resource-tree.json` 后，视图不会自动变化；如果在外部编辑器里改完还没保存，而扩展此时执行了一次增删改移，扩展会用自己的内存树整体覆盖文件。
- **成因**：没有 `FileSystemWatcher`；每次修改都以内存树为准整体序列化。写入用「同目录临时文件 + rename」保证**不会写出半截文件**，但不做合并、也没有跨进程锁。
- **“最后写入者获胜”真机证据**（2026-10-26，VS Code 1.137.0，Windows 11；探针 17/17 通过，见 `tests/artifacts/e2e-resource-tree-concurrency/`）：
  - **外部未保存缓冲区 + 扩展写入 → 外部保存**（真实 VS Code 文本编辑器缓冲区）：扩展的新建先落盘，缓冲区保持未保存。保存缓冲区时 VS Code 报 `Failed to save ... The content of the file is newer`；点通知里的 **Overwrite** 后，外部缓冲区覆盖文件。刷新后树里只剩外部版本，扩展刚写入的内容**丢失**。这个方向无法靠写前检查阻止——丢失发生在外部编辑器之后保存的那一刻。
  - **扩展写入 → 外部覆盖保存 → 刷新**：刷新读到外部版本，扩展上一次的内存状态被替换（读的时候外部文件获胜）。
  - **直接调用 `storage.writeStore`**：完全没有冲突检测，外部已保存的树被传入的 store 原样覆盖；下面的保护只存在于 `ResourceTreeProvider.commit`。
- **低成本加固（已实现）**：每次写入前 `commit` 重新读一次文件，并与扩展最后一次加载 / 写入的文本做**规范化比较**（`storageCore.ts` 的 `classifyExternalChange`；仅缩进 / BOM 差异不算冲突）。发现 `modified` / `created` / `deleted` / 非法 JSON 时弹**非模态警告通知**，带 **覆盖外部修改** / **取消** 两个按钮：
  - **取消**（或直接关掉通知）：不写盘，内存树与外部文件都保持不变。
  - **覆盖外部修改**：继续写入——外部已保存的改动仍然会丢失，这是用户明确选择的结果，不是合并。
- **剩余边界**：检查是「写前读一次」（TOCTOU），检查与 rename 之间落地的外部保存仍可能被覆盖；仍然没有文件监听、没有合并、没有跨进程锁；第一条里的「外部未保存」方向依旧无法阻止。`writeStore` / 导出等直接写入路径不走这个检查。
- **非法 JSON**：外部保存非法 JSON 后点刷新，扩展保留当前树、不覆盖文件、不崩溃；通知明确写「当前树保持不变，文件不会被覆盖」。之后再做增删改移会被当作外部修改，同样需要确认。
- **两次写入之间强杀**：写完第 1 次、在第 2 次之前强杀扩展宿主，文件字节完全不变（md5 相同）、**没有 `.tmp-*` 残留**；宿主自动重启后树里仍是第 1 次写入的内容。**写入过程中**（临时文件写 / rename 之间）的强杀窗口没有抓到（窗口极短；`.tmp-*` 残留见第 23 条）。
- **规避**：外部编辑前后点「刷新」；文件在外部打开时不要在视图里做增删改移；出现警告时先比较再决定是否覆盖；多人共享同一 JSON 时避免同时写。

### 22. 符号链接、无权限与多根工作区边界

- **符号链接**：文件夹状态用 `workspace.fs.stat` 异步检查，**跟随链接**（2026-10-26 在 Windows 11 + VS Code 1.137.0 真机验证，探针与截图位于 `tests/artifacts/e2e-resource-tree-symlink/`）。链接指向目录按目录处理（`SymbolicLink | Directory`）；指向文件的链接按文件处理，文件夹节点显示 `⚠ 不是文件夹`；**断链**的 stat 会成功返回只有 `SymbolicLink` 位的项（目标不存在），现在独立显示 `⚠ 链接已断开`、tooltip「⚠ 链接目标不存在，当前不可打开」，点击提示「链接已断开（目标不存在）：路径」，不再误报成「不是文件夹」（修复前正是这条误导文案）。树里保存的是链接本身的路径，不解析到真实目标；恢复链接目标后点「刷新」即可恢复为目录 / 文件状态。
- **无权限**：在本地 NTFS 上，即使目录 ACL 拒绝当前用户「读取」，`workspace.fs.stat` 仍能读到属性并返回目录 —— 资源树把它当普通文件夹显示，**不会与「不存在」混淆，但也不会提前警告**。真正读取目录内容时才失败，子树面板显示「无法读取：…」（普通用户令牌）。本次真机环境以 Administrator 运行且令牌启用了 `SeBackupPrivilege`，目录枚举也被放行，因此 EACCES 路径在本机无法复现（已如实记录，见 `priv-check.txt`）。如果某个文件系统 provider 在 stat 阶段抛 `NoPermissions`，当前实现仍统一显示 `⚠ 文件夹不存在`：**stat 层的「无权限 / 不存在」仍不可区分**，打开子树或读写存储文件时才给出具体错误。
- **多根工作区**（2026-10-26 在 Windows 11 + VS Code 1.137.0 真机验证，探针位于 `tests/artifacts/e2e-resource-tree-multiroot/`）：存储默认落在**第一个**根；`${workspaceFolder:名称}` / `${workspaceFolder:序号}` 可指向其他根；没有专门的「跨根移动」语义（移动只改 JSON 结构，不移动磁盘目录）。`${workspaceFolder}` 跟随第一个根，名称 / 序号占位符可解析到第二个根，名称或序号不存在时显示「⚠ 路径无法解析」（tooltip 显示原始占位符，点击时给出警告）。从资源管理器右键添加第二个根的文件夹会保存为 `${workspaceFolder:名称}` 占位符，不会写成绝对路径。移除第一个根后，VS Code 会重启扩展宿主（平台行为，不是崩溃）；默认存储切换到新的第一个根，旧文件原样保留，`${workspaceFolder}` 改为指向新首根（已有节点可能变成「⚠ 文件夹不存在」），序号占位符失效，树继续正常工作。切换时没有单独的弹窗提示 —— 视图标题会显示存储路径，工作区有多个根时带根名前缀。
- **从资源管理器添加**：`explorer/context` 入口支持多选。多选时直接以文件夹名作为显示名批量添加，不再逐个弹名称输入框；文件等非目录条目跳过并汇总提示；同一批次内相同真实路径只加一次，跨批次仍允许重名/重复路径。拖拽多选同样逐个添加。

### 23. 资源树的规模上限与文件夹状态缓存

- **上限**：总节点 2000、单层子项 200、深度 12、名称 120 字符。超出的节点在读取时截断并给出警告；交互新建达到上限时只提示「已达到节点数量或层级上限」。
- **文件夹状态**：状态改为用 `workspace.fs.stat` 异步检查并缓存为 `directory` / `file` / `missing` / `broken-link`（TTL 30s、最多 2000 条、并发 8）。reload / 刷新 / 增删改移 / `wispkit.resourceTree.file` 变更 / 工作区文件夹变化时重建或裁剪缓存；`getTreeItem` 只读缓存，这条路径上**不再有同步 `fs.statSync`**。缓存未命中时先按「未知」渲染（普通文件夹图标、tooltip「正在检查…」）并异步补取；过期条目先显示上次值，后台检查返回后再刷新。没有文件监听，外部变化最多要等 TTL（30s）或手动刷新才显示。
- **开销**：本地基准（2000 节点 / 1000 子目录，探针：`tests/artifacts/resource-tree-cache/bench.mjs`）：旧路径 1000 次同步 stat 约 **23–26ms** 阻塞扩展宿主线程；改为 8 路异步预取后，2000 次 `getTreeItem` 等价查询约 **2.8–3.8ms**，同步 stat 调用 **0** 次。真机 VS Code 上同一棵 2000 节点 / 1000 子目录树：展开一个 199 项分组约 **55ms**；手动刷新（等待全部 1989 个 folder stat）约 **0.7–0.9s**，这段等待是异步的，不阻塞界面。网络盘行为仍未测（见未验证第 14 条）。
- **临时文件**：写入过程中进程被强杀可能留下同目录 `.tmp-*` 文件；不影响旧文件，但不会自动清理。

### 24. `.mmd` 的 2D 预览依赖 VS Code 内置 Mermaid 预览扩展

- **现象**：在提供 Mermaid 预览脚本的 VS Code（1.104+ 内置 `mermaid-markdown-features`）里，`.mmd` 直接渲染成图；没有该扩展时退化为源码模式。
- **成因**：Wispkit 不打包自己的 Mermaid 渲染器，走的是与 Markdown 视图相同的 `markdown.previewScripts` 贡献管线。
- **规避**：升级 VS Code 或安装带 Mermaid 预览的扩展；3D 浏览不受影响（走自研拓扑解析器）。

### 25. 一个 `.mmd` 文件只按一张图处理

- **现象**：文件里的多个 Mermaid 图（如果用户用空行或 `---` 拼接）不会拆成多个图元素，整份源码交给一次解析。
- **成因**：`.mmd` 的通行约定是一个文件一张图；Markdown 才有多图元素的概念。
- **规避**：需要多图比拼时把它们放进 Markdown 围栏，或用左右对比的两份文件。

### 26. `.mmd` 的 3D 与 Markdown 共用拓扑解析边界

- **现象**：`.mmd` 在 3D 里仍是 12 类图种 + 通用兜底、单图最多 600 节点、未知图种按行串链。
- **成因**：`wispkit.graph3d` 对两种输入使用同一个 `src/application/graph3d/model/mermaid.ts`，没有单独的 Mermaid 文件解析路径。
- **规避**：与第 15、17 条相同。

### 27. HEIF / HEIC 与部分视频容器不能内嵌解码

- **现象**：HEIC / HEIF、TIFF、JXL 图片在图片视图里显示「无法显示」；MKV / AVI / WMV / FLV / RMVB 等视频多数只有「系统播放器打开」兜底。
- **成因**：解码完全交给 VS Code 的 Chromium 内核。HEIF 需要 libheif（WASM 版约数 MB）；TIFF / JXL 与多数视频容器在 Chromium 里没有内置解码器。按「需要加大依赖就不实现」的约定，Wispkit 不打包这些解码器，也不调用 Windows 专有编解码器。
- **例外**：MP4（H.264 / AAC）、WebM（VP8 / VP9）等内核自带编解码器的格式可以真正播放；`.mkv` 等扩展名只代表「由 Wispkit 接住」，实际能否播放取决于文件真实容器与编码。
- **规避**：用系统播放器打开，或先转码成 MP4（H.264 / AAC）。
- **验证**：VS Code 1.137.0 / Electron 42 真机：WebP、AVIF、SVG 解码成功；HEIC 兜底面板出现；MP4 播放 `currentTime` 前进；损坏 MKV 显示错误码 4 兜底（`tests/artifacts/e2e-media/probe-media.mjs`，17/17）。

### 28. 快捷方式的文件夹目标只落到子树面板

- **现象**：`wispkit.shellLink.openBehavior` 设为 `internal` 时，指向文件夹的快捷方式只会打开子树面板；没有把同一个文件夹送进对比浏览面板的入口。
- **成因**：对比浏览面板不接受指定初始目录，子树面板是唯一的内部落点。
- **规避**：自己在对比浏览面板里导航过去，或把打开行为改回 `system`。

### 29. `.dll` 没有属性页

- **现象**：`.dll` 文件没有「以可执行文件方式查看」的入口，只有 `.exe` 被认领。
- **成因**：只登记了 `*.exe` 选择器。PE 解析器对 DLL 有效并能读出 DLL 标志，但没有视图认领该扩展名。
- **规避**：用外部 PE 查看器，或复制一份改成 `.exe` 后缀再打开。

### 30. 快捷方式编辑仅限 Windows

- **现象**：macOS 与 Linux 上快捷方式页能显示解析出的字段，但不显示编辑表单。
- **成因**：写 `.lnk` 走的是 Windows 脚本宿主的快捷方式对象，扩展不提供跨平台替代实现。
- **规避**：在 Windows 上编辑。

### 31. 只存目标 IDList 的快捷方式无法内部打开

- **现象**：打开行为设为 `internal` 时，这类快捷方式会退回交给系统，而不是打开目标。
- **成因**：文件里存的是 shell 项目列表而不是可读的绝对路径，没有可安全打开的目标。
- **规避**：走系统那条路线。

### 32. 超过 256 MB 的文件被拒绝

- **现象**：打开超过上限的快捷方式或可执行文件时，页面报出体积并拒绝解析。
- **成因**：在扩展宿主里无界解析会拖住界面。
- **规避**：换用外部的 PE 或快捷方式工具。

### 33. 快捷方式解析跨平台，打开与编辑不跨平台

- **现象**：macOS 与 Linux 上 `.lnk` 的字段可读，但系统打开路线与编辑表单不可用。
- **成因**：解析是纯字节级的、与平台无关；打开与写入是平台绑定的。
- **规避**：在这些平台上交给系统打开。

### 34. 真实文件图标只在 Windows 生效

- **现象**：macOS 与 Linux 上，`.lnk` 与 `.exe` 行显示的是图标主题里的通用图标，而不是文件自带的那一个。
- **成因**：图标取自 Windows 的 shell 关联（`ExtractAssociatedIcon`）；其它平台没有等价物，而为了画一个 16 px 图标去手写 PE 资源解码并不值得。
- **规避**：在这些平台上用图标主题；解析、打开等其余能力仍然可用。

### 35. 独立本地 Web/CLI 宿主不是 VS Code 扩展的等价替代

- **现象**：依赖 VS Code 扩展或工作台的能力，在 `wispkit open` / `wispkit web` / `wispkit serve` 页面里没有。
- **成因**：`out/wispkit.cjs` 是另一个宿主。它复用共享的 `ui/` 构造器与 `media/` bundle，但传入空的贡献列表，并且对回环 HTTP 服务说话而不是对 VS Code API。**未实现**：`markdown.api.render`、第三方 `markdown.previewScripts` / `markdown.previewStyles`、`markdown.markdownItPlugins`、drawio 就地编辑、数学公式 / 代码高亮主题、独立端 IDE 内 `vscode://file/` 链接路由（独立端链接交给系统打开器，DSH 在 IDE 内打开）、扩展贡献的命令 / 菜单。独立端/DSH Markdown 里的 Mermaid 围栏由随包 `mermaid-lib.js` 渲染、编辑器关联 / 全局只读模式、工作区占位符、图标主题、拖出到系统资源管理器、媒体「另存为」/「复制 Markdown 源码」/「在 Draw.io 打开」、XAML 另存为。独立端图片与视频右键菜单只处理复制路径 / 外部打开。
- **确实可用**（实现与证据级别见[架构](architecture.zh-CN.md)里的能力矩阵）：`markdown-it` + 共享前端的 Markdown 渲染（目录、缩放、查找、主题）、**可用的段落就地编辑**（`markdown-it` 注入 `data-line` 源映射属性；`wispkit.requestSource` 返回源码，`wispkit.save` 写回）、`mermaid-lib.js` 的 Mermaid 2D、图片、带 HTTP Range 的视频、HTML 包装页、Windows 上的 XAML（含经 `wispkit.renderXaml` 用当前编辑器文本重渲染；渲染器先查 `WISPKIT_XAML_RENDERER` 再查仓库 / cwd 路径）、只读预览、`.lnk` / `.exe` 属性页（Windows 可保存 `.lnk`，非 Windows 明确拒绝）、3D、子树文件操作（独立端已禁用自定义工具执行）、对比双栏目录 + `/api/diff`、资源树增删改移 / 导入导出 / 导入导出往返（位于 `<root>/.WispkitView/resource-tree.json`，与 VS Code 和 DSH 共享）、存储器设备列表、`/api/health`、`/api/storage`、`/api/wispkit-view`、可选 `basePath` 挂载，以及 iframe 内的 `window.__wispkitBridge` 脏状态 / 保存辅助。

### 36. 独立端安全边界：回环 + bearer token，无 TLS；HTML 仍同源宽松

- **现象 / 边界**：`wispkit web` 只绑定回环地址，且每条路由都要求会话 token；没有 TLS，也没有按用户分的账号。任何能读到打印出的 URL / token 或 `wispkit_token` cookie 的人或进程，都能以该会话身份使用服务。
- **实现里的加固**：服务端触达的每条路径都做 `realpath` 允许根校验——所有 `wispkit.subtree.fileAction` 的源与目标（`delete`、`rename`、`moveTo`、`drop`、`cut`、`copy`、`paste`、`open`、`openInSystemExplorer`）、`saveText` / `newFile` / `newFolder` 的父目录、`rename` 源、`/view`、`graph3d.refresh` 的 `filePath`、`wispkit.binary.openTarget`、`systemTerminal` 的 folder、对比的源/目标，以及 `openExternal` / `copyPathToClipboard` 的本地路径（`openExternal` 的非本地 scheme 只允许 `http(s)`、`mailto`、`tel`、`vscode`、`vscode-insiders`）。路由支持多根允许列表（`resolveAllowedPath` / `resolveAllowedParentPath`）；DSH 用宿主 `workspaceRegistry` 加 `WISPKIT_ROOTS` / `WISPKIT_ROOT` 填充，并要求每条路由经 DSH 会话鉴权、非 GET 请求额外同源校验（有 `Origin` 时其主机必须等于 `Host`；`Sec-Fetch-Site: cross-site` 拒绝）。`rename` / `newFile` / `newFolder` 的名称拒绝空、`.` / `..`、绝对路径、分隔符与 NUL。写入拒绝符号链接目标（`拒绝写入符号链接`），`newFile` / `newFolder` 拒绝已存在目标，服务保留目录 `.wispkit` 与 `.WispkitView` 不得被用户文件动作写入（`不能写入 .wispkit 保留目录`），也不得作为 `delete` / `rename` / `cut` / `copy` / `moveTo` / `drop` 的源（`不能操作 .wispkit/.WispkitView 保留目录`）。服务内部写入还经过 `safe-dir.ts`：`.WispkitView` 与 `.wispkit/xaml-render` 不得是符号链接 / junction，且 realpath 必须在允许根内（资源树读写返回 403；XAML 返回 `UnsafePath`）；XAML 临时源码在 `finally` 中删除，失败 PNG 删除，超过 6 小时的预览文件会被清理。JSON 请求体上限 **2 MiB**（超限 → HTTP 413 `请求体过大`）。Mermaid 页面标题经 `escapeHtml`、源码与文件路径经 `jsonForScript` 转义，`</script>` / `<img>` 无法逃出。**独立端 / DSH 直接拒绝子树工具请求**（见第 40 条），浏览器无法启动自定义工具。Host/Origin/Sec-Fetch-Site 校验、独立端只绑定回环、cookie/header/query token、静态资源限定 `mediaRoot` 与非 HTML 页面的严格 nonce CSP 保持有效。`tests/contract/http/security.test.ts` 的 **21** 条安全契约、`tests/contract/http/dsh-host.test.ts` 的 17 条 DSH Host 契约（加上 5 条 `.lnk` 保存用例与其余套件）覆盖这些边界。
- **未覆盖 / 残余**：独立端 HTML 视图仍刻意使用宽松 CSP、由同源提供且**没有 iframe 沙箱**——只打开可信 HTML，绝不把会话 token 暴露给不可信内容；带 token 运行的恶意 HTML 页面可以调用同源 API，所以这条信任前提是真实的，尽管服务端文件动作仍受根白名单约束、自定义工具已在独立端禁用。DSH 把 HTML 放进不带 `allow-same-origin` 的沙箱 iframe，移除了同源 API 访问但仍按宽松 CSP 运行页面自身脚本，页面仍可向 Host 请求受根约束的文件动作。内联时单个资源上限 16 MiB（超出则保留相对 URL，在沙箱内不会加载）。恶意本机进程不在这个威胁模型内。**不防御本地预置的 NTFS 硬链接**：`realpath` / `lstat` 校验会拒绝符号链接，但根内硬链接与根外文件共享同一 inode，经 `saveText`（或其它写入路径）覆盖根内名字会同时修改根外内容。远端 HTML/API 无法创建硬链接；创建硬链接需要本地文件系统写权限。该点登记为**非阻断边界**。理论上 `lstat` → 写入的 TOCTOU 竞态仍然存在（检查与写入是分开的操作；能在本地于两者之间替换路径的攻击者不在这些校验能证明的范围内）。除单测 / 契约测试（21 条安全契约 + 17 条 DSH Host 契约）与 E2E / 可见验收正常路径之外没有正式独立安全审计（headless E2E 会拒绝所有非 favicon 控制台/页面错误且本次 404 URL 列表为空；可见 DSH 56/56 通过，日志仅记录到已知上游 `open.ensure` 500，浏览器控制台错误为 0；两者都不攻击服务端）。

### 37. 独立端 XAML 依赖 Windows 且必须找到 .NET 渲染器

- **现象**：非 Windows，或相对工作目录找不到 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` 时，独立端 XAML 页面只显示源码与失败原因，没有渲染图。
- **成因**：渲染器是 framework-dependent 的 Windows .NET 可执行文件；独立端 HTTP handler 只在 `win32` 调用它。扩展侧的渲染器按进程当前工作目录查找，而不是相对全局 npm 安装前缀。
- **证据**：Windows 上经 .NET 渲染器输出 PNG 的路径已实际跑过；非 Windows / 缺渲染器的降级路径没有在非 Windows 机器上实跑（它是代码里的默认分支），降级页面至少应显示源码。

### 38. 独立端 `.lnk` 编辑只在 Windows 可用；非 Windows 返回明确错误

- **行为**：Windows 上独立端 `.lnk` 属性页会渲染可编辑表单（页面构造器在 `win32` 传 `allowEdit: true`），保存发 `wispkit.binary.save`。handler 先经读取路径的 `realpath` 根白名单解析 `.lnk`，读取并解析现有快捷方式，对提交的 `targetPath` / `arguments` / `workingDirectory` / `description` 做 `diffShortcutEdits`，只有存在改动才调用 `PowerShellShortcutWriter.rewrite`（无改动 → `info`「没有需要保存的改动。」；成功 → `ok`「已保存，属性已刷新。」）。只写回改动字段，图标、热键与未改字段保留。它复用与 VS Code 相同的应用逻辑和 writer（`composition/standalone.ts` 注入 `PowerShellShortcutWriter`；`handlers/message.ts` 通过 `saveShortcut` 处理 `wispkit.binary.save`）。
- **非 Windows**：页面不渲染编辑表单；直接发 `wispkit.binary.save` 会被拒绝并返回 `{ type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' }`。不存在跨平台快捷方式 writer。
- **证据 / 边界**：Windows 真机 smoke 把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并成功读回。`tests/unit/adapters/inbound/http/binary-save.test.ts` 新增 5 条用例：非 Windows 明确报错、根外路径被拒、坏字节解析失败、Windows 成功（writer 收到目标路径改动）、无改动返回 `info` 且不调用 writer。浏览器 E2E 未点击该表单；非 Windows 拒绝仅单测；writer 依赖 Windows 脚本宿主，未在其他 Windows 版本复跑。

### 39. 独立端资源树与存储器页面是基础级

- **现象 / 边界**：独立端存储器页面只读列出本机设备 / 挂载点（没有挂载 / 卸载 / 弹出操作）；资源树是固定列 + 浏览器 `prompt` 的页面，不是 VS Code 的 TreeView。
- **成因**：`handlers/view.ts` 渲染 `ListStorage` 输出，`handlers/resource-tree.ts` 把资源树存在 `<root>/.WispkitView/resource-tree.json`——与 VS Code、DSH 同一路径（独立端此前用 `.wispkit/resource-tree.json`）。已实现的资源树动作：`ensure`、`export`、`import`（`replace` / `merge`）、`addGroup`、`addFolder`、`rename`、`remove`、`move`、`moveUp`、`moveDown`；`GET` 返回 `{ store, nodeCount, file }`；页面带 刷新 / 对比浏览 / 打开资源树 JSON / 导出 按钮，挂载 / 文件夹行提供 浏览 / 复制路径 / 资源管理器。**未实现**：拖拽、工作区占位符、外部编辑监听、文件夹状态警告、图标主题、自定义工具；不提供存储器挂载/卸载。
- **证据**：契约测试覆盖 GET 初始状态、addGroup → rename → remove、导入导出往返与非法 JSON 拒绝（400）。强化后的浏览器 E2E 现在对 `/api/resource-tree` 断言完整 `addGroup → rename → export → import（replace）→ remove` 往返（导出必须包含改名后的组，导入必须可见，随后删除导入节点）；截图 `6-storage.png` 已更新。可见 Edge 验收（23/23）断言存储器挂载/信息子行与资源树 UI 增删往返；新增的工具栏按钮与逐行动作未在可见验收里逐项点击。

### 40. 独立端子树与对比是精简版；自定义工具执行已禁用

- **现象 / 边界**：子树列固定为名称 / 大小 / 类型 / 修改时间；对比打开双栏目录视图，左栏是 URL 传入的目录，右栏是白名单允许根 `realRoot`（第四轮修正；原用户主目录在白名单外会被拒）。独立端完全不提供自定义工具执行。
- **自定义工具已禁用**：`wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`。独立端 / DSH 不读取 tools 配置（不支持 `.wispkit/tools.json`）、不展开 `${path}` / `${folder}` 模板、不启动任何工具进程。没有浏览器端工具 UI；自定义工具仍是 VS Code 专属能力，在 VS Code 中通过 `wispkit.subtree.tools` 配置。两个宿主仍支持子树文件 CRUD、系统终端与系统打开，但 VS Code 的终端执行模式（`silent` / `currentTerminal` / `newTerminal`）不适用。20 条安全契约中有一条在根内写入 `tools.json` 并发送 `label`/`command` 请求：仍被拒绝且不执行。
- **文件操作与对比**：所有 `wispkit.subtree.fileAction` 的源/目标路径都经 `realpath` + 根校验；rename/new 名称拒绝分隔符 / `..` / 绝对路径 / NUL；写入拒绝符号链接目标；服务保留目录 `.wispkit` 与 `.WispkitView` 内目标被用户文件动作拒绝（`不能写入 .wispkit 保留目录`），服务内部目录也拒绝符号链接 / junction 逃逸（`safe-dir.ts`）；`newFile` / `newFolder` 拒绝覆盖已存在目标；`systemTerminal` 的 folder 也校验根。对比仍使用共享排序 / 文件操作与 `GET /api/diff?left=&right=`（unified diff，3 行上下文，契约测试覆盖）；对比右栏默认是允许根 `realRoot`，`navigate/up/refresh` 已实现并只允许根内路径（第四轮）；没有 VS Code diff 编辑器。系统终端消息存在，但从独立端 UI 真正拉起系统终端未经浏览器 E2E 实测。

### 41. DSH 插件对等之后：DSH 宿主仍做不到的事

- **现在注册了什么**：DSH 不再只有 3D。Client 通过 `registerEditableDocument` 注册 13 个可编辑文档 provider：11 个格式自动——`wispkit.treemd`, `wispkit.drawcode`, `wispkit.flowscope`, `wispkit.markdown`（`.md`/`.markdown`）、`wispkit.mermaid`（`.mmd`/`.mermaid`）、`wispkit.image`、`wispkit.video`、`wispkit.html`（不带 `allow-same-origin` 的沙箱 iframe）、`wispkit.xaml`、`wispkit.shellLink`（`.lnk`）、`wispkit.executable`（`.exe`）——加 `wispkit.readonlyAuto`（`auto: true`、优先级 50；仅在 `wispkit.toggleReadOnly` 打开会话级全局只读开关后匹配非格式文件，默认关闭）与仅显式打开的 `wispkit.text`（`auto: false`），因此默认不会自动接管 `note.txt`。可编辑注册经 `registerEditableDocument` + `openDocument` + `openTextDocument` 能力探测；原版 `dsh-ide-code` 仍保留 4 个工具、面板与 3D/`.lnk`/`.exe` 菜单。工具：`wispkit.convert`, `wispkit.graph3d`、`wispkit.subtree`、`wispkit.compare`。侧栏面板 `wispkit.panel`（`Wispkit 资源管理`，标签页 `自定义资源管理` / `存储器`，纯图标工具栏 + 悬浮提示、树条目全路径 tooltip、两列存储器卡片、根外挂载操作禁用并提示），头部齿轮/`wispkit.settings.open` 打开面板内 `Wispkit 设置` 模态框（localStorage 持久化 `{ openLinksInIde: true, mermaidTheme, confirmDelete }`；全局只读开关；允许根列表），Markdown/HTML 相对链接与 `vscode://file/...` 默认经 `wispkit.resolveLink` + `openDocument(path, { line, column })` 在 DSH IDE 内打开（关闭设置后回落系统默认程序）；Markdown Mermaid 围栏随包渲染，页面跟随 DSH 主题/语言并铺满高度，系统终端经共享 `launchSystemTerminal` 适配器启动。其余面板与菜单：`explorerEntry` / `explorerBlank` / `tab` 菜单与对齐的命令（`wispkit.openWith`、`wispkit.reopenAsText`、`wispkit.openReadonly`、`wispkit.openGraph3d`/`wispkit.graph3d.open`、`wispkit.resourceTree.*`、`wispkit.storage.refresh`、二进制 id）。Host 把共享独立端 HTTP 路由挂载到 `/wispkit`（要求 DSH 会话鉴权；非 GET 请求还要求同源 `Origin` = `Host`，`Sec-Fetch-Site: cross-site` 拒绝），因此现在会写盘（保存、资源树 CRUD），不再是只读。
- **对 fork 的依赖**：可编辑文档依赖我们的 `dsh-ide-code` fork（`feat/extension-api`）：`registerEditableDocument` 可选 `auto`（`listEditableDocuments` 摘要包含它）、`openDocument(path, { providerId })`、`openTextDocument(path, { line?, column? })`（`Promise<boolean>`；把干净的可编辑标签转为普通文本标签，可编辑标签有未保存修改时返回 `false`，传入 `line`/`column` 时定位到对应行）。没有这些新增能力的原版 `dsh-ide-code` 会经能力探测跳过可编辑 provider / 命令 / 菜单，无法默认用 Wispkit 打开文件；4 个工具、资源管理面板与 3D/`.lnk`/`.exe` 菜单仍会注册。
- **DSH 里的剩余限制**：
  - HTML 沙箱不带 `allow-same-origin`：页面可按宽松 CSP 运行自身脚本，但同源 API、cookie 与 localStorage 不可用；`<head>` 注入的链接脚本把点击通过 postMessage 交给 DSH Client，按链接设置走 IDE 内打开或系统默认程序；外部 http(s) 资源保持外链。
  - 可编辑文档没有自动保存、草稿/会话恢复、LSP/AI 集成或外部变更重载；`openTextDocument` 对脏的可编辑标签返回 `false`（不静默丢改动，但保存/放弃前无法切到文本编辑器）。
  - Markdown 预览没有第三方预览脚本 / 样式、drawio 就地编辑、数学公式或代码高亮主题（与独立端范围一致）；Mermaid 围栏使用随包 Mermaid 库渲染（不是扩展贡献脚本）。
  - 资源管理没有工作区占位符、文件夹状态警告（缺失 / 非文件夹 / 断链）、外部编辑监听，也不支持从 DSH 资源管理器拖入；支持内部拖拽与资源管理器菜单「添加到自定义资源管理」。存储器标签页列出设备与挂载行动作（浏览 / 复制 / 系统资源管理器 / 终端），但没有 OS 挂载 / 卸载 / 弹出。
  - 没有自定义工具（独立端 / DSH 直接拒绝，仅 VS Code 支持）、没有 VS Code 集成终端、编辑器标题 / 行内图标、在 VS Code 中打开或完整 VS Code 设置 UI（Wispkit 提供设置模态框与常用选项），也没有扩展贡献的命令 / 菜单。
  - Electron 原生快捷键仍未实测（Web 形态没有 Electron 宿主）；插件不持久化工具/面板/已开标签状态，重载 DSH 后需重新打开页面。
- **路径边界**：允许根为 DSH 宿主 `workspaceRegistry` 的工作区路径（旧 `path` 或 DSH 0.4 `defaultEnvironmentId` → `environments` 目录资源）加 `WISPKIT_ROOTS` / `WISPKIT_ROOT`（分号分隔）；二者都没有时回退到插件自带的 `demo/`。每个路径都按完整多根列表做 `realpath` 校验；写操作拒绝符号链接并保留 `.wispkit` 与 `.WispkitView`；服务内部目录（`.WispkitView`、`.wispkit/xaml-render`）另外拒绝符号链接 / junction 目录与文件。资源树状态位于 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code 和独立端共享。

### 42. DSH 插件验证：对等轮的可见验收

- **已验证（2026-12-28 对等轮）**：`tests/dsh/selftest.mjs` **24/24**；`tools/acceptance/dsh-visible.mjs` 在隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge + UIA 下 **56/56 步**。56 步覆盖：隔离 profile 安装 + bundle 声明；`apiVersion=2`；8 个格式自动 + 1 个全局只读兜底 + 1 个显式 provider 注册；3 个工具；`Wispkit 资源管理` 面板（两个标签页）；已注册命令与右键/标签菜单；真实 UI 进入 IDE；默认打开 `demo.md`（markdown）、`demo.mmd`（mermaid）、`pic.svg`（image）、`page.html`（html）、`view.xaml`（xaml）、`sample.mp4`（video）、`demo.lnk`（shellLink）、`demo.exe`（executable）；`note.txt` **不**被 Wispkit 自动接管；面板存在（旧的仅 3D 面板已移除）；面板标题 + 标签页；真实点击「新建虚拟组」+ 删除确认；资源管理器文件夹菜单（展示 / 浏览子树 / 添加到自定义资源管理）；添加文件夹后树中出现 `docs`；资源树 JSON 写入 `<workspace>/.WispkitView/resource-tree.json`；存储器标签页经真实 PowerShell 枚举本机设备；资源管理器文件菜单项；从菜单打开 3D 工具并渲染 6 节点 canvas；从文件夹菜单打开子树并看到真实行；从面板打开对比双栏；标签右键菜单；「用 DSH 文本编辑器打开」关闭可编辑文档并回落到 DSH 文本编辑器（只剩 1 个 `demo.md` 标签）；「用 Wispkit 打开」重新接管标签；Markdown 段落编辑经 DSH Host 桥写盘；`Ctrl+Shift+P` 命令面板列出 Wispkit 命令并执行打开工具；刷新后 `ideCode` 仍在且无残留工具标签；Windows UIA 能看到可见 Edge 窗口及后代节点。证据：`tests/artifacts/acceptance/real-host/dsh-visible/`（`summary.json` 56 步 / 56 通过、截图、`uia-window.json`）。运行日志仅记录到已知上游 `/ide-code/api/open.ensure` 500；所有步骤通过，浏览器控制台错误为 0。
- **历史证据**：`tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` **16/16** 与 `editable-summary.json` **16/16**（上游可编辑文档探针）属于上一轮与 `dsh-ide-code`；旧自检 23/23 与 v1 `legacy-verify`（10 步、9 ok、1 步「复用同一工具标签」失败）是已被取代的历史记录。这些目录已 gitignore，但磁盘保留。
- **仍未验证 / 未自动化**：Electron 原生快捷键（Web 形态没有 Electron 宿主）、在隔离 profile 之外安装插件、其它 DSH 版本 / 桌面壳；上游 `open.ensure` 500 是外部观察，不是 Wispkit 缺陷。独立端页面的新存储器工具栏按钮与逐行资源动作未被 23/23 可见验收脚本逐项点击。

## 二、未验证项

以下条目仍未被对应真实宿主证据完全覆盖；第四轮最终布局验收已关闭第 24、27、29 条的主要部分（见各项说明与[构建与验证](build-and-verify.zh-CN.md)）。没有证据的内容不代表不能工作。

| # | 未验证项 | 为什么值得怀疑 | 怎么验证 |
|---|---|---|---|
| 1 | **像素级观感** | 多次改动只验证了"解析出的 SVG/规则值正确"，没有做渲染截图对比 | 打开实际文件目视比对 |
| 2 | **真实引擎上的段落边界** | 段落编辑靠 `data-line`（段落首行）推断结束行（下一个块的起始行减一），嵌套结构（列表项、引用块、代码块内部）边界可能不精确 | 在含嵌套列表/引用/代码块的文档里逐段点开编辑，看切出的源码是否完整 |
| 3 | **`workspace.fs` 写操作全链** | 重命名冲突文案、`useTrash` 不可用时的回落、目录递归复制、只读文件系统的错误路径 —— 都只有单元测试，没有真机点过 | 在真实工作区里逐个操作并观察提示 |
| 4 | **扩展贡献的 `explorer/context` 命令实际执行** | 自动收集命令 id 是可靠的，但"执行时参数类型是否匹配"没逐个试过 | 选中文件后逐个点扩展命令 |
| 5 | **`package.nls.json` 真机读取** | 命令标题与配置描述的本地化是否被 VS Code 正确读取 | 在非英文界面下看命令面板与设置页 |
| 6 | **只读模式标签替换的时序** | "先原生打开、再替换" 在慢磁盘/大文件/`preview` 标签上的表现 | 在 `workbench.editor.enablePreview` 开/关两种状态下各试一次 |
| 7 | **超大目录的懒加载表现** | 单层上万条目、深层嵌套、网络路径下的读取与渲染 | 在 node_modules 或大目录上打开子树面板 |
| 8 | **图标主题的语言桥覆盖率** | 349 条「扩展名 → 语言 id」来自各扩展的 `contributes.languages`，未与 VS Code 内置完整语言表逐条比对；未覆盖的扩展名会回退到 `file` 图标 | 换几个主题、看不同扩展名文件是否都正确 |
| 9 | **3D 超大图性能** | 单测只覆盖 600 节点截断与布局确定性；力导向是 O(n²)，每个节点一张 Canvas 纹理、每条边一节 TubeGeometry，真机样本只有 3–8 个节点 | 拿 200 个图元素 / 单图 600 节点的 Markdown，记录打开、布局、旋转时的耗时与内存 |
| 10 | **非 ASCII 树 / flowchart / sequence 图种在真机 3D 中的视觉正确性** | 12 类 Mermaid 解析与布局只有单测；1/2 真机验收只看了 ASCII 树、flowchart、sequence | 在真机 3D 面板逐个打开 class / state / er / mindmap / gitGraph / journey / gantt / timeline / pie / quadrant 与通用兜底图，检查节点与连线是否可读 |
| 11 | **3D 合并视图在复杂分组 / 大量边下的可读性** | 合并逻辑有单测，但没有在真机上评估分组重映射、边交叉与文字遮挡 | 准备两个各含 50+ 节点、同名节点与分组较多的大图，合并后目视检查 |
| 12 | **多根工作区的真机行为** — ✅ 已验证（2026-10-26，VS Code 1.137.0，Windows 11） | 已用两根工作区验证：默认存储与 `${workspaceFolder}` 落在第一个根；`${workspaceFolder:ws-b}` / `${workspaceFolder:1}` 解析到第二个根；名称 / 序号不存在时显示「⚠ 路径无法解析」并有 tooltip 与点击警告；资源管理器右键添加第二个根的文件夹保存为占位符；移除第一个根后默认存储切到新的第一个根（旧文件不动），`${workspaceFolder}` 重新指向新首根，序号占位符失效，无崩溃。证据：`tests/artifacts/e2e-resource-tree-multiroot/probe-multiroot*.mjs` 与截图 `mr-01…mr-14` | 已关闭，无需再验证 |
| 13 | **远程 / 虚拟文件系统上的原子 rename** | `workspace.fs.rename(overwrite)` 在部分 provider 上可能不支持；当前策略是「失败即报错、旧文件不动」，没有 copy+fsync 降级。**本机检查（2026-10-26，VS Code 1.137.0）**：Remote-SSH 扩展未安装且没有可用 SSH 主机、WSL 可选功能已禁用、Docker / Dev Containers 未安装、Remote Tunnels 无账号，四种 provider 均不可用。仅在 SMB 回环共享（`\\localhost\ShareData` → `Z:`，仍是 `file` provider）上验证：`rename(overwrite:true)` 可用，`overwrite:false` 抛 `FileExists`；1500 节点 / 161 KB 写入约 24–30 ms，写入期间可见同目录 `.tmp-*`、结束后无残留；外部进程锁住目标时写入以 `EBUSY ... unlink '<target>'` 失败，旧文件字节不变、临时文件被清理，解锁后同一命令成功。**SSH / WSL / Containers / Tunnels 与跨主机 / 非 Windows 文件系统仍未验证** | 在 SSH / WSL / Remote Containers 里编辑并保存资源树，观察是否报错 |
| 14 | **网络盘 / 超大树上的 stat 性能** | 每行同步 `fs.statSync` 已移除，本地 2000 节点 / 1000 子目录基准通过（见第 23 条）；但网络共享、高延迟与各 provider 的 `workspace.fs` 实现仍未测，外部变化也可能延迟到 30s TTL 后才显示 | 把资源树指向网络共享或含数千子目录的目录，记录首次展开 / 刷新耗时与界面是否卡顿 |
| 15 | **外部并发编辑的冲突时序** — ✅ 已验证（2026-10-26，VS Code 1.137.0，Windows 11） | 用真实 VS Code 文本编辑器缓冲区 + 外部写入构造：外部未保存 + 扩展写入 → 外部保存 → 刷新后扩展写入丢失（VS Code 先要求 Overwrite / Compare）；扩展写入 → 外部覆盖 → 刷新读到外部版本；非法 JSON + 刷新保留当前树、不动文件、不崩溃；两次写入之间强杀扩展宿主，文件完整且无 `.tmp-*`。已加入写前规范化比较 + 非模态「覆盖 / 取消」警告：取消时两边都不变，覆盖后仍是最后写入者获胜，且检查存在 TOCTOU 窗口。证据：`tests/artifacts/e2e-resource-tree-concurrency/probe-concurrency.mjs`（17/17）、截图 `cc-01…cc-11` | 已关闭——剩余的「写入过程中强杀」窗口记录在第 23 条 |
| 16 | **符号链接 / 无权限路径的展示** — ✅ 已验证（2026-10-26，VS Code 1.137.0，Windows 11） | 已构造目录软链、文件软链、断链（目录 / 文件）、只读目录与 ACL 拒绝读取的目录：目录软链按目录处理、文件软链显示「⚠ 不是文件夹」、断链修复后显示「⚠ 链接已断开」且点击提示明确；只读目录无变化；ACL 拒绝读取的目录在本地 NTFS 上 stat 仍成功，资源树按普通目录显示（不与「不存在」混淆，但也不预警），本机因 Administrator + `SeBackupPrivilege` 无法复现 EACCES。证据：`tests/artifacts/e2e-resource-tree-symlink/probe-symlink-{before,after}.mjs` 与 `sym-*.png` | 已关闭，无需再验证 |
| 17 | **快捷方式与可执行文件属性页在真实 VS Code 窗口里的表现** | 解析、打开策略、编辑回写与 PE 读取都有单元用例，但没有在运行中的窗口里打开过页面；可编辑路线会调用 Windows 脚本宿主，任何单元测试都执行不到那一段 | 在真机里打开一个真实 `.lnk` 与一个真实 `.exe`，改一个字段保存后重新打开快捷方式，确认改动落地且图标与热键仍然保留 |
| 18 | **子树二级菜单与系统终端启动在真实 VS Code 窗口里的表现** | 两级菜单的渲染与 `wispkit.subtree.systemTerminal` 契约都有单元用例，但既没在运行中的产品里展开过子菜单，也没见过真正弹出的终端窗口 | 在子树面板里右键一个文件夹，展开「系统终端打开」选 cmd，确认窗口开在该文件夹；再对一个文件重复一次，确认落在文件自己的文件夹 |
| 19 | **页面在真实机器上的界面语言** | 词表、回退、注入每张页面与覆盖率检查都有单元用例，但没有任何页面在运行中的窗口里以非英语显示语言打开过；西班牙文词表是为本仓库写的，未经母语者校对；页面只在窗口重载之后才跟随宿主的显示语言，因为语言是在激活时读取的 | 把显示语言设为简体中文、再设为西班牙文，各重载一次，走过子树面板、对比视图、3D 面板与快捷方式属性页；确认没有标签是裸键、没有工具栏停在英文；第 5 条覆盖同一缺口的清单面那一半 |
| 20 | **新增的四条子树命令与「移动到…」在真实窗口里的表现** | 宿主实现契约（`createTerminal`、`openFolder` 的 `forceNewWindow`、shell 启动器、`rename` 失败退化到复制 + 删除）有源码契约用例，但**没有一条**在运行中的窗口里点过：终端窗口是否真的落在目标目录、shell 启动器是否真的拉起资源管理器、跨卷移动是否真的走退化路径，都只有实现层面的依据。**其中两条已经不再是猜测**：`env.openExternal(目录 URI)` 在真机上确实失败，报「系统找不到指定的文件 (0x2)」，所以现在改用 `Start-Process`；而 `Start-Process` 这条链路已用编译产物在命令行环境实测拉起过真实的 `notepad.exe`（此前多加了一层 `detached: true`，一个进程都起不来，去掉后正常），所以「启动器能拉起程序」已获证实，缺的只是「在运行中的窗口里点一下」这一环 | 在子树面板里对一个文件夹依次执行「在内置终端打开」「在 VS Code 中打开」「在系统资源管理器中打开」；再选一个文件执行一次，确认落点是它所在的目录；最后把该文件从 C: 拖到 D: 盘某目录，确认移动成功且源文件消失 |
| 21 | **对比视图的「读取超时」兜底** | 15 秒 watchdog 的逻辑有单元用例，但触发它的真实场景（宿主不回包）没有被复现过 —— 也就是说**不知道实际卡住时到底是不是这条路径**，只知道现在不会再无限等待 | 在对比视图里展开一个会用 `EACCES` 拒绝读取的目录（见第 16 条的方法构造），观察是立刻给出「无法访问」还是 15 秒后给出「读取超时」 |
| 22 | **shell 启动器在 macOS / Linux 上的行为** | 「在系统资源管理器中打开」与「用默认应用打开」在 Windows 上走 `Start-Process`（ShellExecute 的薄封装）；macOS 走 `open`、Linux 走 `xdg-open`。这两条分支只有代码路径，没有任何真机证据 —— 尤其是 Linux 上 `xdg-open` 缺失时是否会给出可读的错误 | 在 macOS 与 Linux 上各点一次这两个命令，确认拉起了对应窗口而不是静默无事 |
| 23 | **`.lnk` / `.exe` 改成 `default` 编辑器之后的双击行为** | `priority` 从 `option` 改成 `default` 之后，双击 `.lnk` / `.exe` 应当直接进 Wispkit 的属性页。但改之前双击 `.lnk` 是**运行它**，这是一次行为变更，没有在任何真实窗口里确认过；也没有确认用户已有的 `workbench.editorAssociations` 会如期覆盖这个默认值 | 在一个真实工作区里双击一个 `.lnk`，确认进属性页而不是运行目标；再在设置里为 `*.lnk` 指定文本编辑器，确认用户设置优先 |
| 24 | **重构后的扩展在真实 VS Code 宿主里的激活与视图** — ✅ 已验证（第四轮，2026-12-26） | 第四轮用 `tools/acceptance/vscode-gui.mjs` 在 VS Code **1.151.1、1.137.0、1.71.2**（Windows）真实 GUI 中安装 `dist/wispkit-0.2.20.vsix`，各 **21/21 步**：激活扩展、9 个自定义编辑器（markdown/mermaid/image/video/html/xaml/shellLink/executable/text）全部打开并渲染、2 个视图（资源树/存储器）、`wispkit.subtree.open`、只读模式写 `workbench.editorAssociations` 且重载后原生 `vscode.open` 被 `wispkit.text` 拦截；每版 13 张截图在 `tests/artifacts/acceptance/real-host/vscode-*`。其中 1.151.1 / 1.137.0 有 CDP iframe DOM 文本与 UIA 内容节点；1.71.2 用 raw CDP 截图 + 主框架 DOM（无 iframe 帧，UIA 只暴露窗口级节点），且其 Mermaid 2D 因缺内置预览扩展按设计降级为源码 | 已关闭「9 编辑器 + 2 视图真机打开」；第 17–23 条的深度交互（编辑保存、drawio、拖拽、系统终端等）仍需逐项真机验证 |
| 25 | **Linux / macOS 真机适配器与独立端兼容性** | 存储探测（Windows/Darwin/Linux）、系统打开、终端启动与路径语义只在 Windows 上由注入 IO / 契约测试驱动；本轮没有在 Linux 或 macOS 宿主上运行；非 Windows 的独立端 XAML 降级与 `.lnk` 系统打开也未实测 | 在 macOS 与 Linux 上跑单测 / 契约套件并做一次独立端 `wispkit web` 冒烟；检查 XAML 源码降级与存储器挂载列表 |
| 26 | **主类型检查中的测试类型** — ✅ 已验证（2026-12-26） | 测试夹具的历史严格类型错误（fake `vscode` 对象等，Phase B 快照时 363 个）已在未放宽 strict 的前提下修到 0。`npm run typecheck` 现在是 `tsc --noEmit && tsc -p tsconfig.tests.json`；本轮两段与独立的 `npm run typecheck:tests` 都退出 0。测试类型不再是未验证的旁路 | 已关闭——复跑 `npm run typecheck` 与 `npm run typecheck:tests`，两者均须退出 0 |
| 27 | **11 个 E2E 阶段之外的独立端浏览器交互** — ✅ 部分已覆盖（第四轮可见 Edge 验收） | 除 11 阶段 headless E2E 外，`tools/acceptance/standalone-visible.mjs` 在**可见系统 Edge** 跑通 23/23：video 元数据 + Range 206 + 静音播放、HTML 内联脚本、XAML 渲染 PNG、`.lnk` 表单渲染与真实点击保存落盘、`.exe` 只读属性、子树真实行 + 刷新、存储器设备与挂载/信息子行、资源树 UI 往返、对比双栏 + 输入路径跳转、鉴权拒绝、UIA Edge 窗口、控制台/404 卫生；期间发现并修复 4 个独立端缺陷（见内部记录 §6.8）。对等轮未改该脚本；新增的存储器 / 资源树工具栏按钮与逐行动作未被它逐项点击 | 仍缺：系统终端实际启动点击、拖放、XAML 非 Windows 降级、极端大文件；证据见 `tests/artifacts/acceptance/real-host/standalone-visible/`（14 张截图 + `summary.json`）。视觉复核另见：`.lnk` 保存后顶部字段需刷新页面才更新；左根等于允许根时对比两栏目录相同 |
| 28 | **独立端 CLI 的干净机器 / 全局安装** — ✅ 已验证（第五轮 CLI 发行包） | 新增 `packages/wispkit-cli/` 发行壳与 `dist/wispkit-cli-0.2.20.tgz`（28 文件，`wispkit.cjs` + `web/` 自包含布局）；`tools/acceptance/check-cli-install.mjs` 在仓库外的临时 npm 前缀执行 `npm install -g`，随后运行 `--version` / `--help` 与 `wispkit web`（首页 200、无 token 403）。**仍未验证**：npm registry 发布、无 Node 运行时环境、Linux/macOS 真机、`npm link` | 按 `docs/installation` 在另一台干净 Windows/Linux/macOS 机器上安装 CLI tarball 复验 |
| 29 | **DSH 插件未自动化的手势** — ✅ 部分已覆盖（对等轮可见 DSH 验收） | `tools/acceptance/dsh-visible.mjs` 在隔离 `DSH_HOME` + 临时 `USERPROFILE` + 可见 Edge 跑通 **56/56**：真实 UI 进入 IDE；10 个 provider 默认打开格式且 `note.txt` 不被劫持；资源管理 CRUD / 资源管理器添加 / 存储器标签页；3D / 子树 / 对比工具；资源管理器与标签右键菜单；先切文本再用 Wispkit 打开；Markdown 编辑经宿主桥保存；命令面板；刷新；UIA 读到窗口及后代节点。运行日志仅记录到已知上游 `/ide-code/api/open.ensure` 500，浏览器控制台错误为 0，所有步骤通过 | 仍缺：Electron 原生快捷键（Web 形态没有 Electron 宿主）、隔离 profile 之外安装、其它 DSH 版本 / 桌面壳；证据见 `tests/artifacts/acceptance/real-host/dsh-visible/`（`summary.json`、截图、`uia-window.json`） |

> 第 13 条本机检查于 2026-10-26 完成，探针与截图位于 `tests/artifacts/e2e-resource-tree-remote/`（`probe-remote.mjs`、`probe-ui-only.mjs`、`rem-01…rem-03`）。本机没有四类命名 provider，因此该条**保持未验证**，只取得 SMB 回环共享上的 `file` provider 证据；共享与 VS Code 在同一台 Windows 上，不能代表跨主机 / Linux 文件系统。顺带观测：锁住目标文件时，`workspace.fs.rename(overwrite:true)` 的失败信息为 `EBUSY ... unlink '<target>'`，即该路径会对目标执行 unlink；若 unlink 成功而后续 rename 失败（如进程被强杀），旧文件可能已消失、只剩 `.tmp-*`。现有实现没有 copy+fsync 降级。

> 第 9 条在本次文档梳理中关闭：三语链接与锚点已由 `node tools/docs-check.mjs` 自动检查，**0 问题**才算通过。

> 第 12 条于 2026-10-26 关闭：多根行为已完成真机验证（探针与截图位于 `tests/artifacts/e2e-resource-tree-multiroot/`）；保留该行只为不打乱后续条目的编号。

> **3D 面板已完成的真机验证**：入口（右键 / 命令面板）、重复打开只 reveal、标题计数、左右下拉与 15%–85% 分栏、合并 / `Esc`、间隔滑杆、刷新、重置视角、左键旋转 / 右键平移 / 滚轮缩放、窗口自适应，以及打包 VSIX 复验，均在 VS Code 1.137.0 上通过（探针位于 `tests/artifacts/e2e-graph3d/`，2026-10-26）。上表只列仍未验证的部分。

## 三、这份清单怎么用

- **依赖某个行为之前**，先在本篇确认它不在「未验证」里。
- **报告 bug 时**，如果落在上表任一项，说明可能是已知盲区而不是新问题。
- 本文档只列"当前做不到/没验证"，不列"计划做" —— 计划在看板或提交记录里。
