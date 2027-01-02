# wispkit-dsh

Wispkit 的 DSH 插件：通过 `dsh-ide-code` 的 `ideCode` 服务（apiVersion 2）把 Wispkit 的主要能力接到 DSH IDE，同时复用独立本地 Web / CLI 的视图页面与 HTTP 路由。

## 功能

- **默认用 Wispkit 打开**：通过 `registerEditableDocument` 注册 11 个格式默认接管 provider、1 个只读模式自动 provider 与 1 个显式只读 provider：
  - `wispkit.treemd`（`.tree.md` 优先于 `.md`；树形编辑、校验、版本冲突检查，也可选「用 Markdown 预览」）
  - `wispkit.drawcode`（`.dll/.so/.out/.a/.o`，程序集分析与图表导出）
  - `wispkit.flowscope`（`.csv/.tsv/.parquet/.mat/.mf4`，当前数据集的绘图、筛选、统计与导出）
  - `wispkit.markdown`（`.md/.markdown`）
  - `wispkit.mermaid`（`.mmd/.mermaid`）
  - `wispkit.image`（png/jpg/gif/webp/svg/avif/heic/tiff 等）
  - `wispkit.video`（mp4/webm/mov/mkv 等）
  - `wispkit.html`（`.html/.htm`，沙箱 iframe 隔离，不带 same-origin）
  - `wispkit.xaml`（`.xaml`，源码 + Windows .NET 渲染，缺渲染器时源码降级）
  - `wispkit.shellLink`（`.lnk` 属性页与 Windows 编辑）
  - `wispkit.executable`（`.exe` PE 属性页）
  - `wispkit.readonlyAuto`（`auto:true`，仅当 `wispkit.toggleReadOnly` 开启全局只读模式时匹配非 Wispkit 格式）
  - `wispkit.text`（`auto:false`，仅通过命令/菜单显式打开只读预览）
- **侧栏「Wispkit 资源管理」面板**（工具栏默认纯图标 + tooltip，树条目名称完整显示、全路径作为 tooltip）：`自定义资源管理`（虚拟组/文件夹、添加/改名/移动/上移/下移/删除、内部拖拽、导入/导出、打开 JSON、对比浏览、系统资源管理器/系统终端/复制路径、从 DSH 资源管理器右键添加文件夹）与 `存储器`（本机磁盘/分区/挂载点枚举；两列卡片布局，根外挂载按钮禁用并给出提示，操作结果有内联通知）。资源树默认持久化到工作区 `.WispkitView/resource-tree.json`，与 VS Code 共享。
- **资源管理面板内的「Wispkit 设置」模态框**（资源管理头部齿轮按钮 / 命令 `wispkit.settings.open`）：不再占用活动栏独立面板；「在 IDE 内打开链接」默认开启（持久化到浏览器 localStorage），另有 Mermaid 图表主题、删除节点前确认、全局只读模式、允许根目录与插件信息；底层 `wispkit.resolveLink` + `openDocument(path,{line,column})` 让 Markdown/HTML 相对链接与 `vscode://file/...` 在当前 IDE 内打开并定位行。
- **主题 / 语言 / Mermaid**：页面 URL 携带 `theme` 与 `lang`，跟随 DSH 主题与 locale（中文界面），文档/工具/面板 iframe 铺满宿主高度；独立端/DSH Markdown 用随包 `mermaid-lib.js` 渲染 Mermaid 围栏；`/view` 错误返回主题化 HTML 说明页。
- **工具页**：`wispkit.graph3d`（3D 图）、`wispkit.subtree`（目录树与文件操作）、`wispkit.compare`（双栏目录对比）、`wispkit.convert`（转换与生成）。右键单个文档、源码或文件夹，选「转换与生成…」直接带入路径；支持 mdbook 单文件转换、文件夹批量或合订，以及 Drawcode 源码出图。转换读取磁盘版本，先保存编辑。
- **右键/标签菜单与命令**：文件树条目/空白/标签三处菜单；对齐 VS Code 的命令 id（`wispkit.openWith`、`wispkit.graph3d.open`、`wispkit.reopenAsText`、`wispkit.openReadonly`、`wispkit.resourceTree.*`、`wispkit.storage.refresh`、`wispkit.shellLink.*`、`wispkit.executable.*` 等；节点级资源树命令需先在树中选中节点或按提示打开弹窗）；支持「用 DSH 文本编辑器打开」回落与「用 Wispkit 打开」显式接管；无 `.WispkitView/Wispkit.json` 的文件夹点击「展示（.WispkitView）」会在面板给出明确提示。

## 目录

```text
src/adapters/inbound/dsh/
  index.js                  Host 入口（复制到 out/dsh-plugin/index.js）
  host/main.ts              Host 核心：把独立 Web HTTP 路由挂到 DSH webServer 的 /wispkit
  client/index.js           Client 源码（构建为 out/dsh-plugin/client.js）
packages/wispkit-dsh/       package.json / cordis.patch.yml / build.mjs / README
out/dsh-plugin/             staging（ignored，可直接 npm pack）
  index.js / host/core.js / host/pure.js / client.js / media/* / integrations/* / demo/* / xaml-render/* / package.json / cordis.patch.yml / README.md
dist/wispkit-dsh-0.1.0.tgz  发布包（ignored）
tests/dsh/selftest.mjs      插件产物自检
tools/acceptance/dsh-visible.mjs  隔离 DSH_HOME + 可见 Edge 的真实验收
```

## 构建

从 Wispkit 仓库根目录执行；完整构建需 Git、Node 24.24.0、npm、pnpm 12.4.1、.NET 10 SDK。

```powershell
npm ci
npm run setup:integrations
npm run compile          # tsc -> out/node、esbuild -> out/web + Node bundle、staging -> out/dsh-plugin
npm run test:integrations
npm run test:dsh
npm run package:dsh      # 重新 staging -> dist/wispkit-dsh-0.1.0.tgz
```

## 依赖

- DSH `0.3.0-rc.5` 或兼容版本。
- `dsh-ide-code`（`feat/extension-api` 分支，需包含 apiVersion 2 的 `auto`、`openDocument(path,{providerId,line?,column?})`、`openTextDocument(path,{line?,column?})` 与工具 `theme` 扩展）。切标签保留会话依赖 `keepAlive`，生成后刷新文件树依赖 `refreshExplorer`；不等于重启后恢复草稿。旧 IDE 缺少所需 API 时部分注册可能跳过。
- Drawcode 读取 PE/CLI 需 .NET 10 或更高运行时。FlowScope 完整版依赖与 DSH Host 平台匹配的 DuckDB 原生库；不匹配则仅能分析小型 UTF-8 CSV/TSV。MAT v5 需 Python、NumPy 和 SciPy。
- Host 运行时无需额外 npm 依赖：Host 核心用 esbuild 打进 `host/core.js`（包含 markdown-it、diff 等独立 Web 复用逻辑）。

## 允许根与安全

- Host 入口把独立 Web 的 HTTP 路由（`/view`、`/file`、`/dir/`、`/assets/`、`/api/message`、`/api/tree`、`/api/diff`、`/api/resource-tree`、`/api/storage`、`/api/wispkit-view`、`/api/health`）挂载在 DSH webServer 的 `/wispkit` 前缀下，复用 DSH 会话鉴权（required）。
- 写请求额外做同源校验（`Origin` 与 `Host` 一致、拒绝 `Sec-Fetch-Site: cross-site`）。
- 允许根：DSH `workspaceRegistry` 列出的工作区（兼容旧 `path` 与 DSH 0.4 `defaultEnvironmentId` → `environments` 目录资源）+ `WISPKIT_ROOTS`（`WISPKIT_ROOT` 回退，分号分隔）；都没有时回退到插件自带 `demo/`。所有文件路径在 realpath 后必须落在允许根集合内。
- 写操作拒绝符号链接目标；`.wispkit`（渲染临时目录）与 `.WispkitView`（资源树 JSON）为用户文件动作保留目录。服务内部读写 `.WispkitView` / `.wispkit/xaml-render` 也经 `safe-dir.ts` 拒绝符号链接 / junction 逃逸（403 / `UnsafePath`）；XAML 临时源码在 `finally` 中删除、失败 PNG 删除、超过 6 小时的预览清理。
- 静态资源仅从插件 `media/` 目录按文件名提供；HTML 页面在 DSH 中以不带 `allow-same-origin` 的沙箱 iframe 渲染，避免不可信 HTML 接触 DSH 宿主页面；仍建议只打开可信 HTML。
- 资源树默认保存在 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code 扩展共享同一文件。

## 限制

- DSH `ideCode` 的 editableDocument 契约不提供自动保存、草稿恢复、会话恢复、外部修改自动重载、AI apply edit / LSP diagnostics / formatter；这些在 DSH 上同样不提供。Markdown 段落编辑与 XAML 源码编辑通过页面保存按钮或 DSH 的保存快捷键写盘（经 Host 消息桥）。
- VS Code 独占生态在 DSH 上不可用或降级：drawio 编辑、第三方 Markdown preview 插件、非 `vscode://file/` 的 `vscode://` 设置链接（`vscode://file/` 已在 IDE 内打开）、VS Code 集成终端（改为系统终端，经共享启动器适配器异步启动）、拖出到系统资源管理器、`explorer` 行内图标与 `editor/title` 工具栏（改为右键/标签菜单）、`Open in VS Code`（改为系统方式/系统资源管理器）；19 项 VS Code 设置仍无图形化配置，仅提供基础 Wispkit 设置视图（IDE 内链接、全局只读、允许根目录）。
- HTML 视图因沙箱隔离无法访问同源 DSH 页面/接口；相对样式表/脚本原地改写为 `data:` URL（保留 `media`、`type=module`、`defer` 等属性；递归内联 CSS `@import`/`url()`、JS 模块 import 与 `srcset`；内联 `style` 属性不改写），`img`/`source` 的 `src`/`srcset` 变成 data URL，单个内联资源上限 16 MiB（超出保留相对 URL），外部 http(s) 资源保持外链。
- 不持久化工具/面板状态（资源树 JSON 除外）；刷新/重进 IDE 后需重新打开工具/面板。
- 3D 渲染依赖浏览器 WebGL；headless 环境可能需要软渲染开关。
- 未注册 Electron 原生快捷键（DSH Web 形态）。

## 验收

- 插件自检：`npm run test:dsh`。以下为集成前的历史验收，不代表新增三视图与转换在新版 DSH 上已实测。
- 真实 DSH：`node tools/acceptance/dsh-visible.mjs` 在隔离 `DSH_HOME` + 隔离 `USERPROFILE` + 可见 Edge 中覆盖注册、10 个 provider、设置面板默认开启 IDE 内链接、全高中文主题页面、Mermaid-in-Markdown、资源管理面板 CRUD/存储器卡片/资源树 JSON、3D/子树/对比工具、右键/标签菜单、文本回落与重新接管、Markdown/HTML 链接 IDE 内打开、Markdown 编辑保存落盘、命令面板、刷新、UIA（**56/56 步**）；证据在 `tests/artifacts/acceptance/real-host/dsh-visible/`。
- 与主仓库关系：本发布包不进根 VSIX；三语用户手册见 `docs/architecture{,.zh-CN,.es}.md`、`docs/installation*`、`docs/limitations*`。
