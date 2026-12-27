# wispkit-dsh

Wispkit 3D 图浏览的 DSH 插件。复用 Wispkit 的 graph3d 纯逻辑（Markdown / Mermaid 解析、布局、图片 data URL）与 `out/web/graph3d.js` 前端 bundle，通过 dsh-ide-code 的 `ideCode` 服务（apiVersion 2）注册：只读工具页 `wispkit.graph3d`、命令 `wispkit.openGraph3d`、侧栏面板 `wispkit.panel`、文件树菜单 `wispkit.openGraph3d.menu`。

- Host 半（源码 `src/adapters/inbound/dsh/index.js` + `host/graph3d.js`）：注册同源路由（页面 / 静态资源 / parse / list / health），只读、白名单。
- Client 半（源码 `src/adapters/inbound/dsh/client/index.js`）：共享 React，`inject: ['ideCode']`，注册工具页 + 命令 + 侧栏面板 + 菜单。

## 最终目录

本目录只是可发布的包壳；源码、生成物、验证产物各有唯一位置：

```text
src/adapters/inbound/dsh/       Host 入口、路由与 Client 源码
packages/wispkit-dsh/           package.json / cordis.patch.yml / build.mjs / 本 README
out/dsh-plugin/                 构建产物（ignored，可直接 npm pack 的暂存包）
  index.js                      Host 入口（复制自源码）
  host/graph3d.js               路由 + 安全边界
  host/pure.js                  esbuild 打包的 Wispkit 纯逻辑
  client.js                     window.__ModuleLoader__.load 产物
  media/graph3d.{js,css}        复制自 Wispkit out/web
  demo/{demo.md,demo.mmd}       默认只读演示夹具
dist/wispkit-dsh-0.1.0.tgz      发布包（ignored）
tests/dsh/selftest.mjs          插件产物自检（23 项）
tests/dsh/fixtures/             自检 / 探针用夹具（不进发布包）
tests/dsh/probes/               真实 DSH 证据采集脚本
```

## 构建

在 Wispkit 根目录执行（复用根 `node_modules` 的 esbuild，无需为发布包单独 `npm install`）：

```powershell
npm run compile          # tsc -> out/node、esbuild -> out/web + Node bundle、staging -> out/dsh-plugin
npm run test:dsh         # 23 passed, 0 failed
npm run package:dsh      # 重新 staging -> dist/wispkit-dsh-0.1.0.tgz
```

`npm run package:dsh` 输出中的 `npm pack` 内容是发布包最终文件清单（11 files，约 288 KB）。

## 安装（隔离 profile，不碰正在使用的 web profile）

```powershell
$env:DSH_HOME = "$env:TEMP\dsh-wispkit-home"
# 初始化一个隔离 profile（从 web 模板复制）并安装两个本地插件
dsh plugin --profile web add <dsh-ide-code 仓库目录>
dsh plugin --profile web add <Wispkit 仓库>\out\dsh-plugin
# 或安装打包产物 dist\wispkit-dsh-0.1.0.tgz
# 启动（独立端口，不自动开浏览器）
$env:WISPKIT_ROOTS = "<Wispkit 仓库>\tests\dsh\fixtures"
dsh --profile web --host 127.0.0.1 --port 3101 --no-open
```

> 依赖 dsh-ide-code（`feat/extension-api`）提供 `ideCode` 服务。未安装 dsh-ide-code 时本插件不会注册工具。

## 安全边界

- 只读：路由不写任何文件。
- 只允许 `.md / .markdown / .mmd / .mermaid` 及其相对引用的图片。
- 每个路径 `realpath` 后必须落在允许根内；允许根来自环境变量 `WISPKIT_ROOTS`（分号分隔多个），未设置时回退到插件包自带 `demo/`，不暴露任意路径读取。`/wispkit/api/list?root=<dir>` 的 `root` 同样先做该 `realpath` 校验（根外 → 403、不存在 → 404、非目录 → 400），并跳过解析到允许根之外的符号链接 / junction 逃逸。
- 静态资源只允许 `graph3d.js` / `graph3d.css` 两个白名单文件名，防路径穿越。
- 页面 CSP：`default-src 'none'` + `script-src 'self' 'nonce-*'` + `img-src 'self' data:`。

## 限制

- 工具页是只读展示层，不提供文件编辑/保存。打开文件有三种入口：①工具页路径输入；②左侧 Wispkit 面板的文件列表（点选）；③命令 `打开 Wispkit 3D 图` / 文件树右键菜单「用 Wispkit 打开 3D 图」（后者在有活动文件/条目路径时自动带入）。
- 命令/菜单拿到的 `activePath`/`path` 是工作区相对路径，插件按 `root + path` 拼成绝对路径交给 Host 校验；若不在 `WISPKIT_ROOTS` 内则 Host 返回 403（工具页显示输入框可手动改路径）。
- 不持久化工具/面板状态；刷新/重进 IDE 后需重新打开。
- 3D 渲染依赖浏览器 WebGL；headless 环境可能需要软渲染开关。
- 卸载/服务替换后：`register*` 返回的 disposer 由 `ctx.effect` 挂载，Cordis 自动清理，工具标签/面板/命令/菜单随插件卸载移除（依赖 dsh-ide-code 契约）。
- 只注册 3D 工具链：Markdown / Mermaid 2D / 图片 / 视频 / HTML / XAML / 只读文本 / 二进制属性页 / 子树 / 对比 / 资源树 / 存储器在 DSH 上**未实现、未注册**。
- 实测边界：第四轮 `tools/acceptance/dsh-visible.mjs` 在隔离 `DSH_HOME` + 可见 Edge 中已覆盖真实命令面板输入执行与 Explorer 真实右键菜单（25/25，证据 `tests/artifacts/acceptance/real-host/dsh-visible/`）；仍缺 Electron 原生快捷键（Web 形态无 Electron 宿主）、隔离 profile 之外安装与其它 DSH 构建。全部证据来自隔离 profile。
- 上游 `dsh-ide-code` API v2 的 `editableDocument` 能力（revision r1→r2、`dirty=true`、关闭确认、磁盘哨兵未写）由独立探针插件 `tests/dsh/fixtures/v2-editable-probe` 实测，属于 `dsh-ide-code` 契约，不是 `wispkit-dsh` 的功能；本插件不注册可编辑文档。

## 验收

- 插件自检：`npm run test:dsh` → **23 passed, 0 failed**（纯逻辑 / 页面 / 安全 / 文件枚举 / 构建产物含 v2；含 `/wispkit/api/list?root` 根外 `root` 拒绝与符号链接 / junction 逃逸拒绝）。
- 真实 DSH v2：历史探针（`tests/dsh/probes/verify3.mjs`）的归档证据在 `tests/artifacts/acceptance/dsh/legacy-verify-v2/`；第四轮最终布局复验由 `tools/acceptance/dsh-visible.mjs` 完成——隔离 `DSH_HOME` + **可见 Edge** 25/25 步、11 张截图、`summary.json` 与 `uia-window.json` 在 `tests/artifacts/acceptance/real-host/dsh-visible/`（真实 UI 进 IDE、面板点击 3D、真实命令面板输入执行、Explorer 右键菜单、刷新重开、UIA）。
- 上游 API 探针（`tests/dsh/probes/verify5.mjs` / `verify6.mjs` 等）：验证的是 **dsh-ide-code 的 API v2**，不是 `wispkit-dsh` 的编辑功能。
- 上游测试归属：`dsh-ide-code` 自身的 API v2 测试与完整 `npm test` 属于上游仓库，不计入 Wispkit 的 144 文件 / 1,647 条，也不是 `wispkit-dsh` 的通过数；Wispkit 侧以本插件的 23 项自检与真实 DSH 验收为准。
- 与主仓库的关系：本发布包不进根 VSIX（`.vscodeignore` 排除 `packages/**`、`out/dsh-plugin/**`、`out/node/**` 与 `media/**`）；主仓库三语用户手册的宿主能力矩阵见 `docs/architecture{,.zh-CN,.es}.md`，验证边界见 `docs/limitations*.md`。
