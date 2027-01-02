---
type: Guide
title: 构建与验证
description: 环境要求、npm 命令、测试布局、3D bundle、独立本地 Web/CLI 与 DSH 插件验证、真机探针、打包与安装
tags: [build, test, verification, packaging]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-12-26T18:00:00+08:00 }
---

# 构建与验证

[English](build-and-verify.md) | **中文** | [Español](build-and-verify.es.md)

## 环境

| 项 | 要求 |
|---|---|
| Node.js / npm | **^22.22.2 / ^24.15.0 / >=26**（`jsdom@30` 接受的范围）；用于 tsc、esbuild、vitest、vsce。本轮实测环境 **Node v24.24.0 / npm 11.21.3** |
| TypeScript | 5.7（固定在 `devDependencies`） |
| VS Code | `engines.vscode: ^1.71.0`；第四轮真机验收在 **1.151.1、1.137.0、1.71.2**（Windows）真实 GUI 中安装 VSIX 并打开 9 个自定义编辑器 / 2 个视图（各 21/21 步，见下「真实宿主验收」） |
| .NET | 仅 XAML 视图需要：**.NET 10 Windows Desktop 运行时**（渲染器是 framework-dependent） |
| E2E 浏览器 | 系统 Microsoft Edge（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），由 `playwright-core`（devDependency，headless）驱动 |
| 平台 | 扩展本身跨平台；XAML 渲染器与真机探针只在 Windows 上验证过 |

## 命令

```bash
npm install
npm run compile          # 先清空 out/，再 tsc（ESM 到 out/node/）+ esbuild（out/web 浏览器产物、out/extension.cjs、out/wispkit.cjs）+ staging out/dsh-plugin/（host/core.js、host/pure.js、client.js、media/、demo/）
npm run typecheck        # tsc --noEmit（src）&& tsc -p tsconfig.tests.json（tests）—— 均 0 错
npm run lint             # eslint . —— 0 error，测试里 6 条 curly warning（本轮实测）
npm run check:arch       # depcruise src —— 0 违规（231 模块、705 依赖）
npm test                 # 先 compile，再 vitest run
npm run test:e2e         # esbuild 后运行 tests/e2e/standalone.e2e.mjs（独立本地 Web + Edge）
npm run package          # vsce package → dist\wispkit-0.2.20.vsix
node tools/docs-check.mjs  # 三语文档 / 链接 / 锚点 / frontmatter
```

| 命令 | 实际做了什么 |
|---|---|
| `compile` | 先删除上一轮的 `out/` 目录（`node -e "require('node:fs').rmSync('out',{recursive:true,force:true})"`），旧树遗留的 tsc 分片不会再存活。随后依次：`tsc -p ./` 把 `src` 编成 **ESM** 到 `out/node`（供测试 / Node 宿主与 DSH 构建输入使用）；`node esbuild.mjs` 产出 12 个 webview bundle 与静态资源到 `out/web`、以及 `out/extension.cjs` 与 `out/wispkit.cjs`；`node packages/wispkit-dsh/scripts/build.mjs` 再 staging 到 `out/dsh-plugin`（`host/core.js`、`host/pure.js`、`client.js`、全部 `media/`、`demo/`、包文件）。**12 个 webview bundle**（`markdown` / `mermaid` / `html` / `image` / `video` / `xaml` / `readonly` / `binary` / `graph3d` / `compare` / `subtree` / `standalone`）：`iife`、`platform: browser`、`target: es2020`、无 sourcemap，只有 `graph3d` 开 `minify`。**`out/extension.cjs`**：CJS、`platform: node`、`target: node18`、bundle、`external: ['vscode']`，入口 `src/adapters/inbound/vscode/entry.ts`，`package.json#main` 指向它。**`out/wispkit.cjs`**：CJS、`platform: node`、`target: node18`、bundle，入口 `src/main.ts`，带 `#!/usr/bin/env node` banner；`markdown-it`、`diff`、`mermaid` 全量内联，因此自包含，`package.json#bin.wispkit` 指向它。最后把 `node_modules/mermaid/dist/mermaid.min.js` 复制为 `out/web/mermaid-lib.js`，供独立端 `.mmd` 页面使用 |
| `typecheck` | `tsc --noEmit && tsc -p tsconfig.tests.json`。第一段按根 `tsconfig.json`（`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、NodeNext）检查 `src/**`；第二段按 `tsconfig.tests.json`（继承根配置、`noEmit`）检查 `tests/**/*.ts`。**两段实测均退出码 0**；测试类型错误现在会让主门禁与 CI 失败 |
| `typecheck:tests` | 第二段的独立别名：`tsc -p tsconfig.tests.json`，实测退出码 0。测试夹具（fake `vscode` 对象等）的历史严格类型错误（Phase B 快照时 363 个）已修到 0；这项检查现在也包含在 `npm run typecheck` 里 |
| `lint` | `eslint .`，配置在 `eslint.config.mjs`（typescript-eslint 9；`src/application/**` 与 `src/ui/**` 保留 strictTypeChecked 核心规则）。实测退出码 0：**0 error、6 条 warning**（`curly`，都在测试里） |
| `check:arch` | `depcruise src --config .dependency-cruiser.cjs`；出现禁止的依赖方向或循环即失败。实测：`✔ no dependency violations found (231 modules, 705 dependencies cruised)` |
| `test` | 先跑 `compile`，再 `vitest run`。vitest 3.2.4 直接运行 TypeScript 测试源（`tests/**/*.test.ts`），配置在 `vitest.config.ts`：node 环境、`pool: 'forks'`、`globals: true`、`setupFiles: ['./tests/setup.ts']`，基线语言固定简体中文。**纯 Node，不启动 VS Code** |
| `test:unit`、`test:contract` | 子集：`vitest run tests/unit`、`vitest run tests/contract` |
| `test:e2e` | `node esbuild.mjs && node tests/e2e/standalone.e2e.mjs`：在随机回环端口对临时样例目录启动 `out/wispkit.cjs web`，经 `playwright-core` 驱动系统 Edge（headless）。把 6 张截图写到 `tests/e2e/artifacts/` |
| `package` | `vsce package --baseContentUrl … --baseImagesUrl …`，产出 `wispkit-<version>.vsix` |

**一个容易踩的点**：`media/subtree.js`、`media/standalone.js` 等全部前端入口都在 `npm run compile` 里经 esbuild 打包到 `out/web/*.js`（`compile` 先清空 `out/`），页面只引用 `out/web/*.js`，不要再直接引用 `media/` 源文件。改任何前端入口后必须重新 `npm run compile`（或 `npm run test:e2e`，它会先 esbuild），否则 `out/web/` 里留的是旧副本。

## CI

`.github/workflows/ci.yml`（GitHub Actions）在每次 push 与 pull request 上对 `windows-latest` 按下列固定顺序执行：

| 步 | 命令 |
|---|---|
| 1 | `npm ci` |
| 2 | `npm run lint` |
| 3 | `npm run typecheck` |
| 4 | `npm run check:arch` |
| 5 | `npm run compile` |
| 6 | `npm test` |
| 7 | `npm run docs:check` |
| 8 | `npm run check:layout` |
| 9 | `npm run package:all` |
| 10 | `node tools/acceptance/check-package.mjs` |
| 11 | `node tools/acceptance/check-cli-install.mjs` |

tag 推送时 `.github/workflows/release.yml` 会重跑同样的门禁并在 `windows-latest` 上把 `dist/` 的三件发布物上传为 workflow artifact、附加到 GitHub Release。

`lint`、`typecheck` 与 `check:arch` 必须排在 `test` 之前：`npm test` 自己会再跑一次 `compile`，然后直接对 TypeScript 测试源跑 `vitest run`；如果排在后面，lint、类型或依赖边界错误会伪装成测试失败。安装用 `npm ci` 而不是 `npm install`，这样提交的 lockfile 才会被严格执行。`test:e2e` 不是 CI 步骤；测试类型检查已包含在第 3 步 `npm run typecheck` 内。

Node **22.22.2** 是支持的最低版本，CI 就固定在它上面。ESLint 9 声明 `^20.9.0`、`@vscode/vsce` 声明 `>=20`，但 `jsdom@30`（连同它的 `undici`）只接受 `^22.22.2 || ^24.15.0 || >=26`；在 Node 20 上测试会在加载 jsdom 时直接崩溃（`Cannot read properties of undefined (reading 'bind')`）。

runner 特意选 Windows：测试里有若干路径契约断言 Windows 语义（盘符、UNC、`\`）。POSIX runner 目前会失败，尽管扩展本身跨平台。

想本地验证门禁的负路径：在 `src/` 下加一个未使用的局部变量再跑 `npm run lint`——它必须在 `compile` / `test` 之前以非零退出。

## 测试体系

- 框架：**vitest 3.2.4** + **jsdom**（都在 devDependencies；`mocha`、`@types/mocha`、`.mocharc.json` 已删除）。所有测试共用一个 runner，没有 `node:test` 或双 runner 过渡。
- 位置与纳入范围：`vitest.config.ts` 的 `include` **只列 `tests/**/*.test.ts`**。`tests/unit/application/**`、`tests/unit/adapters/**`、`tests/unit/ui/**`、`tests/unit/composition/**` 是新架构的分层测试；`tests/unit/regression/**` 是从旧套件迁来、按域重新归位的 72 个回归文件；`tests/contract/**` 是共享契约（HTTP router / DSH Host 契约 / 安全 + 三个存储探测契约）；`tests/helpers/**` 与 `tests/setup.ts` 提供支撑。`src/test/**` 已不存在，也不再执行 `out/` 里的任何测试产物。
- 特点：**纯逻辑测试与进程内服务，不启动 VS Code 实例**。凡是触碰 `vscode` API 的都在入站 / 出站适配器里、藏在端口之后；application 的模型与用例不 import `vscode`，因此能直接跑在 vitest 下。`tests/helpers` 提供 fake `vscode` 对象，`tests/setup.ts` 把基线语言固定为简体中文。
- 当前（本轮用 `npx vitest run --reporter=json --outputFile=…` 实测）：**146 个测试文件 / 1,680 条用例，146 个文件通过、1,680 条通过、0 失败，退出码 0**。

| 区域 | 文件 | 用例 |
|---|---:|---:|
| `tests/unit/application`（compare、executable、graph3d、markdown、readonly、resource-tree、shared、shell-link、standalone、storage、subtree、xaml） | 30 | 192 |
| `tests/unit/adapters`（inbound cli/http/vscode，outbound storage/system/vscode/xaml/fs） | 29 | 180 |
| `tests/unit/ui` | 7 | 32 |
| `tests/unit/composition` | 2 | 10 |
| `tests/unit/regression`（迁自旧套件，按域归位） | 72 | 1,202 |
| `tests/contract`（`http/router.test.ts` **17 条** + `http/security.test.ts` **21 条** + `http/dsh-host.test.ts` **17 条** + 三个存储探测契约各 3 条） | 6 | 64 |
| **合计** | **146** | **1,680** |

迁移说明：旧 mocha 套件为 75 文件 / 1,225 条。72 个文件迁到 `tests/unit/regression/**`（清理后为 1,202 条）；3 个重复文件（`render`、`shellLinkPolicy`、`shellLinkRewrite`）退役，由新树测试等价覆盖（如 `tests/unit/application/markdown`、`tests/unit/application/shell-link`）；另去掉 1 条针对已删 shim 的旧 Buffer 契约。没有任何用例被跳过。

`tests/unit/adapters/inbound/http/binary-save.test.ts` 的 5 条用例覆盖独立端 `wispkit.binary.save`：非 Windows 明确报错、越界路径被拒、坏字节解析失败、Windows 成功（`ShortcutWriter` 收到目标路径改动）、无改动时返回 `info` 且不调用 writer。另有 Windows 真机 smoke：把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并成功读回；浏览器 E2E 本身不操作快捷方式表单。

`tests/contract/http/security.test.ts` 的 21 条安全契约覆盖：`delete` 绝对路径根外被拒且文件未删、`delete ../` 逃逸被拒；`rename` 名称含 `../` 或绝对路径被拒；`moveTo` / `drop` / `cut` / `copy` 的根外源被拒；系统打开根外被拒；在根内写入 `tools.json` 并发起带 `label`/`command` 的工具请求仍被拒绝且不执行；`saveText` 经根内指向根外的文件符号链接写入被拒；`newFile` 目标为符号链接被拒；`saveText` / `newFile` 写入保留目录 `.wispkit` 与 `.WispkitView` 内被拒；`.WispkitView` / `.wispkit` 为 junction 或符号链接时资源树与 XAML 临时写入被拒（403 / `UnsafePath`，不在根外创建文件）；保留目录及其文件不得作为 `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` 的源；`newFile` / `newFolder` 在根内创建 `root/dir1` 与 `root/dir1/child` 成功；根外目录被拒；`/view` 根外文件被拒；根内图片正常加载、根外图片被拒；Mermaid 页 `</script>` 与 `<img>` 被转义。写入拒绝符号链接目标，`newFile` / `newFolder` 拒绝已存在目标；2 MiB 请求体上限 → HTTP 413 在 `router.ts` / `handlers/message.ts` 中实现。浏览器 E2E 打印任何 404 响应 URL 列表（本次为空），并断言所有非 favicon 控制台/页面错误为 0。

对等轮新增测试：`tests/contract/http/dsh-host.test.ts`（**17 条**）锁定 DSH Host 挂载：health 返回 `workspaceRegistry` 的全部允许根、`WISPKIT_ROOTS` 环境变量覆盖/追加、多根读取与根外拒绝、非前缀与 `/wispkit/../` 归一化穿越路径返回 404、`/wispkit` 前缀的 Markdown / 静态资源 / Mermaid / Graph3d 页面与 DSH 桥/主题、404 与非前缀路径、`wispkit.requestSource`、`wispkit.saveText` 与保留目录拒绝、跨源写请求拒绝与同源写通过、资源树持久化到 `.WispkitView/resource-tree.json` 且按 `root` 选择多根、WispkitView 清单解析以及 `.lnk` 目标根约束。`tests/unit/adapters/inbound/http/message-extras.test.ts`（**9 条**）覆盖 `wispkit.requestSource`、`wispkit.renderXaml` 缺渲染器时的明确失败结构、`wispkit.save` / `wispkit.subtree.fileAction newFile` 拒绝 `.WispkitView`、多允许根通过、`wispkit.binary.openTarget` 对非 `.lnk` 的明确失败，以及 `basePath=/wispkit` 下资源 / 桥 / 主题前缀。`tests/unit/adapters/inbound/http/markdown-render.test.ts`（9 条）断言注入的 `data-line` 源映射与 `/file` ↔ `<basePath>/file` 改写；`tests/contract/http/router.test.ts` 增至 **17 条**，包括资源树 GET 返回 `.WispkitView/resource-tree.json` 与 `/api/health` 返回允许根。

### 用例分布

逐文件分布不在此处抄录。它曾经是一张手工维护的表，62 个文件里有 39 个漂移、若干计数过时——正是[测试与质量](test-and-quality.zh-CN.md)里的记录规则要防的失效。需要时重新生成：

```bash
npm test && npx vitest run --reporter=json --outputFile="$env:TEMP\wispkit-vitest.json"
```

[测试与质量](test-and-quality.zh-CN.md)里的总数是契约；逐文件分布只是诊断。

## 3D bundle 与端到端探针

| 项 | 值 |
|---|---|
| 产物 | `out/web/graph3d.js` |
| 源入口 | `media/graph3d.js`（`import * as THREE`、`OrbitControls` 以及 `src/application/graph3d/**` 的共享 graph3d 源码） |
| 压缩 | esbuild `minify: true`；唯一压缩的 webview bundle |
| 当前体积 | **856,982 字节（约 837 KB）**；three.js 占大部分，随代码变化。历史文档里的约 835 KB 是重构前测的 |
| 独立端 Mermaid 库 | `out/web/mermaid-lib.js`，从 `node_modules/mermaid/dist/mermaid.min.js` 复制，**2,661,855 字节**；只供独立端 `.mmd` 页面使用 |
| 打包检查 | VSIX 应含 `extension/out/web/graph3d.js`、`extension/out/web/mermaid-lib.js`、`extension/out/web/graph3d.css`、`extension/out/extension.cjs`、`extension/out/wispkit.cjs`；包里不再有 `out/graph3dProvider.js` 或 `out/graph3d/*.js` 这类分片。可用 `npx vsce ls \| Select-String 'extension.cjs\|wispkit.cjs\|graph3d'` 核对 |

**3D 真机端到端探针**位于 `tests/artifacts/e2e-graph3d/`（`.gitignore` 已忽略，不进 VSIX 也不进 npm 包）。它们用独立 `--user-data-dir` / `--extensions-dir` 启动 VS Code 1.137.0，通过 CDP 驱动真实右键、点击与拖动。这些是**重构之前产出的历史证据**，本轮没有对重构后的 CJS bundle 重跑：

- 探针：`probe-entry.mjs`、`probe-layout.mjs`、`probe-toolbar.mjs`、`probe-camera.mjs`、`probe-packaged.mjs`、`probe-packaged-palette.mjs`、`probe-console.mjs` 等；
- 结果：`probe-*.result.json`、`console-errors.json`；截图 `03`–`42`；逐项记录是同目录的 `detail.md`；
- 覆盖：右键 / 命令面板入口、重复打开只 reveal、标题计数、左右下拉、15%–85% 分栏、合并 / `Esc`、间隔滑杆、刷新、重置视角、左键旋转 / 右键平移 / 滚轮缩放、窗口自适应，以及打包 VSIX（重构前的包）的隔离安装复验。

### 独立本地 Web / CLI 端到端套件

`npm run test:e2e` 先用 esbuild 重建，再运行 `tests/e2e/standalone.e2e.mjs`。脚本创建临时样例目录（含 mermaid 围栏的 `hello.md`、`pic.png`、`note.txt`、`graph.mmd`），以 `node out/wispkit.cjs web --root <demo> --port 0 --token e2e-token` 启动服务，等 stdout 打出回环 URL，再经 `playwright-core` 驱动系统 Edge（headless，1280×800）。本轮针对最终源码复跑实测：**退出码 0、`E2E 全部通过 ✓`**，服务监听随机回环端口（本次复跑为 `http://127.0.0.1:<port>/?token=e2e-token`），**7 张截图已刷新**到 `tests/e2e/artifacts/`（`1-shell.png`、`2-files.png`、`2-markdown.png`、`3-image.png`、`4-graph3d.png`、`5-subtree.png`、`6-storage.png`）。输出还包含 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`：`/favicon.ico` 由 `page.route` 回 HTTP 204，避免浏览器 favicon 噪声；脚本把所有 404 响应 URL 收进 `notFoundUrls` 并打印（本次为空），把 `console.error` / `pageerror` 收进 `consoleErrors`，过滤掉文本含 `favicon` 的消息后断言其余数量为 0。

| 阶段 | 脚本实际断言了什么 |
|---:|---|
| 1 | 新工作台外壳加载（`#wk-app`）：多标签（Wispkit 资源管理器 / 文件 / 对比 / 设置）、默认激活的 Wispkit 资源管理器含 `自定义资源管理` / `存储器` 两个子标签；标题含 `Wispkit` |
| 2 | 「文件」标签加载工作区列表，含 `hello.md` 与 `pic.png`（原文件树交互已迁到独立标签，不再是资源管理器） |
| 3 | Markdown 视图渲染标题 `验收标题` 与正文 `正文`，工具栏存在 |
| 4 | 直接 `POST /api/message` 发 `wispkit.save` 返回 `ok: true`，且磁盘文件确实含 `已保存的正文`（API 级保存，不是编辑器里点击保存） |
| 5 | 图片视图 `#wispkit-image` 存在且 `naturalWidth > 0` |
| 6 | 只读视图 `.wispkit-readonly-text` 显示 `hello e2e` |
| 7 | 3D 视图 `.wispkit-3d-app` 出现，2.5 秒后至少有一个 `<canvas>` |
| 8 | Mermaid 文件视图 `#wispkit-mmd-stage` 存在且 `window.mermaid` 已定义 |
| 9 | 子树视图：`.wispkit-subtree-shell` 出现，**且渲染出的 `.wispkit-subtree-rows` 有真实子行（`rows > 0`）**；刷新后的 `5-subtree.png` 可见这些行 |
| 10 | 资源树（在存储器页面）：`POST /api/resource-tree` `addGroup` `E2E组` → `GET` 确认存在 → `rename` 为 `E2E改名` → `GET` 确认 → `export` 文本包含 `E2E改名` → `import`（`mode: "replace"`）`导入组` → `GET` 确认存在 → `remove` 导入节点 → `GET` 确认已移除，随后 `export` 不再包含 `导入组`；之后拍摄刷新后的 `6-storage.png` |
| 11 | 主题切换：重新加载外壳，调用 `page.emulateMedia({ colorScheme: 'dark' })`，等待 300 ms 并断言 `document.documentElement.dataset.theme === 'dark'`（真实 prefers-color-scheme 响应） |

另有 `node tests/e2e/resource-manager.e2e.mjs`（不在 `npm run test:e2e` 内）：真实 `out/wispkit.cjs` + Edge headless，覆盖桌面 `/` 与 Android `/app` 的 Wispkit 资源管理器与文件标签共 **18 步**——资源树渲染（`${workspaceFolder}`）、单击分组提示 / 单击文件夹打开子树、新建虚拟组、添加文件夹目录选择器写回 `${workspaceFolder}/assets`、重命名 / 上移 / 移动到… / 删除（磁盘文件保留）、导出下载、导入替换 + 合并、打开 JSON 到文件标签、存储器设备 / 挂载点与根外禁用、文件标签筛选 / 打开 Markdown、能力视图（子树 / 对比 / 存储器）、主题切换、Android 壳 393px 资源管理器 / 文件标签且无横向溢出 / 无 console error。本轮实测 **18 passed / 0 failed**；`tools/acceptance/standalone-visible.mjs` 可见 Edge 验收也已更新到新工作台（含资源管理器存储设备、挂载子行、新建组 / 删除）并实测 **23/23 passed**。

E2E **没有**覆盖（这些能力的证据仅到所列层级）：视频播放与 Range UI（Range 由 HTTP 契约测试覆盖）、HTML 正常路径、XAML 渲染或降级（Windows .NET 渲染器另行实测，见架构里的能力矩阵）、`.lnk` / `.exe` 属性页与系统打开、`.lnk` 保存表单（由 5 条单测加 Windows 真机 smoke 覆盖，不由浏览器 E2E 覆盖）、子树文件操作点击 / 系统终端（自定义工具执行在独立端已禁用，不是仅未测试）、存储器设备列表、对比双栏与 diff UI（`/api/diff` 端点由契约测试覆盖）、鉴权 / Host / Origin 拒绝路径，以及新增安全拒绝（根外逃逸、条目名校验、`.wispkit` 保留目录写入、符号链接写入、已存在目标拒绝、2 MiB 请求体上限、Mermaid 注入）——这些由单测 / 契约测试而非浏览器攻击覆盖。完整状态见[架构](architecture.zh-CN.md#宿主能力矩阵实现与验证状态)。 注：以上是 headless `npm run test:e2e` 的未覆盖项；第四轮可见 Edge 验收（`tools/acceptance/standalone-visible.mjs`，23/23）已额外覆盖视频播放/Range、HTML、XAML 渲染 PNG、`.lnk` 表单保存、`.exe` 属性、子树刷新、存储器子行、对比跳转与鉴权拒绝（见「真实宿主验收」）。

### DSH 插件（`packages/wispkit-dsh/`，`wispkit-dsh`）

插件从 Wispkit 仓库根目录构建与自检，复用根 `node_modules` 的 esbuild，无需单独 `npm install`。`npm run compile` 会先跑 `tsc -p ./`（Host bundle 读取 `out/node`），再暂存 `out/dsh-plugin`：

```powershell
node packages\wispkit-dsh\scripts\build.mjs        # host/core.js + host/pure.js + client.js + media/* + demo/ + 包文件
node tests\dsh\selftest.mjs     # 实测：24 passed, 0 failed（退出码 0）
```

自检覆盖 `tests/dsh/fixtures/demo.mmd` 与 `demo.md`（围栏分支）的图解析、共享 graph3d 页面载荷 / 脚本 / 样式 / 主题选择器、允许根解析（回退自带 `demo/`、忽略无效工作区、`WISPKIT_ROOTS` 生效并去重）、DSH 请求鉴权（GET 依赖 DSH 鉴权、同源 POST 通过、跨源 POST 与 `Sec-Fetch-Site: cross-site` 拒绝）、生成产物（`host/core.js`、`host/pure.js`、`media/` 包含全部页面资源）以及构建出的 `client.js`（模块包装、`ideCode` 注入、10 个可编辑文档 provider、3D / 子树 / 对比工具、资源管理 + 存储器面板、右键菜单与命令、DSH 自定义 API 使用）。实测：**24 passed, 0 failed**。

**当前真机 DSH 证据（2026-12-28 对等轮）** 在 `tests/artifacts/acceptance/real-host/dsh-visible/`：隔离 `DSH_HOME` + 临时 `USERPROFILE` + **可见 Edge** + Windows UIA，绝不触碰正在使用的 profile。脚本为 `tools/acceptance/dsh-visible.mjs`；实测 **56/56 步**：

| 产物 | 结果 |
|---|---|
| `tests/artifacts/acceptance/real-host/dsh-visible/summary.json` | **56 步、56 通过、0 失败**；覆盖隔离安装 + bundle 声明、`apiVersion=2`、8 个格式自动 + 全局只读兜底 + 显式 provider 与设置面板注册、3 个工具、`Wispkit 资源管理` 面板 + `Wispkit 设置` 模态框、命令与右键/标签菜单、真实 UI 进入 IDE、默认打开 markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe` 且 iframe 铺满高度（770px）、中文工具栏与 Mermaid SVG、`note.txt` 不被 Wispkit 自动接管、旧的仅 3D 面板已移除、资源树 CRUD + 资源管理器添加 + JSON 写入 `<workspace>/.WispkitView/resource-tree.json` + 缺失清单提示、存储器卡片与根外挂载按钮禁用、3D / 子树 / 对比工具（可读主题子树）、Markdown/HTML 相对与 `vscode://file/` 链接 IDE 内打开、设置默认值、标签菜单先切文本再用 Wispkit 打开、Markdown 段落编辑经 DSH Host 桥保存、命令面板列出并执行、刷新后无残留工具标签、UIA 窗口 + 后代节点。运行日志仅记录到已知的上游 `/ide-code/api/open.ensure` 500；所有步骤通过，浏览器控制台错误为 0 |
| `tests/artifacts/acceptance/real-host/dsh-visible/summary.txt` | 可读的逐步骤列表与合计（`合计：56 步，56 通过，0 失败`） |
| `tests/artifacts/acceptance/real-host/dsh-visible/*.png`、`uia-window.json` | 流程截图与 Windows UIA 树（`title`、`edgePids`、`topLevel`、`edgeWindows`、`edgeDescendants`） |

**历史证据** 仍保留在 `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（以及更早的 `legacy-verify/`）：v2 汇总 **16/16**、上游可编辑文档探针 **16/16**（revision r1 → r2、`dirty=true`、1200 ms 后无自动保存、关闭确认、磁盘哨兵未写）、关闭确认与截图；旧自检为 **23/23**，v1 记录 10 步 / 9 ok / 1 失败（`再次 openTool 复用同标签`，已被取代）。这些目录已 gitignore，但磁盘保留作本地证据。

不得读成「已验证」的边界：

- 插件现在注册 **10 个可编辑文档 provider**（8 个格式自动：markdown、mermaid、image、video、沙箱 iframe HTML、XAML、`.lnk`、`.exe`；加全局只读兜底 `wispkit.readonlyAuto` 与仅显式的 `wispkit.text`），依赖我们的 `dsh-ide-code` fork（`feat/extension-api`）：`registerEditableDocument` 可选 `auto`（摘要含 `auto`）、`openDocument(path, { providerId })` 与 `openTextDocument(path, { line?, column? })`（`Promise<boolean>`；对脏的可编辑标签返回 `false`）。上游 `selftest-extensions2` **142 项检查**通过，capabilities 键集合未变。没有这些新增能力的原版 `dsh-ide-code` 仍可使用 3 个工具、资源管理面板与 3D/`.lnk`/`.exe` 菜单，能力探测只跳过可编辑 provider / 命令 / 菜单。
- 历史可编辑文档探针属于**上游 `dsh-ide-code` API v2** 及其探针插件，不属于 `wispkit-dsh`；Wispkit 自身的可编辑文档行为由 56/56 可见验收覆盖（默认打开格式、`note.txt` 不被劫持、先切文本再重新用 Wispkit 打开、Markdown 编辑保存）。
- **仍未自动化 / 验证**：Electron 原生快捷键（Web 形态没有 Electron 宿主）、隔离 profile 之外安装、其它 DSH 构建；`packages/wispkit-dsh/` 不进 VSIX。其余 DSH 限制（HTML 沙箱失去同源 API、无自动保存/草稿/会话/LSP/AI/外部重载、无占位符/文件夹状态警告/外部监听、无资源管理器拖入、无 OS 挂载/卸载、无自定义工具、无 VS Code 专属集成）见[已知限制](limitations.zh-CN.md#41-dsh-插件对等之后dsh-宿主仍做不到的事)。

### 资源管理测试与打包检查

资源管理相关的 9 个测试文件共 **94 个用例**（已包含在 1,202 条回归用例内），现位于 `tests/unit/regression/resource-tree/`（另有 `tests/unit/application/resource-tree`、`tests/unit/ui/resource-tree`、`tests/unit/adapters/...` 的分层测试）：

| 测试文件（`tests/unit/regression/resource-tree/…`） | 用例 | 覆盖 |
|---|---:|---|
| `resourceTreeStorage.test.ts` | 19 | 存储位置解析、UTF-8 BOM、临时路径、原子写成功与三条失败保护路径 |
| `resourceTreeModel.test.ts` | 16 | 节点模型、解析 / 清洗、序列化、id 重排、超限 / 过深截断 |
| `resourceTreeSystemTerminal.test.ts` | 12 | 「在系统终端打开」各平台菜单与启动计划（Windows 提权、macOS / Linux argv） |
| `resourceTreeExplorerSelection.test.ts` | 11 | 资源管理器右键的参数规范化与多选批量添加计划 |
| `resourceTreeFolderStateCache.test.ts` | 9 | 文件夹状态缓存：TTL、失效、LRU 上限、并发上限、请求去重 |
| `resourceTreePresentation.test.ts` | 9 | 文件夹状态、描述 / tooltip 文案、组与文件夹点击命令 |
| `resourceTreePaths.test.ts` | 8 | `${workspaceFolder}` / 按名称 / 按序号、工作区外绝对路径、大小写处理 |
| `resourceTreeProviderContract.test.ts` | 5 | 文件夹状态 IO 契约：缓存 `getTreeItem`、异步预取、已注册命令 |
| `resourceTreeTransfer.test.ts` | 5 | 导入计划、非法文件拒绝、警告汇总、导出 / 导入往返 |
| **合计** | **94** | |

真机端到端探针位于 `tests/artifacts/e2e-resource-tree/`（`.gitignore` 已忽略，不进 VSIX）：`probe-final.mjs`（60 个检查点）、`probe-focused.mjs`（内部拖拽 / 环检测 / 子树）、`probe-persistence.mjs`（32 个检查点）。它们覆盖活动栏与空树提示、标题栏六入口、资源管理器右键添加、任意层级增删改移、内部与外部拖拽、环拒绝、打开子树面板、虚拟组点击提示、三种警告状态、刷新状态保持、外部删除警告、配置切换、外部编辑后刷新、非法 JSON 不覆盖、导入 / 导出 / 打开 JSON、原子写失败保护，0 错误，截图 01–32。这些探针是重构前产物的历史证据。多根工作区已于 2026-10-26 完成真机验证（探针在 `tests/artifacts/e2e-resource-tree-multiroot/`；见限制第 12 条）。仍知的缺口：在 Session 0 下原生文件选择框是用扩展宿主 API 桩验证的（命令路径与落盘仍走真实代码）。

**打包检查**：VSIX 里已不再有 `extension/out/resourceTreeProvider.js` 或 `extension/out/resourceTree/*.js`；资源树代码内联在 `extension/out/extension.cjs`。核对 `extension/out/` 顶层只有 `extension.cjs`、`wispkit.cjs` 与 `web/`（25 个浏览器/静态文件；无 `out/node` 分片与暂存 DSH 目录），并核对解包后的 `extension/package.json` 仍声明 `wispkit.resourceTree` 视图、13 条 `wispkit.resourceTree.*` 命令与 `onView:wispkit.resourceTree` 激活事件：

```powershell
npx vsce ls | Select-String 'out/extension.cjs|out/wispkit.cjs'
```

`demo/**` 仍被 `.vscodeignore` 排除，所以 `demo/R9-resource-tree` 素材不随扩展分发。

## 真机自检扩展（`archive/selftest`）

`archive/selftest` 不是脚本目录，而是一个**临时自检扩展**（`wispkit-selftest`，`private: true`，**不进 VSIX**）：

- `activationEvents: ["*"]`；一激活就运行探针。
- **渲染检查**：直接调用 `markdown.api.render`，断言返回类型、长度，以及是否含 `class="mermaid"` / `class="mxgraph"` / `command:` 链接。
- **页面探针**：对 `wispkit.markdown` / `wispkit.image` / `wispkit.html` 视图在 `</head>` 前注入带 nonce 的 `<script>`，在 `load` 后一段时间回报结果（布局与主题探针）。
- **可配置**：环境变量 `WISPKIT_SELFTEST_FIXTURE` / `WISPKIT_SELFTEST_IMAGE` / `WISPKIT_SELFTEST_HTML` 选夹具，`WISPKIT_SELFTEST_PROBE_MS` 控制等待（默认 10000 ms，留给大 mermaid / drawio 图）。

它补的是单元测试的盲区：**webview 里的真实渲染、CSP 是否真的放行、第三方脚本是否真的执行**。该工具面向重构前的 CJS 产物，已归档到 `archive/selftest/` 并排除出 VSIX；它引用的旧产物路径仅作历史记录，不再适用于当前 ESM 输出。**当前真机验收入口是 `tools/acceptance/`**（见下节）。

## 真实宿主验收（`tools/acceptance/`，第四轮）

`tools/acceptance/` 是第四轮「最终布局整理」落地的可复用验收入口，证据统一留在 `tests/artifacts/acceptance/<阶段>/`（gitignored）：`before/` 是搬前门禁基线，`after/` 是搬后门禁，`real-host/` 是三宿主真机证据。

| 入口 | 命令 | 本轮实测 |
|---|---|---|
| 自动化门禁 | `npm run verify`（即 `node tools/acceptance/run-gates.mjs after`） | 14 项全绿：compile、typecheck、lint（0 error / 6 既有 warning）、check:arch（231 模块 / 705 依赖）、vitest（**146 文件 / 1,680 条**）、test:e2e（11 阶段）、docs-check（**29 docs / 9 主题 × 3 语**）、tests/dsh/selftest（24/24）、check-layout、package（**77 文件 / 2.99 MB** VSIX）、package:dsh（**38 文件 / 约 1.6 MB**）、package:cli（**28 文件 / 约 1.5 MB** CLI tarball）、package-check、cli-install（临时前缀全局安装 + `wispkit web` 首页/鉴权 smoke）；日志在 `tests/artifacts/acceptance/after/` |
| 真实 VS Code GUI | `node tools/acceptance/vscode-gui.mjs --edition all` | **1.151.1 / 1.137.0 / 1.71.2 各 21/21 步**：隔离 `--user-data-dir` / `--extensions-dir` 安装 VSIX + 驱动扩展；9 个自定义编辑器（markdown、mermaid、image、video、html、xaml、shellLink、executable、text）与 2 个视图（资源树 / 存储器）全部打开并渲染、`wispkit.subtree.open` 面板打开、只读模式写 `workbench.editorAssociations` 并在重载后让原生 `vscode.open` 被 `wispkit.text` 拦截。证据：每版 13 张 CDP 截图、`probe-result*.json`、`report.json`、`uia-views.json` / `uia-markdown.json` / `uia-readonly-intercept.json`（Windows UIA 树）。1.71.2 的调试连接使用 raw CDP 回退（Playwright `connectOverCDP` 不兼容旧 Electron），因此只有 raw CDP 截图 + 主框架 DOM、UIA 仅窗口级节点，且 Mermaid 2D 因缺内置预览扩展降级为源码（页面内有提示） |
| 独立端可见 Edge | `node tools/acceptance/standalone-visible.mjs` | **23/23**：可见系统 Edge（非 headless）下验证 video 元数据 + Range 206 + 静音播放、HTML 内联脚本、XAML 渲染出 PNG、`.lnk` 表单真实点击保存落盘、`.exe` 只读属性页、子树真实行 + 刷新、存储器设备与挂载/信息子行、资源树 UI 增删往返、对比双栏 + 输入路径跳转、鉴权与跨源拒绝、UIA 识别 Edge 窗口、控制台 0 错 / 0 个 404。证据：14 张截图、`summary.json`、`uia-window.json`、`api-diff.json` 在 `tests/artifacts/acceptance/real-host/standalone-visible/`。对等轮未改该脚本；新的存储器工具栏按钮未被它逐项点击 |
| DSH 可见窗口 + UIA | `node tools/acceptance/dsh-visible.mjs` | **56/56**：隔离 `DSH_HOME` + 临时 `USERPROFILE`，真实 UI 进入 IDE；10 个 provider、3 个工具、`Wispkit 资源管理` + `Wispkit 设置` 面板、命令/菜单；默认打开 markdown/mermaid/image/html/xaml/video/`.lnk`/`.exe`（全高主题中文 iframe、Mermaid SVG）；`note.txt` 不被劫持；资源树 CRUD + 资源管理器添加 + `.WispkitView/resource-tree.json` + 缺失清单提示；存储器卡片/根外按钮禁用；3D/子树/对比工具（主题可读）；Markdown/HTML 相对与 `vscode://file/` 链接 IDE 内打开；设置默认开启 IDE 内链接；资源管理器/标签右键菜单；先切文本再重新用 Wispkit 打开；Markdown 编辑经 DSH Host 桥保存；命令面板；刷新；UIA 窗口 + 后代节点。证据：`summary.json`（56 步 / 56 通过）、截图、`uia-window.json` 在 `tests/artifacts/acceptance/real-host/dsh-visible/`。运行日志仅记录到已知的上游 `open.ensure` 500；所有步骤通过，浏览器控制台错误为 0 |

第四轮真机验收发现并修复了 4 个独立端缺陷（详见内部记录 §6.8）：页面桥脚本晚于运行时脚本且覆盖 `msg.path`（`view.ts`）、二进制属性页 CSP 缺 `connect-src 'self'`、存储器视图子行类型与存储模型不一致、对比视图缺 `navigate/up/refresh` 且右栏根目录越出白名单；代码审查又补齐：`compare.read` 子目录不改写栏根、HTML 视图桥在用户 head 脚本/用户 CSP 之前、独立只读页不渲染解锁按钮、子树行 `parentPath` 为父目录；新增回归测试 `tests/unit/adapters/inbound/http/view-shell.test.ts`（7 条）。**对等轮（2026-12-28）** 把共享独立端路由挂载到 DSH `/wispkit`、将资源树路径统一为 `.WispkitView/resource-tree.json`、补齐 DSH 面板/ provider / 菜单/命令与独立端补项（`/api/health`、`/api/storage`、`/api/wispkit-view`、`ensure`、`basePath`、`requestSource`、`renderXaml`、`binary.openTarget`、Markdown `data-line` 注入、HTML 沙箱）；新增覆盖包括 `tests/contract/http/dsh-host.test.ts`（17 条）、`tests/unit/adapters/inbound/http/message-extras.test.ts`（7 条）以及扩展的 router / markdown-render 套件。仍保留的边界：Linux / macOS 真机未跑、VS Code 深度交互（如编辑保存、drawio、拖拽）未逐项覆盖、DSH Web 形态没有 Electron 原生快捷键、DSH HTML 在无同源 API 的沙箱中运行、独立端 / DSH 资源树仍无占位符、文件夹状态警告与外部编辑监听。验收脚本不替代 `tests/unit`、`tests/contract` 与 `tests/e2e` 日常门禁。

**第四轮视觉复核**（逐张检查 64 张截图与 UIA/JSON）确认三宿主核心画面真实渲染、无黑屏/错误页/重复截图；同时登记以下非阻断现象：1.71.2 缺少内置 Mermaid 预览扩展，`.mmd` 按设计降级为源码并在页内说明，Markdown 里的 Mermaid 显示为代码块，且该版 UIA 只暴露窗口级节点（内容证据以 raw CDP 截图为主）；VS Code `.mmd` 2D 视图在示例 `graph TD; A-->B; B-->C;` 上渲染正常，但徽标显示 `Flowchart · 0 nodes`（示例的单行分号写法未被 Wispkit 自身解析器识别，不影响 VS Code 的 Mermaid 渲染）；独立端 `.lnk` 保存后状态栏与磁盘已更新、顶部字段需刷新页面才更新；独立端对比在左侧根等于允许根时左右两栏显示同一目录；DSH 落地页上游 `open.ensure` 偶发 500（不阻断流程），3D 演示图存在节点标签重叠与浅色主题下路径输入框对比度偏低；各宿主存在中英文混排。

## XAML 渲染器（`tools/xaml-render`）

独立的 .NET 工程，产物随 VSIX 分发：

```powershell
cd tools\xaml-render
dotnet build -c Release
```

- **framework-dependent**（几百 KB）；运行时需要 .NET 10 Windows Desktop 运行时。
- 扩展与渲染器之间是**进程边界**，契约为：
  ```text
  <renderer> render <in.xaml> <out.png> [--assembly <dll>]...
  ```
- 渲染策略与覆盖面见 [xaml-render/README.md](../tools/xaml-render/README.md) 与 [results-real.md](../tools/xaml-render/results-real.md)。
- 改了渲染器必须重新 `dotnet build -c Release` 再打包，否则 VSIX 里还是旧二进制。独立宿主按其工作目录查找 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe`，走同一套进程契约。

## 打包与安装

```bash
npm run package
```

> **打包脚本会把相对链接改写为绝对 GitHub URL**：三语 README 里有 `README.zh-CN.md`、`docs/architecture.md` 这类**相对链接**；`package.json` 的 `repository` 指向 `https://github.com/isharrrry/wispkit.git`，脚本显式传 `--baseContentUrl https://github.com/isharrrry/wispkit/blob/master --baseImagesUrl https://github.com/isharrrry/wispkit/raw/master`，让这些链接在扩展详情页仍可点。仓库迁移时两个参数要一起改。本页早先的版本写的是 Gitee 参数，已不是脚本当前行为。

`.vscodeignore` 排除了以下内容（直接决定 VSIX 里有什么）：

| 排除项 | 原因 |
|---|---|
| `src/**`、`tests/**`、`out/node/**`、`out/dsh-plugin/**`、`out/wispkit-cli/**`、`**/*.map` | 源码、测试、tsc 的 ESM 分片与 DSH / CLI 暂存包不进包；VS Code 运行时只需要 esbuild 打出的 `out/extension.cjs` 与 `out/web/` 下的浏览器产物，CLI 需要 `out/wispkit.cjs` |
| `packages/**`、`media/**`、`dist/**`、`archive/**`、`tools/*.mjs`、`tools/acceptance/**` | DSH 发布壳（`wispkit-dsh`）不随 VSIX 分发；`media/` 只留手写源码；发布物、归档与验收/门禁脚本不进包 |
| `docs/nodejs-spec-refactor.zh-CN.md` | 内部工程记录，仅中文，不随包分发 |
| `.vscode/**`、`.github/**`、`.agent/**`、`archive/**`、`tests/artifacts/**`、`.WispkitView/**`、`ws/**` | 开发期资产（含归档的重构前自检扩展） |
| `eslint.config.mjs`、`esbuild.mjs`、`tsconfig.json`、`tsconfig.tests.json`、`vitest.config.ts`、`.dependency-cruiser.cjs`、`*.vsix`、`tools/*.mjs` | 构建与门禁配置（测试用的 tsconfig 现已排除出 VSIX） |
| `tools/xaml-render/{obj,bin/Debug,publish,samples,out}/**`、`*.ps1`、`*.md`、`Program.cs`、`*.csproj` | 只保留渲染器的 Release 产物 |
| `demo/**` | 演示数据（约 5 MB）不进包 |
| `panzoom.bak`、`contrib.bak` | 历史备份 |

当前产物（用 `npm run package` 实测，输出 `dist/wispkit-0.2.20.vsix`；`archive/vsix/` 下的历史 VSIX 不被覆盖）：**77 个归档文件，2.99 MB**（`DONE Packaged: … (77 files, 2.99 MB)`；vsce 汇总：`docs/` 33 个文件、`out/` 27 个、`resources/` 1 个、`tools/` 5 个）。`docs/` 里是 28 篇随包分发的 Markdown（9 主题 × 3 语 + 仅中文的开发笔记）加 5 张截图；文档增加时计数会变。`out/` 里是 `extension.cjs`、`wispkit.cjs` 与 `out/web/` 下 25 个浏览器/静态文件；`packages/`、`out/node/`、`out/dsh-plugin/`、`media/`、`tests/`、`src/`、内部重构记录与 `tsconfig.tests.json` 都不在包里。三件发布物由 `npm run package:all` 统一写入 `dist/`：`wispkit-0.2.20.vsix`（77 文件 / 2.99 MB）、`wispkit-cli-0.2.20.tgz`（28 文件 / 约 1.5 MB：`wispkit.cjs` + `web/` 25 个文件 + 清单 + README）、`wispkit-dsh-0.1.0.tgz`（38 文件 / 约 1.6 MB：`host/core.js`、`host/pure.js`、`client.js`、`media/` 全部资源、`demo/`、清单、README）；根目录的 `CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md` 也被 `.vscodeignore` 排除。

本地安装：

```powershell
code --install-extension .\dist\wispkit-0.2.20.vsix --force
```

安装后**必须重载窗口**（或重启 VS Code）才生效。想确认安装真的更新了，不要只看时间戳——读取安装目录里的文件确认改动在里面：

```powershell
$ext = "$env:USERPROFILE\.vscode\extensions\harrrry.wispkit-0.2.20"
Test-Path "$ext\out\extension.cjs"
Test-Path "$ext\out\wispkit.cjs"
```

第四轮（最终布局整理）已通过 `tools/acceptance/vscode-gui.mjs` 把重构后的 VSIX 安装到隔离 `--user-data-dir` / `--extensions-dir` 的 VS Code 1.151.1、1.137.0 与 1.71.2 真实 GUI，打开 9 个自定义编辑器、2 个视图，并验证只读模式与重载后原生拦截；结果与截图见 `tests/artifacts/acceptance/real-host/vscode-*`。

在仓库检出里直接使用独立 CLI（先 `npm run compile`）：

```powershell
node .\out\wispkit.cjs --help
node .\out\wispkit.cjs open .\docs\architecture.md
node .\out\wispkit.cjs web --root .
```

包清单声明 `"bin": { "wispkit": "./out/wispkit.cjs" }`，所以全局安装或 `npm link` 后会以 `wispkit` 命令暴露同样的子命令。

## 验证纪律

1. **任何源码改动都跑 `lint` + `typecheck` + `check:arch` + `test`**；只改 CSS 类规则时也要盯着 esbuild 输出同步（`out/web/`）。
2. **断言要咬结果，不是咬「规则存在」**。仓库有真实教训：只断言「一条 CSS 规则被写进文件」通过了，真正的渲染缺陷却溜了过去；后来改成断言「点完之后场景里发生了什么」（例如「点保存真的把改动发出去了」「滑杆上下边距必须相等」）。
3. **webview 相关改动优先用真机自检**（`archive/selftest`），不要只跑 jsdom——jsdom 既不执行 CSP 也不加载第三方脚本。独立宿主跑 `npm run test:e2e`；DSH 插件跑它的 `selftest.mjs`，宿主集成变化时再跑隔离的真实 DSH 探针。
4. **安装后读文件核对**，不要以 `vsce package` 成功为准。
5. **3D 改动同时盯 bundle 与探针**：改了 `media/graph3d.js` 或 `src/application/graph3d/**` 后重跑 `npm run compile`，确认 `out/web/graph3d.js` 已更新（并运行 `npm run build:dsh` 重新 staging 到 `out/dsh-plugin/` 让它复制新 bundle），再跑 `tests/artifacts/e2e-graph3d/` 的入口、分栏、合并与相机探针。
6. **不要把这页的数字抄进代码或门禁**；本页计数均于 2026-12-26 在本工作区用 `npx vitest run --reporter=json`、`npm run typecheck`、`npm run lint`、`npm run check:arch`、`npm run test:e2e`、`node tests/dsh/selftest.mjs`、`node tools/docs-check.mjs` 与 `npx vsce package --out <TEMP>` 实测。
