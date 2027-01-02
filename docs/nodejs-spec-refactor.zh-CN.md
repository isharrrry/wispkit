---
type: Guide
title: NodeJS 规范重构：决策、破例登记与首切片落地
description: Wispkit 对 NodeJS 项目结构规范的适用性映射、四项已拍板决策、受控破例、收尾更新的能力矩阵与阶段路线
tags: [architecture, nodejs, refactor, decisions]
status: active
---

# NodeJS 规范重构：决策、破例登记与首切片落地

[中文]（本文为内部工程记录，仅中文；不作为用户手册）

> 基线：`master` @ `bfa3934`，工作分支 `refactor/nodejs-spec`。阶段 0 记录日期 2026-12-26；阶段 2（源码 ESM + VS Code CJS 双格式 + vitest 全量迁移 + `noUncheckedIndexedAccess`）随后在同一工作区完成；W0 共享基座与 Phase B（旧根 / 旧域 / 旧 shim / `src/test` 清零、`out/wispkit.cjs` 独立端、DSH 插件）随后完成；第一轮文档收尾同步见 §6.5；第二轮（独立端 `.lnk` 保存、tests-types 修复）见 §6.6；第三轮（独立端安全加固、禁用自定义工具执行、强化 E2E、DSH 探针更新）见 §6.7；第四轮「最终布局整理」见 §6.8。验证环境均为本机 Windows / Node v24.24.0 / npm 11.21.3。
> 规范依据：`项目结构规范-NodeJS.md`（仓库外只读参考，不在仓库内，故不作相对链接）。
>
> 本文把**已经落地的**、**只登记设计但未实施的**、**仅作规划未实测的**分开写。未实施或未验证的内容不得在下游汇报中写成已完成。阶段 0 / 阶段 2 / W0 / Phase B 的快照保留原样作为历史；§6.5 是第一轮、§6.6 是第二轮收尾的历史快照；§6.7 是第三轮（最终）收尾的当前实测快照；§一、§七、§八、§九已同步到当前状态。

## 一、结论摘要

| 项 | 阶段 0 时点状态与阶段 2 后当前状态 |
| --- | --- |
| 阶段 0：决策与能力登记、工具链与门禁 | 已落地。新增本文、`vitest.config.ts`、`.dependency-cruiser.cjs`，更新 `eslint.config.mjs`、`package.json` 与 `tools/docs-check.mjs`（仅把本文登记为中文内部文档）。阶段 2 未再改 `eslint.config.mjs`、`.dependency-cruiser.cjs`、`tools/docs-check.mjs`；`vitest.config.ts`、`package.json`、`package-lock.json` 有更新，见 §4.4 |
| 阶段 1 首个垂直切片 | 已落地 `storage`（存储器）域：`src/application/storage/`、`src/adapters/outbound/storage/`、`src/composition/`；旧 `src/storage/*` 改为兼容出口，由既有 VS Code 扩展代码经 `storageProvider.ts` 实际调用。阶段 2 仅给 `src/extension.ts`、`src/storageProvider.ts` 等旧文件补 ESM 相对导入后缀，行为未改 |
| 决策 1：跨业务包规则 | 已写进 ESLint / dependency-cruiser 实际规则；当前只有一个新业务包，尚无用例层跨业务组合的真实生产用例。阶段 2 规则未改 |
| 决策 2：源码 ESM + VS Code CJS 双格式 | 阶段 0 时只登记设计；**阶段 2 已实施**：`"type": "module"`、`module: NodeNext` + `moduleResolution: NodeNext` + `verbatimModuleSyntax: true`，全仓相对导入带 `.js`；tsc 产出 ESM 到 `out/`；esbuild 把同一份 ESM 源码打成 CJS 单文件 `out/extension.cjs`，`package.json#main` 指向它；9 个 webview 仍 IIFE。旧版 VS Code 真机未验证 |
| 决策 3：采用 vitest | 阶段 0 时仅新测试 66 条跑在 vitest 3.2.4 上；**阶段 2 全量迁移完成**：当时旧 75 文件 / 1,225 条 + 新 10 文件 / 66 条 = 85 文件 / 1,291 条全部在 vitest 下通过；mocha、`@types/mocha`、`.mocharc.json` 已删除；`npm test` = 编译 + `vitest run`。随后 W0 增至 89 / 1,315，Phase B 清零旧树后为 141 / 1,616；第二轮新增 `tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条至 142 / 1,621；第三轮新增 `tests/contract/http/security.test.ts` 21 条安全契约，当前为 **143 文件 / 1,640 条**（unit 138 / 1,596 + contract 5 / 44），全部通过，见 §6.4、§6.7 |
| 决策 4：本轮范围 | 阶段 0 范围是阶段 0 + `storage` 首个切片，不改用户可见行为、不改版本号；阶段 2 是用户另行拍板的追加批次，当时只同步了 `build-and-verify` 三语与三语 README。**三轮收尾同步已完成**：第一轮把各主题与本文能力矩阵对齐到重构后实测；第二轮按独立端 `.lnk` 保存与测试类型修复更新（§6.6）；第三轮按安全加固、E2E 强化与 DSH 探针更新所有相关文档（§6.7）。版本号仍为 0.2.20 |
| 全仓 ESM / 双格式大迁移（EX-05） | 阶段 0 时未实施；阶段 2 已按决策 2 落地，并作为长期受控双格式破例保留登记（源码统一 ESM、VS Code 入口 CJS 产物、webview IIFE） |
| 旧 mocha → vitest 全量迁移（EX-04） | 阶段 0 时未实施；阶段 2 完成 runner 统一（旧 1,225 条全部改由 vitest 运行，当时无删除）；Phase B 把旧树迁入 `tests/unit/regression/**` 时 3 个重复文件退役、另去掉 1 条已删旧 shim 的 Buffer 契约，回归集为 72 文件 / 1,202 条；合入新树与契约后总计 141 / 1,616；第二轮新增 `binary-save.test.ts` 5 条至 142 / 1,621；第三轮新增 `security.test.ts` 19 条，当前为 **143 文件 / 1,640 条**全部通过，无跳过 |
| `noUncheckedIndexedAccess` + `verbatimModuleSyntax`（EX-06） | 阶段 0 时未开启；阶段 2 已开启并清零：`npx tsc --noEmit` 从 699 个错误修到 0，两个开关保持开启 |
| W0 共享基座与集成基础设施（2026-12-26 追加） | **已落地**：`src/application/shared/{bytes.ts,path-ops.ts,system-terminal.ts,i18n/**,media/{formats,parse}.ts}`、`src/ui/{shared/html.ts,shared/links/{target,rewrite}.ts,webview/{csp,i18n}.ts}`、`src/adapters/inbound/vscode/webview/{link-open,nonce}.ts`、`src/adapters/outbound/system/{node-path-ops,system-open}.ts`；旧 `src/i18n/**`、`src/util/**`、`src/media/{csp,formats,parse}.ts`、`src/resourceTree/systemTerminal.ts` 共 22 个旧文件留薄 shim；depcruise 修订适配器规则并纳入 `src/ui`，ESLint 新增 `src/ui/**` 浏览器安全 strict 规则；全量测试 **89 文件 / 1,315 条**通过（旧 1,225 + 前期新树 66 + W0 新增 24）。详见 §4.5、§6.3 |
| I1 集成 + Phase B 清零（2026-12-26 追加） | **已落地**：`src/composition/vscode.ts` 唯一组合根 + `src/adapters/inbound/vscode/entry.ts`（物理 14 行：4 行注释 + 8 行代码，仍 ≤30）薄入口，esbuild `out/extension.cjs` 改从 entry 构建；subtree/compare/resource-tree/storage 四域生产收口到新入站与域工厂（补齐真实 `SubtreePanelHost`/`ComparePanelHost`、`silent`/`external` 工具真实子进程、`storage` 入站、`openWith`/`viewTypeFor` 入站）；**旧根 `*Provider.ts`、`src/config.ts`、`src/extension.ts`、`src/mediaActions.ts`、`src/binaryView/**` 与旧域目录 `src/{compare,executable,graph3d,html,i18n,image,markdown,media,mermaid,readonly,resourceTree,shellLink,storage,subtree,util,video,xaml}` 全部删除**，`src/` 顶层仅 `application/ adapters/ composition/ ui/ main.ts`；旧测试全部迁 `tests/unit/regression/**`（72 文件，旧 1,225 中 3 个重复文件退役），`src/test/**` 删除，`tests/setup.ts` 就位；`vitest.config.ts` include 收口 `tests/**/*.test.ts`，新增 `tsconfig.tests.json` + `typecheck:tests`，`check:arch` 改 `depcruise src`；独立 Web（HTTP handlers）legacy import 全部改到新树，`packages/wispkit-dsh/scripts/build.mjs` 打包路径改新 `out/node/application/...`。全量 **141 文件 / 1,616 条**通过；详见 §6.4 |

| 收尾同步：独立端 + DSH 插件 + 安全加固 + 三语文档（2026-12-26，含第三轮更新） | **已落地**：独立本地 Web/CLI `out/wispkit.cjs`（`open`/`web`/`serve`、回环 + token + realpath 白名单、共享前端经 `/api/message`）；第三轮安全加固：所有 `subtree.fileAction` 源/目标、`saveText`/`newFile`/`newFolder` 父目录、`/view`、`graph3d.refresh` 的 `filePath`、`systemTerminal` folder、本地 `openExternal`/`copyPathToClipboard` 都做 `realpath` + 根校验；rename/new 名称拒绝分隔符/`..`/绝对路径/NUL；写入拒绝符号链接目标；`newFile`/`newFolder` 拒绝已存在目标；服务保留目录 `.wispkit` 拒绝用户文件写入；JSON 请求体上限 2 MiB → 413；Mermaid 标题/源码转义防 `</script>`/HTML 注入；**独立端彻底禁用自定义工具执行**——`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 配置、不展开模板、不启动进程；`.lnk` 保存仅 Windows 可用（5 条单测 + Windows 真机 smoke `notepad` → `calc`，非 Windows 明确报错）；E2E 强化并针对最终源码复跑通过（11 阶段：子树真实行 `rows > 0`、资源树完整 `addGroup → rename → export → import → remove`、`emulateMedia` 主题；`/favicon.ico` 回 204，打印 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`）；`tests/dsh/selftest.mjs` 自检 **23/23**（新增 `/wispkit/api/list?root` 根外与符号链接/junction 逃逸拒绝），v2 汇总 16/16，上游 editable 探针 16/16；`typecheck` 两段 0 错；三语用户手册对齐当前实测（**143 文件 / 1,640 条**、VSIX **93 files / 2.99 MB**、958 条消息键、docs-check 26 docs / 8 topics × 3 languages）。详见 §6.7、§八；未验证边界见 §九 |

## 二、适用性判断与 Wispkit 映射

### 2.1 适用性判断

- Wispkit 是一个 VS Code 扩展：扩展宿主跑在 Node 中（可访问 `vscode` API），另有多份浏览器 webview 前端、一个随扩展分发的 .NET XAML 渲染器；规模远超规范 §1 的 5k 行阈值，且明确规划多宿主（VS Code、独立本地 Web、`dsh-ide-code` 插件）。
- 规范面向「Node 20+ / TypeScript / ESM 核心业务 + HTTP/CLI 双入站 + 可替换数据库」。Wispkit 当前**没有** HTTP 服务、CLI 入站、数据库或通知发送；它的「外部技术」是 `vscode` API、Node 文件/子进程、PowerShell/CIM、`mount`、浏览器 DOM、.NET 进程。因此不能把规范当作现成模板整体套用，而是把它的**核心原则**映射到宿主无关的业务规则、端口与适配器上。
- **适用部分**：`application` 纯业务规则与不变量、出站端口依赖倒置、唯一组合根、目录与导入边界、契约/单元测试分层、破例登记。
- **不适用或需改写部分**：浏览器 webview UI 不属于 NodeJS 规范覆盖范围（按同样依赖倒置另登记，见 EX-02）；HTTP 入站（§6）、CLI 入站（§7）、事务/UnitOfWork（§5.2）与数据库契约当前无对应实现，只作为未来宿主的约束；规范 §10 示例中与 §9.3 冲突的跨包条目按用户决策 1 裁决；§3.1 的统一 ESM 与 VS Code 兼容的 CJS 产物按用户决策 2 作为受控双格式破例。
- **落地策略**：绞杀者式增量迁移。新代码一律进 `src/application`、`src/adapters`、`src/composition` 并接受新门禁；旧 `src/*` 目录按域逐个切片迁入，旧文件以兼容出口委托新核心，避免一次性大迁移导致旧 1,225 条测试或扩展启动失效。

### 2.2 R1–R8 总则映射

| 规则 | 规范要求 | Wispkit 映射与本轮状态 |
| --- | --- | --- |
| R1 内外分离 | 业务规则与外部技术分目录 | `storage` 的树组装/容量规则/卷分类在 `src/application/storage/model.ts`；PowerShell/CIM、`/proc/mounts`、`/sys/block`、`mount` 等外部技术全部在 `src/adapters/outbound/storage/`。**已落地**（仅该切片） |
| R2 按业务模块聚合 | 同一模型用例放同一业务包 | 新增单数业务包 `storage`，含模型、`ListStorage` 用例、DTO、错误、端口与唯一出口。其余旧域仍按历史目录组织，**未迁移** |
| R3 依赖倒置 | 核心定义接口，适配器实现 | `StorageProbe` 接口在 `src/application/storage/storage-probe.ts`；`WindowsStorageProbe` / `LinuxStorageProbe` / `DarwinStorageProbe` 在出站适配器 `implements StorageProbe`；`ListStorage` 只依赖端口。**已落地** |
| R4 组合根与集中装配 | `composition` 是唯一的**跨宿主集中装配根**，只有 `composition/`、`main.ts` 与宿主薄入口做跨层装配与启动委托；**不是**「全仓唯一 `new` 具体对象的地方」——适配器内部仍会 `new` 自己持有的轻量对象（如进程执行器、辅助结构），并可按同方向互引（出站之间、入站复用 `ui` 纯逻辑）；受规则检查的是依赖方向：适配器不得反向依赖 `composition`（EX-01 的 `entry.ts` 例外），`application`、`ui` 不依赖 `adapters`/`composition`，入站不直接依赖出站具体实现。`application/resource-tree` 仍有模块级运行时绑定（EX-07），属受控残余风险 |
| R5 核心零技术依赖 | `application` 不依赖框架、驱动、`node:http`/`node:fs`、`process.env`、`console` 等 | `src/application/**`（含 W0 迁入的 `shared/{bytes,path-ops,system-terminal,i18n,media}`）经 ESLint `strictTypeChecked` + `no-restricted-imports/globals/properties/syntax` + `no-console` 与 dependency-cruiser 双重约束；depcruise 的 `core-no-node-builtins` / `core-no-external-runtime` / `core-no-ui` 拦截 Node 内置、真实 `node_modules` 包与 `application → ui` 反向依赖；ESLint 另拦截直接 `process.env`、`console`、`Buffer` 及 `globalThis` 别名入口。W0 的 `bytes.ts` 用纯 `Uint8Array` / `DataView` / `TextEncoder` 替代 `Buffer`；`path-ops.ts` 只定义端口，Node 实现在 `adapters/outbound/system/node-path-ops.ts`。**已落地（新树）** |
| R6 边界可强制 | ESLint + dependency-cruiser 机械检查 | 阶段 0 已用临时副本/临时双包探针实测 application 禁 Node/外部包/跨包越权/globalThis；W0 追加在 OS TEMP 副本实测：`src/ui` import `vscode`、`node:fs`、adapter、composition、深导入业务包全部被 depcruise 拦截，`application` 反向 import ui 与 adapter 被 `core-no-ui` / `only-composition-composes-adapters` 拦截，`inbound→outbound` 被 `inbound-no-outbound` 拦截，adapter 同方向互引与 ui 经 shared 导入正常放行；ESLint 的 `src/ui` 探针拦截 `process` / `Buffer` / `globalThis` / `vscode` / `node:fs` / adapter / composition 导入（原始数字见 §6.3），ui 深导入业务包由 depcruise 权威拦截（ESLint 该探针 0 报错，已登记取舍）。正常新树 0 违规，探针均在 OS TEMP 并已删除。depcruise 是解析后模块边界的权威，ESLint 是语句级快速失败，二者均非运行时沙箱。**已落地（阶段 0 + W0）** |
| R7 规模化阈值 | 超阈值才拆、未到不提前拆 | `storage` 包 6 个文件；`use-cases.ts` 1 个用例约 15 行；`container.ts` 约 25 行；均未触阈值，未提前拆子目录。阈值目前靠评审，**未做自动计数门禁** |
| R8 破例登记 | 偏离必须进破例表 | 见 §五破例登记表 EX-01–EX-07。**已登记** |

### 2.3 §3–§11 映射

| 章节 | 规范要点 | Wispkit 本轮落地 / 差异与未实施 |
| --- | --- | --- |
| §3 标准目录结构 | `application` / `adapters/inbound,outbound` / `composition` / `main.ts` / `tests/{unit,contract}` | 已建 `src/application/storage`、`src/adapters/outbound/storage`、`src/composition/{config,container}.ts`、`tests/unit/{application,adapters}`、`tests/contract/outbound`。**未建** `adapters/inbound`（VS Code 入口仍是旧 `src/extension.ts`）、根 `src/main.ts`、`eslint.config.js`（仓库沿用 `.mjs`）。`package.json` 已声明 `"type": "module"`（阶段 2），见 §3.1 行与 EX-05 |
| §3.1 强制约定 | `"type":"module"` 全项目统一 ESM；`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、`moduleResolution: bundler/node16`；类型导入用 `import type`；`main.ts` ≤30 行 | **阶段 2 已实施**：`package.json` 声明 `"type": "module"`；`tsconfig.json` 为 `module: NodeNext`、`moduleResolution: NodeNext`、`verbatimModuleSyntax: true`、`noUncheckedIndexedAccess: true`、`strict: true`、`target: ES2020`、`types: ["node", "vitest/globals"]`。全仓相对导入补 `.js` 后缀（含 `src/test` 与 `tests`：208 个 TS 文件中 141 个文件改写 409 处，另有 57 处原本已带后缀；49 处目录导入改为 `/index.js`），源码与测试里的 `__dirname` 32 处改 `import.meta.dirname`（`src/test/helpers/dom.ts` 同时改用 `createRequire(import.meta.url)` 替代 CommonJS `require`）。tsc 输出 ESM 到 `out/` 供测试 / Node 宿主；VS Code 入口由 esbuild 另行打为 CJS（EX-05）。无 ≤30 行 `main.ts`（EX-01） |
| §4.1/4.2 层职责与依赖方向 | `application` 不依赖 `adapters`/`composition`；入站不依赖出站实现；出站实现核心接口；`composition` 唯一同时依赖两者 | 新树由 depcruise 全部 11 条规则强制（完整表见 §4.2）：包括核心与适配器/组合根隔离、`core-no-node-builtins`、`core-no-external-runtime`、`adapters-only-via-core-index`、`inbound-no-outbound`、`only-composition-composes-adapters`、`adapters-no-composition` 与两条跨包规则。适配器只从 `application/storage/index.ts` 取端口/DTO/错误。**已落地（新树）**；入站适配器尚无新代码，旧 VS Code provider 不在新门禁范围（EX-03） |
| §4.3 `notification/` | 通知规则在 application，发送在出站，核心不出现厂商库类型 | 尚无通知业务包，**不适用 / 未实施**；未来通知不得从 vendor SDK 类型泄漏进新核心 |
| §5 异步模型 | 用例与端口返回 Promise；事务由用例经 `UnitOfWork` 声明；禁止 `Promise.all` 并发写；禁止 `setTimeout` 式重试 | `ListStorage.execute()` 为 `async` 返回 `Promise<StorageListing>`；`StorageProbe.probe()` 返回 `Promise<StorageSnapshot>`。核心无写操作、无事务、无并发写、无定时器重试（ESLint 禁用 `setTimeout/setInterval/setImmediate`）。适配器内 `Promise.all` 只用于并行**只读** `/sys/block/*/removable`，不属于核心层。**已落地** |
| §6 HTTP 入站 | 路由只做校验/映射/呈现；业务异常集中映射；禁止框架类型进核心 | 当前无 HTTP 入站。未来独立本地 Web/HTTP 宿主必须新增 `adapters/inbound/http`，不得把 `Request/Response` 或框架类型带进 `application`。**未实施** |
| §7 CLI 入站 | CLI 是独立入站、共享容器；输出格式化在 presenters；退出码由 CLI 决定 | 当前无 CLI 入口。新核心无 `console`/人类可读输出拼接；`StorageEnumerationError` 不带退出码。未来 Node CLI 需复用同一 `Container` 并输出 ESM 产物。**未实施** |
| §8 组合根 | 配置读取并立即校验、返回不可变对象；适配器不读 `process.env`；普通工厂显式装配；支持 `dispose`/信号 | `src/composition/config.ts` 读取并冻结 `platform`（唯一注入的宿主运行时值），空值立即抛错；当前没有 storage 相关的环境变量配置，故未引入 env。`container.ts` 为普通工厂、无 DI 框架；适配器不读 `process.env`。容器目前不持有可关闭资源，未定义 `dispose`/`SIGINT`（无长驻进程）；未来接入长驻宿主时补。旧 VS Code 设置的读取仍在旧的 `src/config.ts`，**未迁移** |
| §9 命名与阈值 | kebab-case、单数业务包、固定角色文件、用例类 `execute`、`<技术><接口>`、`import type`；包出口只导出 DTO/用例/错误/端口；禁止跨包深导入与 barrel 转卖；循环必须重构 | 包名 `storage`；文件 `model.ts` / `use-cases.ts` / `dto.ts` / `errors.ts` / `index.ts` 加端口 `storage-probe.ts`；用例 `ListStorage.execute()`；适配器 `WindowsStorageProbe` 等（文件 `windows-storage-probe.ts` 等）。`index.ts` 只导出用例、错误、输出 DTO、原始快照类型与端口/快照类型，不转卖其它包、不导出纯函数实现。跨包规则按用户裁决实施（§三决策 1）；`shared/` 尚无两个以上业务包真实复用的原语，**故意不建空目录** |
| §10 边界强制 | `.dependency-cruiser.cjs` 目录级 + ESLint 语句级；四条命令全绿才合并 | 已新增 `.dependency-cruiser.cjs`、`vitest.config.ts`，重构 `eslint.config.mjs`；实际规则见 §四。**对规范示例的偏离按用户裁决**：不使用 `cross-package-via-foreign-index` 与禁止 `**/application/*/index.js` 的示例条目，改为允许经对方 `index.js`、拦截深层导入（§三决策 1） |
| §11 验收检查项 | V1–V11 | 逐项状态见 §2.4。V1–V6、V9、V11 已对新树落地；V7 因仅有一个宿主不适用；V8 三适配器共享契约已通过但 Linux/macOS 仅夹具驱动；V10 未达成（旧入口超 30 行，EX-01） |

### 2.4 §11 验收检查项逐项状态

| 编号 | 检查 | 本轮状态与证据 |
| --- | --- | --- |
| V1 | 核心层纯净 | 通过（新树）。`src/application/**`（含 W0 的 `application/shared/**`）无 `vscode`、Node 内置模块、真实外部包、框架/数据库/HTTP 客户端、`process.env`、`console`、`globalThis` 别名访问；depcruise 的核心内置模块与外部包拦截已由临时探针实测；W0 的 `bytes.ts` 纯 `Uint8Array`/`DataView`/`TextEncoder` 实现与迁移后的 `system-terminal.ts` / `media/*` 均在 `src/application` 严格规则与 depcruise 巡检内（§6.3）。旧 `src/storage/*`、旧路径 shim 不在 `src/application` 下 |
| V2 | 依赖方向 | 通过。阶段 0 基线 `npx depcruise src/application src/adapters src/composition --config .dependency-cruiser.cjs`：0 违规，14 模块 / 25 依赖；**W0 当前命令** `npx depcruise src/application src/adapters src/composition src/ui --config .dependency-cruiser.cjs`：0 违规，42 模块 / 48 依赖（规则修订见 §4.2、§4.5） |
| V3 | 无循环依赖 | 通过（同上，新树 + `src/ui` 共 42 模块 `no-circular` 0 违规）。旧代码循环依赖未审计 |
| V4 | 跨包隔离 | depcruise 的 `cross-package-deep-import` 与 `cross-package-index-only-from-use-cases` 对全部业务包文件（含嵌套 `use-cases/**`）负责跨包边界；ESLint 同步约束非用例文件与顶层 `use-cases.ts`，嵌套 `use-cases/**` 只保留技术禁用项、跨包以 depcruise 为权威。临时双包探针：嵌套 `use-cases/nested.ts` 同包 `../model.js`/`../use-cases.js` ESLint 0 违规；顶层 `use-cases.ts` 与嵌套 `nested-foreign.ts` 经对方 index 均放行；嵌套 `nested-deep.ts` 跨包深导入 ESLint 不拦截、由 depcruise `cross-package-deep-import` 拦截；`model.ts`/`dto.ts`/`errors.ts`/`port.ts`/`index.ts`（转卖）经对方 index 被 ESLint 与 depcruise 同时拦截。当前真实代码只有一个新业务包，**没有真实的跨业务调用可验证** |
| V5 | 可测试性 | 通过。`tests/unit/application/storage/*` 只注入内存假 `StorageProbe` 或直接测纯函数，不启动 HTTP、不连数据库、不启动子进程 |
| V6 | 换库零改动 | 对存储器的等价目标成立：Windows/Linux/Darwin 三个 `StorageProbe` 实现经同一 `ListStorage` 与共享契约驱动，用例层不改。未涉及 SQLite/Postgres 替换（本项目无数据库） |
| V7 | 双端共用核心 | 只有 VS Code 扩展宿主一个生产宿主；尚无 CLI/HTTP 入口，**未验证双端**。核心中无 `isCli`/`mode` 分支 |
| V8 | 接口真实一致 | 三个适配器均 `implements StorageProbe`，由 `tests/contract/outbound/storage-probe.contract.ts` 同一套契约驱动并通过。**边界说明**：契约测试为确定性门禁，通过构造器注入底层技术依赖（PowerShell 执行器、文件系统、`mount` 读取器）喂真实格式样本；真实 Windows 默认 PowerShell 路径另以编译产物实测（见 §六），Linux/macOS 真实 OS 路径**未实测** |
| V9 | 无类型偷渡 | 通过（新树）。`strictTypeChecked` + `no-explicit-any` 等全绿（阶段 2 起 `src/application/**`，W0 起再含 `src/ui/**`）；`application/**` 与 `src/ui/**` 无 `any`、无 `as unknown as` 跨边界断言；W0 的 bytes / path-ops / i18n / system-terminal / ui 代码无 `any` / `@ts-ignore`；原始快照由适配器解析为显式 DTO |
| V10 | 入口瘦 | **未达成**。尚无新 `main.ts`；旧 `src/extension.ts` 87 行，不是 ≤30 行的多宿主薄入口，登记 EX-01 |
| V11 | 破例留痕 | 通过。本文 §五登记 EX-01–EX-07 |

## 三、已拍板的四项决策与落地边界

### 决策 1：跨业务包规则（用户已拍板，不得再改）

**规则原文落地**：业务包默认自治；只有用例层确有跨业务组合需要时，才允许经对方业务包的 `index.ts` 公开出口（公开的用例、DTO、端口接口）跨包；禁止从别的业务包深导入 `model.ts` / `use-cases.ts` / 内部文件；禁止 `index.ts` 转卖它包；禁止跨包直接操作模型；出现循环依赖必须重构（抽 `shared/` 最小原语、依赖倒置端口或改用例归属）。

**对规范示例的裁决（已写入规则）**：

- 规范 §10.1 的 `cross-package-via-foreign-index`（禁止经其它业务包 `index.ts` 导入）与 §10.2 ESLint 示例中禁止 `**/application/*/index.js` 的条目，与 §9.3「每个业务包必须有 `index.ts` 作为对外唯一出口、只导出 DTO/用例/错误/端口」的正文自相矛盾。按用户决策：**这是对规范示例的纠正，不是对规范的静默偏离**；示例里的这两条不得原样复制。
- 实际 `.dependency-cruiser.cjs` 不含上述规则，拆成两条互补规则。`cross-package-deep-import`：任何业务包文件指向其它业务包时，目标只允许是对方 `index.ts` 或 `application/shared/`，禁止深导入 `model.ts` / `use-cases.ts` / `dto.ts` / `errors.ts` / 端口文件等内部实现。`cross-package-index-only-from-use-cases`：只有用例层——`application/<pkg>/use-cases.ts` 与未来按阈值拆分后的 `application/<pkg>/use-cases/**`——可以依赖其它业务包的 `index.ts`；`model.ts`、`dto.ts`、`errors.ts`、`index.ts`（含经 index 转卖他包）、端口等其它文件即使只经对方 index 也被拦截。`shared-no-business-rules` 另行禁止 `shared/` 反向依赖业务包；`no-circular` 拦截所有循环。
- 实际 `eslint.config.mjs` 同步了该方向（不删规范矛盾条目，而是修正其白名单）：`src/application/**/*.ts` 默认的 `no-restricted-imports` 禁止任何父级跨包相对导入（含对方 `index.js`），只保留 `shared/` 与由专门规则处理的 `adapters`/`composition`。顶层 `src/application/*/use-cases.ts` 单独放宽为允许经对方 `index.js` 或 `../shared/...`，仍拦截深导入。嵌套 `src/application/*/use-cases/**/*.ts` 则只保留技术禁用项（`vscode`、`node:*`、外部包、显式 `adapters`/`composition` 相对路径、非相对导入），**不套父级跨包相对正则**：纯语法正则无法可靠区分同包 `../model.js`、`../use-cases.js` 与跨包 `../../<other>/...`，此前共用放宽规则曾误拦同包父级引用。嵌套层的跨包边界完全交由 depcruise 的 `cross-package-deep-import` 与 `cross-package-index-only-from-use-cases` 负责，ESLint 在嵌套层不拦截跨包深导入是受控取舍。ESLint 整体是语句级快速失败，不写复杂路径归一正则；例如 `./../../adapters/...` 之类非规范相对路径的解析后拦截以 depcruise 为权威。已有真实 storage 文件无嵌套 `use-cases/` 目录且不依赖跨包，规则通过临时双包探针验证。
- 当前 `application/storage/index.ts` 只导出本包用例、错误、输出 DTO、端口与快照类型；没有转卖其它包。真实跨包正向用例仍要等第二个真实业务包出现；本轮临时双包探针仅证明门禁按上述三种情形工作，不代表生产已有跨包协作。

### 决策 2：VS Code 兼容采用双格式（源码 ESM；VS Code 入口 CJS 产物；Node 宿主 ESM；webview IIFE）

**目标设计（已拍板，登记为对 §3.1「全项目统一 ESM」的受控破例 EX-05）**：

1. 仓库源码最终统一为 ESM：`package.json` 声明 `"type": "module"`，TypeScript 使用 NodeNext（或等价的 ESM 解析），全仓源码只写一种模块语法，不混写 `import` 与 `require`。
2. VS Code 扩展入口由**同一份 ESM 源码**经 esbuild 打成 CJS 产物（如 `out/extension.cjs`，`package.json` 的 `main` 指向 `.cjs` 或经验证等价的方案），保留对旧 VS Code 版本的兼容；不在源码里维护 CJS/ESM 两份实现。产物使用明确的 `.cjs` 等边界扩展名，避免与 ESM 产物形成隐式双实例。
3. Node CLI / HTTP / DSH Host 等 Node 宿主使用 ESM 产物，共享同一 `application` 核心与 `composition`。
4. 浏览器 webview 前端继续由 esbuild 打成 IIFE（当前 `esbuild.mjs` 的 9 个浏览器 bundle），不适用 Node 模块规范，见 EX-02。

**阶段 2 实施结果（2026-12-26 实测）**：仓库已统一 ESM：`package.json` 有 `"type": "module"`、`"main": "./out/extension.cjs"`；`tsconfig.json` 为 `module: NodeNext` + `moduleResolution: NodeNext` + `verbatimModuleSyntax: true`；全仓相对导入带 `.js`，测试里 32 处 `__dirname` 改 `import.meta.dirname`；`src/test/helpers/dom.ts` 改用 `createRequire(import.meta.url)` 替代对 CommonJS `require` 全局的引用（`src/test/shellLinkOpen.test.ts` 里仅剩的 `require(` 字样是测试夹具要写入子进程的字符串内容，不是源码里的 CJS 调用）。`tsc -p ./` 输出 ESM 到 `out/`（其中 `out/extension.js` 是 ESM，但不再是 `main`；`.vscodeignore` 排除 `out/**/*.js`，所有 tsc ESM 分片不进 VSIX）。`esbuild.mjs` 新增扩展目标：entry `src/extension.ts`、`bundle: true`、`format: 'cjs'`、`platform: 'node'`、`target: 'node18'`、`external: ['vscode']`、outfile `out/extension.cjs`（820,989 字节），其余全部内联；产物里的 `require()` 参数只有 `vscode` 与 Node 内置模块（`crypto`、`node:crypto`、`child_process`、`node:child_process`、`fs`、`node:fs`、`node:fs/promises`、`node:os`、`node:path`、`node:url`、`node:util`），不依赖 `node_modules`。9 个 webview bundle 仍为 IIFE。用 Node 以 `Module._load` 桩替换 `vscode` 后 `require('./out/extension.cjs')` 成功加载，导出 `activate`、`deactivate`、`viewTypeFor` 三个函数，证明该 CJS 单文件可被 CJS 宿主加载。**未验证**：本机没有 VS Code 1.71，也没有启动真实 VS Code 扩展宿主做激活 / 视图烟测；1.71 自带 Node 16.14 对 `target: 'node18'` 产物的真机兼容性未实测（详见 §六、§九）。

### 决策 3：采用 vitest；旧 mocha 是否迁移由本轮判断

- **采用 vitest**：新增 devDependencies `vitest@^3.2.4`、`dependency-cruiser@^18.9.1`，无新增运行时依赖。安装时 registry 的 `vitest@latest`（5.1.2）依赖 `vite@8.4.6`，其 optional peer `esbuild@^0.27.0 || ^0.28.0` 与仓库既有 `esbuild@0.24.0`（webview 打包）冲突，`npm install` 报 `ERESOLVE` 失败；为不改变现有浏览器 bundle 构建基线，选用 registry 可用的稳定版 `vitest@3.2.4`（实际解析到 `vite@7.3.8`）。`vitest.config.ts` 显式 `pool: 'forks'`：本机默认 pool 关闭时会报 `close timed out after 10000ms`，显式 forks 后约 4 秒内干净退出，exit 0。
- **阶段 2 已全量迁移到 vitest（EX-04 关闭）**：旧 `src/test/**/*.test.ts` 75 个文件 / 1,225 条原地保留，不再由 mocha 运行，而由 vitest 直接运行 TS 源。`vitest.config.ts` 的 `include` 纳入 `tests/unit/**/*.test.ts`、`tests/contract/**/*.test.ts`、`src/test/**/*.test.ts`；`globals: true`（旧测试沿用全局 `describe`/`it`/`afterEach`）；`setupFiles: ['./src/test/setup.ts']`（每个测试文件前 `setLocale('zh-cn')`，基线语言与旧 mocha `--require ./out/test/setup.js` 一致）；`environment: 'node'`、`pool: 'forks'`、`clearMocks`/`restoreMocks`、30s 超时。`mocha`、`@types/mocha` 已从 devDependencies 删除，`.mocharc.json` 已删除，`npm test` 改为 `npm run compile && vitest run`。`tsconfig.json` 以 `types: ["node", "vitest/globals"]` 为旧测试提供全局类型；`out/node/**` 的 ESM 编译产物仍由 tsc 生成，但 `npm test` 运行的是源码。
- **迁移只做了 ESM / runner 必需的最小改动，不删不改语义**：75 个旧文件的相对导入补 `.js` 后缀；测试里的 30 处 `__dirname` 改 `import.meta.dirname`；`src/test/helpers/dom.ts` 的 `new Function(..., require)` 改用 `createRequire(import.meta.url)`；`src/test/graph3dProviderContract.test.ts` 里锁定源码导入契约的字符串由 `from './graph3d/nodeImages'` 改为 `from './graph3d/nodeImages.js'`（ESM 后缀导致的唯一语义等价字面量更新；旧测试 1,225 条数量不变，无 `skip`/`only`/删除/弱化断言）。另因开启 `noUncheckedIndexedAccess`，测试中对已由前置断言保证存在的下标访问使用非空断言，或新增 `assert.ok(...)` 收窄；测试没有用 `any` 绕过类型检查。
- 新测试仍全部在 `tests/unit/**` 与 `tests/contract/**`（10 个文件 / 66 条），由 vitest 直接运行 TS 源；首切片的双覆盖仍在：新 `tests/unit/application/storage/model.test.ts` 与保留的旧 `src/test/storageModel.test.ts` 都覆盖存储器模型/解析行为，两者现在跑在同一 runner 上，分别守护新核心与旧兼容出口。新单元测试还覆盖 `ListStorage` 用例、三个适配器的行为/解析分支与组合根，共享契约套驱动三个出站实现。
- **合并运行结果**：`npx vitest run` 与 `npm test` 均为 `Test Files 85 passed (85)`、`Tests 1291 passed (1291)`（旧 `src/test` 75 文件 / 1,225 条 + `tests/**` 10 文件 / 66 条），退出码 0。后续域迁移可继续删旧文件并用新树测试接替，但 runner 已统一，不再有双 runner 过渡。

### 决策 4：本轮范围

阶段 0 的原范围是完整落地阶段 0 + 阶段 1 首个垂直切片 `storage`；该时点未改构建链、`package.json#main`、用户手册数字。阶段 2 随后按用户追加拍板在同一工作区完成 EX-04/EX-05/EX-06：不改版本号与用户可见业务行为、不新增运行时依赖；与阶段 2 直接相关的 `docs/build-and-verify*.md` 三语、三语 README、`.github/workflows/ci.yml` 与本文已同步，其余用户手册页面的历史测量数字未动（见 §一决策 4 行与 §九）。

## 四、工具链、门禁与首个垂直切片

### 4.1 新增 / 修改文件与职责

| 路径 | 类型 | 职责 |
| --- | --- | --- |
| `src/application/storage/model.ts` | 新建（自 `src/storage/model.ts` 迁入纯逻辑） | 领域纯数据与规则：存储设备/挂载点/信息节点类型与守卫、`formatBytes`、`driveTypeLabel`、Windows 快照 → 设备树、POSIX 挂载表 → 设备树、块设备名归一/展示名。零 import。`StorageMountNode` 原本 `extends ResourceFolderNode`，现独立声明同一结构（`type/id/name/path/children/sizeText/tooltipText`），避免核心反向依赖旧资源树业务包，运行时形状不变 |
| `src/application/storage/storage-probe.ts` | 新建 | 出站端口 `StorageProbe { probe(): Promise<StorageSnapshot> }` 与快照 DTO：`windows` 快照或 `posix` 挂载表 + 可选可移动集合 |
| `src/application/storage/dto.ts` | 新建 | 用例输出 DTO `StorageListing { devices: readonly StorageDeviceNode[] }` |
| `src/application/storage/errors.ts` | 新建 | 业务异常 `StorageEnumerationError`（只带消息，不带 HTTP 状态/退出码） |
| `src/application/storage/use-cases.ts` | 新建 | `ListStorage.execute()`：await 端口快照，按 `windows` / `posix` 分派到领域模型生成设备树 |
| `src/application/storage/index.ts` | 新建 | 业务包唯一对外出口：只导出 `ListStorage`、`StorageEnumerationError`、输出 DTO 类型、快照/端口类型及原始快照 DTO 类型；不导出纯函数实现，不转卖它包 |
| `src/adapters/outbound/storage/windows-storage-probe.ts` | 新建（自 `src/storage/windows.ts` 迁移 IO 与解析） | `WindowsStorageProbe implements StorageProbe`：真实 `execFile('powershell.exe', ...)` 跑 CIM 脚本；任何失败（调用失败或 JSON 解析失败）告警并退化到 `Get-PSDrive`；两次都失败抛 `StorageEnumerationError`，消息格式与原实现一致。导出脚本常量、编码、`runPowerShell`、`parseWindowsStorageSnapshot` 供兼容出口复用 |
| `src/adapters/outbound/storage/linux-storage-probe.ts` | 新建（自 `src/storage/posix.ts` 拆分） | `LinuxStorageProbe implements StorageProbe`：读 `/proc/mounts`，并行只读 `/sys/block/*/removable`；单个设备属性缺失/`/sys/block` 不存在时容错；`/proc/mounts` 失败原样上抛。导出 `parseProcMounts` |
| `src/adapters/outbound/storage/darwin-storage-probe.ts` | 新建（自 `src/storage/posix.ts` 拆分） | `DarwinStorageProbe implements StorageProbe`：执行 `mount` 读输出并解析；命令失败原样上抛。导出 `parseMacMountOutput` |
| `src/composition/config.ts` | 新建 | `readRuntimeConfig(platform = process.platform)` 校验非空并 `Object.freeze`，只暴露 `platform`；这是唯一读取宿主平台的地方 |
| `src/composition/container.ts` | 新建 | `buildContainer(config)` / `createStorageProbe(platform)`：win32 → Windows，darwin → Darwin，其余 → Linux；唯一 import 并实例化具体适配器的新树位置，返回 `{ listStorage: new ListStorage(probe) }` |
| `src/storage/model.ts` | 修改为兼容出口 | `export * from '../application/storage/model.js'`，并从适配器重导出 `parseMacMountOutput` / `parseProcMounts`；旧导入方与旧测试的导出面保持不变 |
| `src/storage/windows.ts` | 修改为兼容出口 | 重导出脚本、`encodePowerShellCommand`、`runPowerShell`、`parseWindowsStorageSnapshot`；`enumerateWindowsStorage()` 经 `buildContainer({ platform: 'win32' })` → `listStorage.execute()` 返回 `StorageDeviceNode[]`（复制只读 DTO 为旧的可变数组签名） |
| `src/storage/posix.ts` | 修改为兼容出口 | `enumerateLinuxStorage()` / `enumerateDarwinStorage()` 分别经组合根注入 `'linux'` / `'darwin'` 后委托新核心 |
| `src/storage/enumerate.ts` | 修改为兼容出口 | 旧 `enumerateStorageNodes()`：`buildContainer(readRuntimeConfig())` → `listStorage.execute()`，平台分支仍在组合根，行为与原来 win32/darwin/其余 Linux 一致 |
| `src/storageProvider.ts`、`src/extension.ts` | 阶段 2 仅补 `.js` 导入后缀 | 阶段 0 时未改；既有生产路径保持原样：`activate` → `registerStorageView` → `StorageTreeProvider.load` → `enumerateStorageNodes()`（旧兼容出口）→ 新 `composition` / `ListStorage` / 适配器。界面文案与注册逻辑未动 |
| `vitest.config.ts` | 新建，阶段 2 更新 | 阶段 0：仅纳入 `tests/unit/**/*.test.ts`、`tests/contract/**/*.test.ts`；阶段 2 改为全量：`include` 增加 `src/test/**/*.test.ts`，`globals: true`，`setupFiles: ['./src/test/setup.ts']`；node 环境、`pool: 'forks'`、`clearMocks`/`restoreMocks`、30s 测试超时保持不变 |
| `.dependency-cruiser.cjs` | 新建 | 新树目录级边界，见 §4.2 |
| `eslint.config.mjs` | 更新 | 保留旧 `src/**/*.ts` 的 recommended 规则；对 `src/application/**/*.ts` 追加 strictTypeChecked 与核心禁用项，见 §4.2 |
| `package.json` / `package-lock.json` | 更新（阶段 2 再改） | 阶段 0：devDependencies 加 `vitest` / `dependency-cruiser`；scripts 增加 `typecheck`、`check:arch`、`test:unit`、`test:contract`，`lint` 改 `eslint .`。阶段 2：加 `"type": "module"`；`main` 改 `./out/extension.cjs`；`test` 改 `npm run compile && vitest run`；移除 `mocha`、`@types/mocha`；无 `dependencies`、版本号未改；`compile`/`watch`/`package` 入口保留。lockfile 由 `npm install` 同步（阶段 2 报告 `removed 42 packages`，不再含 mocha 条目），明细见 §六 |
| `tests/unit/application/storage/model.test.ts` | 新建 | 23 条：容量格式化/卷类型/守卫；Windows 树排序、分组、盘符挂载点、未挂载、网络/其他卷、关联表缺失兜底、可移动识别、名称回退；POSIX 块设备归组、网络挂载、过滤规则、真实设备顺序等 |
| `tests/unit/application/storage/list-storage.test.ts` | 新建 | 6 条：Windows 快照、POSIX 含/不含 removable、空快照不伪造 UI 行、重复调用不缓存、端口错误原样传播 |
| `tests/unit/adapters/outbound/storage/parsers.test.ts` | 新建 | 8 条：PowerShell JSON 容错解析与 UTF-16LE 编码；`/proc/mounts` 注释/CRLF/制表符/八进制转义；macOS `mount` 输出与 unknown 回退 |
| `tests/unit/adapters/outbound/storage/windows-storage-probe.test.ts` | 新建 | 6 条：CIM 成功；调用失败退化与 10s 超时；首选输出非法 JSON 也退化（保留旧语义）；两次失败/备用解析失败/非 Error 原因的错误消息与 stderr 摘要 |
| `tests/unit/adapters/outbound/storage/linux-storage-probe.test.ts` | 新建 | 4 条：removable 读取与过滤；单个属性缺失容错；`/sys/block` 不可读容错；`/proc/mounts` 失败不继续读 |
| `tests/unit/adapters/outbound/storage/darwin-storage-probe.test.ts` | 新建 | 3 条：`mount` 输出解析；空输出；命令失败传播 |
| `tests/unit/composition/container.test.ts` | 新建 | 7 条：`readRuntimeConfig` 冻结/默认平台/缺失校验；`buildContainer` 按 win32、darwin、linux、freebsd（回退 Linux）注入对应 `StorageProbe` 且每次实例独立 |
| `tests/contract/outbound/storage-probe.contract.ts` | 新建 | 共享端口契约：快照结构合法；`ListStorage` 只经端口消费且产出结构完整、ID 唯一、预期设备与挂载点齐全；重复探测等价。文件本身不匹配 `*.test.ts`，不单独计数 |
| `tests/contract/outbound/{windows,linux,darwin}-storage-probe.contract.test.ts` | 新建 | 三个适配器各 3 条，分别调用同一契约；新增第四个平台实现时必须追加一行调用 |
| `tools/docs-check.mjs` | 更新 | `CHINESE_ONLY` 内部中文文档集合加入 `nodejs-spec-refactor`，让本文与 `development-notes` 一样不被要求三语对照；不改变其它文档检查规则 |
| `docs/nodejs-spec-refactor.zh-CN.md` | 新建 | 本文 |

### 4.2 门禁规则实际内容与偏离说明

**dependency-cruiser（`.dependency-cruiser.cjs`）**，巡检 `src/application src/adapters src/composition src/ui`：

| 规则名 | 约束 |
| --- | --- |
| `core-no-adapters-or-composition` | `application` → `adapters|composition` 禁止 |
| `core-no-node-builtins` | `application` → Node 内置模块禁止；按依赖类型 `core` 匹配。dependency-cruiser 会把 `node:fs`、`node:child_process`、`fs/promises` 等解析为 `fs`、`child_process`、`fs/promises` 等核心模块名，不能用 `node:` 前缀路径匹配 |
| `core-no-external-runtime` | `application` → 任一真实安装的外部包禁止；按解析路径中的任意层级 `node_modules/` 匹配（兼容相对路径与经 junction/realpath 得到的绝对路径） |
| `adapters-only-via-core-index` | `adapters` 只能经业务包 `index.ts`（或 `application/shared/`）依赖核心，不得深导入 |
| `inbound-no-outbound` | `adapters/inbound` → `adapters/outbound` 禁止：入站不得直接依赖出站具体实现；出站 / 入站适配器内部或同方向合理互引（domain helper、outbound system 共享）允许。W0 后已有实际入站目录 `src/adapters/inbound/vscode/webview/` |
| `only-composition-composes-adapters` | **R4 修订（规则名保留作历史标识）**：`from` 仅 `^src/application/`、`^src/ui/`、`^src/main\.ts$`，`to` `^src/adapters/` 禁止；即 `application` / `ui` / `main.ts` 不得 import 适配器实现，而 `adapters/**`、`composition/**` 与宿主入口可以 import 适配器。适配器之间可按方向互引（不再由本条一律禁止），方向限制交给 `inbound-no-outbound` |
| `adapters-no-composition` | `application|adapters` → `composition` 禁止；`ui → composition` 由 `ui-no-adapters-or-composition` 禁止 |
| `core-no-ui` | `application` → `ui` 禁止：核心不得依赖呈现层 |
| `ui-no-vscode` | `ui` → 未解析 / 显式 `vscode` 路径禁止（浏览器安全） |
| `ui-no-vscode-typings` | `ui` → `node_modules/@types/vscode/` 禁止。实测 depcruise 把 `import * as vscode` 解析为 `node_modules/@types/vscode/index.d.ts`，由本条捕获；`ui-no-vscode` 保留为未解析到类型包时的兜底 |
| `ui-no-node-builtins` | `ui` → Node 内置模块禁止；按 `dependencyTypes: ['core']` 匹配（`node:fs`、`fs` 等都解析为核心模块） |
| `ui-no-external-runtime` | `ui` → 任一真实安装的外部包禁止；按解析路径中的 `node_modules/` 匹配 |
| `ui-no-adapters-or-composition` | `ui` → `adapters|composition` 禁止；ui 只依赖 browser-safe 的 `application/shared` 或业务包公开 `index.ts` |
| `ui-only-via-application-public` | `ui` → `application/[^/]+/` 只允许目标为 `<pkg>/index.ts` 或 `application/shared/`，禁止深导入业务包内部文件 |
| `cross-package-deep-import` | 业务包 A → 业务包 B 只允许目标为 `<B>/index.ts` 或 `shared/`；禁止深导入对方 `model.ts`、`use-cases.ts`、端口等内部文件。这是对规范 `cross-package-via-foreign-index` 示例的裁决替代；目标为对方 index 时是否放行由下一条按来源文件限定 |
| `cross-package-index-only-from-use-cases` | 只有用例层 `application/<pkg>/use-cases.ts` 或 `application/<pkg>/use-cases/**` 可以依赖其它业务包的 `index.ts`；`model.ts`、`dto.ts`、`errors.ts`、`index.ts`（含经 index 转卖他包）、端口等其它文件经对方 index 一律禁止；同包引用与 `shared/` 不在此限制内 |
| `shared-no-business-rules` | `application/shared/` 不得反向依赖业务包 |
| `no-circular` | 新树任意循环依赖为 error |

**ESLint（`eslint.config.mjs`）**：

- 旧 `src/**/*.ts` 保留原 `recommended` 规则集与既有放宽（`no-explicit-any: off` 等），不破坏旧代码 lint；`npx eslint src` 修改前后均通过。
- `src/application/**/*.ts` 在其后叠加 `tseslint.configs.strictTypeChecked`（以 `tsconfig.json` 提供类型信息），并显式设置：`no-explicit-any: error`、`no-console: error`、`consistent-type-imports`（偏好 `import type`）、`no-require-imports: error`；`restrict-template-expressions` 允许 number（保留旧代码大量数字插值的写法，其余 strict 默认保留）。
- `no-restricted-imports`：禁止 `vscode`/`vscode/*`、全部 `node:*`、express/fastify/koa/@fastify、Prisma/TypeORM/Knex/pg/better-sqlite3/sqlite3、nodemailer、axios/undici、相对路径指向 `adapters`/`composition`；**任何非相对导入**（覆盖无前缀的 Node 内置如 `fs`、`process` 及所有第三方/host 包）一律禁止。跨业务导入按文件角色分层：默认所有 `src/application/**/*.ts` 禁止父级跨包相对导入（含对方 `index.js`）；仅顶层 `src/application/*/use-cases.ts` 放宽为可经对方 `index.js` 与 `../shared/...`，仍拦截深导入；嵌套 `src/application/*/use-cases/**/*.ts` 只保留上述技术禁用项，不套父级跨包正则，因此同包 `../model.js`、`../use-cases.js` 正常放行，嵌套层的跨包（允许对方 index、禁止深导入）完全以 depcruise 两条跨包规则为权威。保留对方 `index.js`、不复制规范中矛盾的禁止条目，同时把「只有用例层可跨」落实到门禁；ESLint 在嵌套层的缺口是已知受控取舍，不是漏写。
- `no-restricted-globals`：`process`、`global`、`console`、`Buffer`、`__dirname`、`__filename`、`require`、`setTimeout`、`setInterval`、`setImmediate`、`fetch`；`no-restricted-properties` 单独明确禁止 `process.env`；`no-restricted-syntax` 以 `Identifier[name='globalThis']` 拦截 application 中任何对 `globalThis` 的引用，包括 `globalThis.process.env`、`globalThis.console`、`globalThis.Buffer`、`globalThis.fetch`、`globalThis.require`、下标访问 `globalThis['console']` 与解构别名 `const { process: proc } = globalThis`。这是静态规则，不是沙箱：不承诺识别经普通变量二次赋值、字符串拼接、`eval`/`Function` 等刻意构造的动态绕过；模块级依赖的解析后权威仍是 depcruise。适配器不在 strict 范围，可使用真实 IO 与 `console.warn`（仅 Windows 降级告警，保留旧日志行为）。
- **W0 新增 `src/ui/**/*.ts` 规则**：叠加 `strictTypeChecked`（以 `tsconfig.json` 提供类型信息），显式 `no-console: error`、`no-explicit-any: error`、`no-require-imports: error`、`consistent-type-imports`（偏好 `import type`）、`restrict-template-expressions`（allowNumber）。`no-restricted-imports` 禁止 `vscode`/`vscode/*`、全部 `node:*`、相对路径指向 `adapters`/`composition` 以及任何非相对导入（覆盖无前缀 Node 内置与全部第三方包）；`no-restricted-globals` 禁止 `process`、`global`、`Buffer`、`__dirname`、`__filename`、`require`；`no-restricted-syntax` 以 `Identifier[name='globalThis']` 禁止 `globalThis`。不禁止浏览器原生 API（`window`/`document`/`TextEncoder` 等）。`ui` 深导入 `application` 业务包内部由 depcruise `ui-only-via-application-public` 负责，ESLint 探针对此 0 报错，属受控取舍。
- `src/application/shared/**/*.ts` 的 `no-restricted-imports` 单独放宽：shared 内部允许 `../bytes.js` 这类相对父级导入；跨出 shared 的边界由 depcruise 的 `shared-no-business-rules` 与两条跨包规则拦截（ESLint 不做路径归一）。
- ESLint 是语句级快速失败，权威边界是 depcruise 对解析后真实文件路径的检查；嵌套 `use-cases/**` 的跨包导入、`./../../adapters/...` 一类非规范相对路径都没有在 ESLint 中写复杂归一同包/跨包判定正则，由 depcruise 的 `cross-package-deep-import`、`cross-package-index-only-from-use-cases`、`core-no-adapters-or-composition` 等解析后规则拦截。
- 旧全量 lint 基线说明：原 `npm run lint` 只跑 `eslint src` 且通过；直接 `npx eslint .` 原本会因生成目录 `tests/artifacts/**`（gitignored，1,143 个浏览器运行态 JS 文件）与历史脚本 `media/compare.js`、`archive/selftest/extension.js`（从未在 `eslint src` 覆盖范围）报错。本次 `ignores` 增加 `tests/artifacts/**`、`.WispkitView/**`、`ws/**`（均为运行态/生成物且已被 gitignore），对上述两个历史脚本仅关闭原本对它们报错的 `no-require-imports` / `no-unused-vars` 两条规则；其它规则仍生效，`src/**/*.ts` 旧代码规则一条未放宽。`npm run lint` 现为 `eslint .`。

**package.json scripts（W0 后当前值）**：`typecheck: tsc --noEmit`；`lint: eslint .`；`check:arch: depcruise src/application src/adapters src/composition src/ui --config .dependency-cruiser.cjs`；`test:unit: vitest run tests/unit`；`test:contract: vitest run tests/contract`；`compile: tsc -p ./ && node esbuild.mjs`（tsc 产 ESM 到 `out/`，esbuild 产 9 个 webview IIFE 与 `out/extension.cjs`）；`test: npm run compile && vitest run`（全量 89 文件 / 1,315 条）；`watch`、`package` 保留。`vscode:prepublish` 仍指向 `npm run compile`，所以 `vsce package` 会自动重编译并包含 CJS 产物。

### 4.3 首个切片为何选 `storage`，以及真实端口闭环

- 选择理由：`src/storage/model.ts` 原本就是 531 行高内聚纯逻辑（设备树、容量格式化、卷类型、挂载点格式化），有真实 OS IO 依赖（PowerShell/CIM、`/proc/mounts`、`/sys/block`、`mount`），既非大型 UI 域，也不是「为了凑端口」的假抽象；迁移后可直接验证 `vscode` 扩展生产路径。
- 分层取舍：外部格式解析（PowerShell JSON、`/proc/mounts`、macOS `mount` 文本）属于「外部技术实现的映射」，放在出站适配器并作为其导出供兼容出口重导出；纯领域规则（原始数据 → 用户看到的设备/挂载树）放 `application`。适配器只返回 `StorageSnapshot` DTO，不返回树、不做容量/分类/文案规则。`ListStorage` 只做端口调用与按快照种别分派；它仍是一个真实用例入口（`execute` 可被任何宿主复用），不是 demo。
- 生产接线：现有 VS Code 扩展 `extension.ts` 未改，仍调用 `registerStorageView()`；`StorageTreeProvider.load()` 调 `enumerateStorageNodes()`；该旧出口现在只做 `readRuntimeConfig()` + `buildContainer()` + 用例委托。依赖方向：`VS Code host 旧文件（白名单）→ composition → application + adapters`，核心不回头依赖任何旧文件或 `vscode`。旧测试 `storageContributions.test.ts` 读取 `storageProvider.ts` 源码的契约仍成立；旧 `storageModel.test.ts` 全部从兼容出口导入并通过。
- 兼容边界保持：错误消息与降级条件保持原样（包括首选输出是坏 JSON 时也降级，以及备用也失败时带 stderr 摘要的 `无法枚举系统存储器：...；备用方式也失败：...`）、空设备列表仍由 provider 生成空状态信息行（核心不产出 UI 文案行）、挂载节点形状不变、`resourceTree` 命令仍可直接接收挂载点作为文件夹参数。
- 契约范围：`StorageProbe` 是平台原生探测端口，不是数据库仓储；Windows/Linux/Darwin 三个适配器共享契约套，新增平台必须追加调用。真实默认构造路径（不注入测试 runner）在编译后用 Node 调 `buildContainer(readRuntimeConfig()).listStorage.execute()` 在本机 Windows 实测成功（输出 3 个设备，`C:\`、`D:\` 挂载点，约 0.7 秒）；该实测是人工冒烟，不是自动化守门，Linux/macOS 真实环境未测。

### 4.4 阶段 2：ESM 双格式 + vitest 全量 + noUncheckedIndexedAccess 落地清单

| 路径 | 动作 | 内容 |
| --- | --- | --- |
| `package.json` / `package-lock.json` | 修改 | 加 `"type": "module"`；`main` 改 `./out/extension.cjs`；`test` 改 `npm run compile && vitest run`；移除 `mocha`、`@types/mocha`；无运行时依赖，版本号不变 |
| `tsconfig.json` | 修改 | `module`/`moduleResolution` 改 `NodeNext`；`verbatimModuleSyntax: true`；`noUncheckedIndexedAccess: true`；`types: ["node", "vitest/globals"]`；保留 `strict`、`target: ES2020`、`outDir: out`、`rootDir: src`、`sourceMap`、`esModuleInterop`、`skipLibCheck`、`forceConsistentCasingInFileNames` |
| `esbuild.mjs` | 修改 | 9 个 webview IIFE 目标不变（仅 `graph3d` minify）；新增 `src/extension.ts → out/extension.cjs`（`bundle`、`format: 'cjs'`、`platform: 'node'`、`target: 'node18'`、`external: ['vscode']`、无 sourcemap）；日志保留 `esbuild: built 9 webview bundles` 并新增 CJS 产物一行 |
| `src/**`（197 个 TS，含 `src/test` 78 个）与 `tests/**`（11 个 TS） | 修改（相对导入） | 208 个 TS 文件中 141 个文件共 409 处相对导入补 `.js`；其中 49 处原为目录导入，改为 `/index.js`；另有 57 处新树 / 新测试导入原本已带 `.js`；无动态 `import()` 需要改造 |
| `src/test/**` | 修改（测试专用） | 30 处 `__dirname` → `import.meta.dirname`；`helpers/dom.ts` 用 `createRequire(import.meta.url)` 传给 `new Function` 生成的 CJS 包装；`graph3dProviderContract.test.ts` 的导入契约字面量补 `.js`；`noUncheckedIndexedAccess` 相关的非空断言 / `assert.ok` 收窄见下 |
| `vitest.config.ts` | 修改 | `globals: true`；`setupFiles: ['./src/test/setup.ts']`；`include` 增加 `src/test/**/*.test.ts` |
| `.mocharc.json` | 删除 | mocha 退役 |
| `.vscodeignore` | 修改 | 排除 `tests/**`、`vitest.config.ts`、`.dependency-cruiser.cjs`、`out/**/*.js`；VSIX 的 `out/` 只保留 `extension.cjs` |
| `.github/workflows/ci.yml` | 修改 | 顺序改为 `npm ci` → `npm run lint` → `npm run typecheck` → `npm run check:arch` → `npm run compile` → `npm test` |
| `docs/build-and-verify{,.zh-CN,.es}.md`、`README{,.zh-CN,.es}.md` | 修改 | 同步 runner、命令、测试计数、打包产物数字；未改无关正文 |
| `docs/nodejs-spec-refactor.zh-CN.md` | 修改 | 更新 EX-04/EX-05/EX-06、门禁、验证快照与风险（本文） |
| `eslint.config.mjs`、`.dependency-cruiser.cjs`、`tools/docs-check.mjs` | 未改 | 规则本身未动；`npx eslint .` 现覆盖 ESM 后的 `src/**/*.ts`（含 78 个 `src/test` 文件）、`tests/**/*.ts`（11 个）、`esbuild.mjs`、`vitest.config.ts`、`tools/docs-check.mjs`、`.dependency-cruiser.cjs`，`src/application/**/*.ts` 的 `strictTypeChecked` 与核心禁用项原样保留 |
| `src/application/**`、`src/adapters/**`、`src/composition/**` | 修改（仅类型收窄） | 仅修 `noUncheckedIndexedAccess`：`src/application/storage/model.ts` 正则捕获组兜底，`src/adapters/outbound/storage/{linux,darwin}-storage-probe.ts` 字段解构 / 缺失跳过；无行为或依赖方向改动，depcruise 仍 `14 modules, 25 dependencies` 0 违规 |

**`noUncheckedIndexedAccess` 修复概况**：开启后 `npx tsc --noEmit` 报告 **699** 个错误（源码 415 个、`src/test` 284 个），全部修到 **0**，开关保持 `true`。源码按位置分别用正则捕获组 / 解构默认值兜底（如 `match[1] ?? ''`、`const [, x = ''] = match`）、循环内显式 `undefined` 守卫后 `continue`/`return`、可选链加默认值，以及仅在有前置不变量处使用非空断言（`executable/pe.ts`、`shellLink/lnk.ts` 的字节读取在 `need()` 边界检查之后；`graph3d/layout.ts` 的 `nodes[0]!` 在 `nodes.length === 1` 分支内）。测试修复同样使用 `assert.ok(...)` 收窄或非空断言，未新增 `any` / `as any` / `@ts-ignore` / `@ts-expect-error`，未删改用例语义。`tests/**` 不在根 `tsconfig.json` 的 `include` 内（由 vitest 转译运行），`noUncheckedIndexedAccess` 与 `verbatimModuleSyntax` 的编译器强制范围是 `src/**`（含 `src/test`）。

### 4.5 W0 共享基座与集成基础设施（2026-12-26 追加）

W0 的目标是把后续各域迁移要复用的纯逻辑、共享原语与浏览器安全层先放到位，不改版本号、不改用户可见行为；旧路径一律保留薄 shim，旧测试不改语义继续通过。

| 新路径 | 职责与接口 |
| --- | --- |
| `src/application/shared/i18n/index.ts`、`.../messages/{index,binary,common,compare,graph3d,media,resources,subtree,subtreeHost}.ts` | 原 `src/i18n/index.ts` + `src/i18n/messages/**` 整体迁入；保留 `Locale`、`SUPPORTED_LOCALES`、`DEFAULT_LOCALE`、`MessageTable`、`MESSAGES`、`resolveLocale`、`setLocale(locale: string \| undefined)`、`currentLocale`、`interpolate`、`translate`、`t`；模块级 `activeLocale` 与默认英文回退不变。旧 `src/i18n/**` 11 个文件全部薄 shim |
| `src/application/shared/bytes.ts` | 纯字节原语（只用 `Uint8Array` / `DataView` / `TextEncoder`，无 `Buffer`）：`decodeLatin1(bytes: Uint8Array): string`、`decodeUtf16Le(bytes: Uint8Array): string`（忽略末尾落单字节）、`encodeUtf16Le(text: string): Uint8Array`、`encodeUtf8(text: string): Uint8Array`、`encodeBase64(bytes: Uint8Array): string`（标准字母表、`=` 补齐、无换行）、`decodeBase64(text: string): Uint8Array`（宽容空白 / 缺省补齐 / URL-safe，遇 `=` 结束）、`encodeUtf16LeBase64(text: string): string` |
| `src/application/shared/path-ops.ts` | 窄接口 `PathOps { readonly sep: string; dirname(path); basename(path, suffix?); extname(path); join(...parts); resolve(...parts); relative(from, to); normalize(path); isAbsolute(path) }` 与纯函数工厂 `createPosixPathOps(cwd: string = '/'): PathOps`；纯 POSIX 语义不 import `node:path`，`resolve` / `relative` 的相对路径锚点是注入的 `cwd` |
| `src/adapters/outbound/system/node-path-ops.ts` | `PathOps` 的 Node 实现：`createWin32PathOps()`、`createPosixPathOps()`（委托 `node:path.win32` / `node:path.posix`）、常量 `win32PathOps` / `posixPathOps` / `defaultPathOps`（按 `process.platform`）与 `pathOpsForPlatform(platform: NodeJS.Platform): PathOps`；其它宿主由 composition 注入自选实现 |
| `src/application/shared/system-terminal.ts` | 原 `src/resourceTree/systemTerminal.ts` 的纯命令计划整体迁入：`SystemTerminalKind`、`SystemTerminalOption`、`SystemTerminalLaunch`、`WINDOWS_CWD_ENV`、`systemTerminalOptions`、`planSystemTerminal`、`powerShellLiteral`、`encodePowerShell`、`shellSingleQuote` 全部保留；`encodePowerShell` 改用 `encodeUtf16LeBase64`（新文件内无 `Buffer`）。旧 `src/resourceTree/systemTerminal.ts` 仅 shim；`systemTerminalLaunch.ts` 留在旧处供 R2 后续迁出站适配器 |
| `src/application/shared/media/formats.ts`、`.../parse.ts` | 原 `src/media/formats.ts`、`src/media/parse.ts` 迁入；`decodeDataUri(data: string): Uint8Array \| undefined`（新核心返回 `Uint8Array`，base64 走 `decodeBase64`，非 base64 走 `encodeUtf8(decodeURIComponent(payload))`），`MediaKind` / `MediaSource` / 收集与路径判定函数保持。旧 `src/media/formats.ts` 为 `export *` shim；旧 `src/media/parse.ts` 为兼容 shim：其余符号 `export *`，`decodeDataUri` 包一层 `Buffer.from` 保持旧调用方 / 旧测试的 `Buffer` 契约 |
| `src/ui/webview/csp.ts` | 合并 `src/util/csp.ts` 与 `src/media/csp.ts`：`strictContentSecurityPolicy`（`cspSource.split(';')[0] ?? ''` 兜底）、`imageContentSecurityPolicy`、`videoContentSecurityPolicy`、`binaryContentSecurityPolicy`；旧 `src/util/csp.ts`、`src/media/csp.ts` 均为 `export *` shim |
| `src/ui/webview/i18n.ts` | 原 `src/i18n/webview.ts`：`I18N_META_ID`、`WebviewI18nPayload`、`webviewI18nPayload`、`i18nMetaTag`；改为 import `../shared/html.js` 与 `../../application/shared/i18n/index.js`；旧 `src/i18n/webview.ts` shim |
| `src/ui/shared/html.ts` | 原 `src/util/html.ts`：`escapeAttribute`、`escapeHtml`；旧 `src/util/html.ts` shim |
| `src/ui/shared/links/target.ts`、`.../rewrite.ts` | 原 `src/util/linkTarget.ts`、`src/util/linkRewrite.ts`；`rewrite.ts` 内部 import 改为 `./target.js`；旧 `src/util/linkTarget.ts`、`src/util/linkRewrite.ts` shim |
| `src/adapters/inbound/vscode/webview/link-open.ts` | 原 `src/util/linkOpen.ts`：`openWebviewLink`、`openWebviewLinkSafely`；仅有的宿主依赖是 `vscode`，目标解析复用 `ui/shared/links/target.js`；旧 `src/util/linkOpen.ts` shim |
| `src/adapters/inbound/vscode/webview/nonce.ts` | 原 `src/util/nonce.ts`：`generateNonce()` 改用 `node:crypto` 的 `randomBytes(32).toString('base64')`；旧 `src/util/nonce.ts` shim |
| `src/adapters/outbound/system/system-open.ts` | 原 `src/util/openSystem.ts`：`openPathWithSystem`；因 `src/shellLink/open.ts`（`planSystemOpen` / `runSystemOpen`）尚未迁出站，本文件暂经旧域 helper `../../../shellLink/open.js` 复用，旧 `src/util/openSystem.ts` shim，无循环依赖；后续 shellLink 迁出站时改为同方向复用 adapter |

**旧路径薄 shim 清单（22 个文件，均由域代理在对应域迁完后删除）**：`src/i18n/{index,webview}.ts` + `src/i18n/messages/{index,binary,common,compare,graph3d,media,resources,subtree,subtreeHost}.ts`（11）；`src/util/{csp,html,linkOpen,linkRewrite,linkTarget,nonce,openSystem}.ts`（7）；`src/media/{csp,formats,parse}.ts`（3）；`src/resourceTree/systemTerminal.ts`（1）。其中仅 `src/media/parse.ts` 的 `decodeDataUri` 是有类型的 `Buffer` 包装，其余为 `export *`。

**`media/**` 浏览器脚本**：`media/graph3d.js` 只把 `setLocale` 的 import 由 `../src/i18n` 改为 `../src/application/shared/i18n/index.js`（其余 `src/graph3d/{types,layout,merge,selection,textLayout}` 导入留给 graph3d 域迁移）；`media/xaml.js` 对 `src/xaml/highlight` 暂不改；`media/shared/i18n.js` 是浏览器自己的词表读取模块，仅更新注释里的源码路径。`esbuild.mjs` 的 9 个入口未改；重编译后 9 个 IIFE bundle 与 `out/extension.cjs` 全部成功。

**W0 新增 vitest 覆盖（4 文件 / 24 条，位于 `tests/unit/application/shared/`）**：`bytes.test.ts` 9 条（UTF-16LE 中文/代理对/Buffer 对照、奇数字节、UTF-16LE Base64、Latin-1、RFC 4648 Base64 向量、0..255 全字节与 `Buffer` 对照、宽容解码）；`path-ops.test.ts` 8 条（纯 POSIX `normalize`/`dirname`/`basename`/`extname`/`join`/`resolve`/`relative`/`isAbsolute` 与 `node:path.posix` 对照、win32/posix Node 工厂与 `node:path.win32`/`posix` 对照、默认实例按平台选择）；`media.test.ts` 4 条（新核心 `decodeDataUri` 返回 `Uint8Array` 且非 `Buffer`、旧 shim 仍返回 `Buffer`、`findMediaSource`/路径判定、格式清单与分类）；`system-terminal.test.ts` 3 条（`encodePowerShell` 用纯 bytes helper 与 Buffer 对照、Windows PowerShell `-EncodedCommand` 计划、选项与 Linux/Windows cmd 计划）。

**W0 后剩余域清单（下一步由各域代理迁移）**：

| 旧域 / 旧目录 | 现状 | 下一波建议归属 |
| --- | --- | --- |
| `src/markdown/`、`src/mermaid/`、`src/graph3d/` | 纯逻辑 + 页面骨架 + 主题/解析/布局等仍在旧处；`media/graph3d.js` 只先切了 i18n import | 纯逻辑迁 `src/application/<domain>/`，页面/HTML/主题纯呈现迁 `src/ui/<domain>/` 或 `src/ui/shared/`；宿主 provider 迁 `src/adapters/inbound/vscode/` |
| `src/resourceTree/` | 仅 `systemTerminal.ts` 已迁 shared 并留 shim；`model`/`paths`/`storage`/`storageCore`/`transfer`/`presentation`/`folderStateCache`/`explorerSelection`/`systemTerminalLaunch` 等仍在旧处 | 模型/纯逻辑进 `src/application/resourceTree/`（或共享原语），文件系统/终端启动等进 `src/adapters/outbound/system/`，vscode 桥进 inbound；`path-ops` 可按实际调用注入 |
| `src/readonly/`、`src/shellLink/`、`src/executable/`、`src/binaryView/`、`src/subtree/`、`src/compare/`、`src/html/`、`src/image/`、`src/video/`、`src/xaml/` | 旧域逻辑、页面与宿主桥仍在旧处；`shellLink/open.ts` 仍是 `system-open.ts` 的暂时依赖 | 逐域迁纯逻辑进 `application/<domain>`、纯呈现进 `ui`、宿主桥进 `adapters/inbound/vscode`、系统/IO 进 `adapters/outbound`；`shellLink/open.ts` 迁出站后消除旧域引用 |
| `src/media/webview.ts`、`src/*Provider.ts`、`src/extension.ts`、`src/config.ts`、`src/mediaActions.ts` 等根文件 | 仍为旧宿主文件（EX-03 白名单）；`src/media/{webview,csp,formats,parse}.ts` 中仅 `webview.ts` 是旧宿主桥，其余为 shim | 宿主桥拆入 `src/adapters/inbound/vscode/`，公共装配收口到 `src/composition`，入口瘦为 `src/main.ts` / 适配后的 `extension.ts`（EX-01） |
| `src/i18n/`、`src/util/`、`src/media/{csp,formats,parse}.ts`、`src/resourceTree/systemTerminal.ts` | W0 后仅剩薄 shim | 域迁移完成后逐个删除，最终 `src/` 顶层只保留 `application/ adapters/ composition/ ui/ main.ts`（`src/test` 过渡最终消失） |

**域代理 import 规范（W0 后生效）**：

- 纯业务逻辑 / 纯数据 / 共享原语 → `src/application/**` 或 `src/application/shared/**`；核心不得 import `vscode`、任何 Node 模块、`adapters`、`composition`、`ui`、`Buffer`/`process`/`console`/`globalThis`；业务包之间只准经对方 `index.ts` 或 `application/shared`，具体见 §4.2 与决策 1。共享字节 / 路径 / i18n / 终端计划 / 媒体解析分别用 `application/shared/{bytes,path-ops,i18n,system-terminal,media}`。
- 纯呈现 / 页面骨架 / 浏览器共享逻辑 → `src/ui/**`；只能相对导入，可 import `application/<pkg>/index.ts` 或 `application/shared/**`；不得 import `vscode`、`node:*`、`adapters`、`composition` 或任何第三方包，不得使用 `process`/`Buffer`/`globalThis`/`require` 等宿主/Node 全局；宿主能力经页面消息契约或注入值传入。
- VS Code API / Node IO / 子进程 / 系统打开 → `src/adapters/inbound/vscode/**` 或 `src/adapters/outbound/**`；适配器只经 `application/<pkg>/index.ts` 或 `application/shared/**` 使用核心；入站不得 import 出站具体实现；适配器之间可按方向互引（如 outbound 共享 `node-path-ops.ts`），不得 import `composition`。
- 装配、选择默认 `PathOps`/平台实现 → `src/composition/**`；`application`、`ui`、`main.ts` 不得直接 new / import 适配器实现。
- 旧 `src/<old-domain>`、`src/i18n/**`、`src/util/**` 等旧路径在 W0 后只作为兼容 shim 存在，新代码不得从旧路径 import 或向旧目录添加实现；需要共享能力时改用上述新路径。`media/**` 浏览器脚本保留原位（IIFE），其 import `src` 时使用新路径（如 `../src/application/shared/i18n/index.js`）。

## 五、破例登记表

> 批准人「用户」指本轮由用户拍板、主代理转达的决策；日期均为记录日期 2026-12-26。规范 §13 要求破例具体到路径，不接受整体放宽。

| 编号 | 位置 | 破例内容 | 理由 | 批准人 | 日期 | 偿还计划 |
| --- | --- | --- | --- | --- | --- | --- |
| EX-01 | 各宿主入口：`src/main.ts`（Node CLI/独立 Web）、VS Code 薄入口 `src/adapters/inbound/vscode/entry.ts`（物理 14 行：4 行注释 + 8 行代码，仍 ≤30） | **多宿主入口受控扩展**：规范 §3.1 的单一 `src/main.ts` ≤30 行不适用于一个仓库多宿主引导。约定 VS Code 扩展激活入口、Node CLI/HTTP 入口各自是 ≤30 行薄入口，只做「读配置 → 建容器 → 启动本宿主」；公共装配留在 `composition/`，宿主差异放入站适配器。**Phase A/B 已落地**：`src/composition/vscode.ts`（唯一组合根 `activateVscode`/`deactivateVscode`）+ `src/adapters/inbound/vscode/entry.ts`（物理 14 行：4 行注释 + 8 行代码，仍 ≤30；只 `import type * as vscode` + 委托组合根），`esbuild.mjs` 的 `out/extension.cjs` 入口改到该 entry；旧 `src/extension.ts` 已删除。depcruise 破例：`adapters-no-composition` 对 entry.ts 加 `pathNot`，`only-composition-composes-adapters` 不再把 `main.ts` 纳入禁止来源（main.ts 作为 CLI 入口可装配 CLI 入站适配器 + composition）；`check:arch` 改 `depcruise src`（整树 0 违规） | VS Code 激活签名与生命周期无法并入通用 main；逐宿主薄入口避免把业务判断塞进入口 | 用户（本轮范围与多宿主决策） | 2026-12-26 | 长期受控：每引入一个宿主都先建 ≤30 行入口与 inbound 适配器；新增入口须在 CI 检查行数 ≤30 且无业务判断 |
| EX-02 | 浏览器侧共享 UI 层：实际已落地的 `src/ui/**`（`ui/shared/html.ts`、`ui/shared/links/{target,rewrite}.ts`、`ui/webview/{csp,i18n}.ts`）；仍含 `media/**/*.js`（含 `media/shared/**`、各 webview 前端）；旧 `src/<domain>/page.ts` 与宿主桥 `src/media/webview.ts` 等尚未迁入 ui | **W0 起转为实际 `src/ui` 层（不再写「范围外 / 无 ui 包」）**：`src/ui/**` 是纯呈现 / 页面 / 浏览器共享逻辑层，不进入 `src/application` 核心，但强制浏览器安全：ESLint `strictTypeChecked` + 禁止 `vscode`/`node:*`/非相对导入/`process`/`global`/`Buffer`/`__dirname`/`__filename`/`require`/`globalThis`，depcruise 的 `ui-*` 规则禁止 Node 内置、真实外部包、`vscode` / `@types/vscode`、`adapters`、`composition` 与深导入 `application/<pkg>` 内部，只允许经 `<pkg>/index.ts` 或 `application/shared/` 使用核心；`application` 不得反向依赖 `ui`（`core-no-ui`）。仍属破例的部分：浏览器 `media/**/*.js` 前端脚本保留原位并由 esbuild 打成 IIFE，不做 Node ESM 产物；各域 `src/<domain>/page.ts`、`src/media/webview.ts` 宿主桥与旧 shim 目录尚未逐域迁入 `ui` / `adapters`，随域切片迁移 | 浏览器运行时无 Node API，强制 Node ESM 产物没有意义；W0 先把可共享纯逻辑实际迁入 `src/ui` 并用 ESLint + depcruise 机械强制浏览器安全；其余域页面与浏览器前端 bundle 继续保留 IIFE，避免一次迁移破坏已验证的 CSP/消息协议与 webview 行为；ui 不设 Node 核心层，允许其经公开出口复用纯 application/shared | 用户（双格式决策保留浏览器 IIFE、要求登记本层；W0 拍板落成实际 `src/ui` 层并修订依赖口径） | 2026-12-26 | W0 已偿还「没有实际 ui 层」部分：`src/ui/**` 纳入 ESLint + depcruise 门禁与 vitest 覆盖。剩余：逐域把纯页面骨架/共享逻辑迁入 `src/ui`，需要 vscode/Node 的页面宿主桥迁入 `src/adapters/inbound/vscode`；最终 `src/` 顶层仅 `application/ adapters/ composition/ ui/ main.ts`（`test` 过渡最终消失）；`media/**` 浏览器前端保持原位 IIFE |
| EX-03 | （已删除）旧代码过渡白名单：`src/*.ts` 宿主文件与旧目录 `src/{binaryView,compare,executable,graph3d,html,i18n,image,markdown,media,mermaid,readonly,resourceTree,shellLink,storage,subtree,test,util,video,xaml}/**` | **已清零（2026-12-26 Phase B）**：旧根 `*Provider.ts`、`src/config.ts`、`src/extension.ts`、`src/mediaActions.ts`、`src/binaryView/**` 与全部旧域目录已删除；`src/` 顶层仅 `application/ adapters/ composition/ ui/ main.ts`。depcruise 现巡检 `src`（整树），`check:arch` = `depcruise src --config .dependency-cruiser.cjs`，0 违规。旧 `src/test` 也已整体删除，测试迁 `tests/unit/regression/**` | 绞杀式增量迁移完成，旧白名单归零 | 用户（阶段 0 + 首切片范围决策；W0/Phase B 追加） | 2026-12-26 | **已偿还关闭**。白名单目录全部删除；`tests/**/*.ts` 在 ESLint 中保留与旧 `src/test` 相同的宽松基线（`no-explicit-any: off`），类型检查见 `tsconfig.tests.json` / `typecheck:tests` |
| EX-04 | 旧 mocha 测试：`src/test/**/*.test.ts`（75 文件 / 1,225 条）、`src/test/helpers/**`、`src/test/setup.ts`；原 `.mocharc.json` 与 `package.json` 的 mocha `test` 脚本（均已删除） | **已关闭（2026-12-26 阶段 2）**：旧 75 文件 / 1,225 条全部改由 vitest 直接运行 TS 源，与新 `tests/**` 10 文件 / 66 条合并为 85 文件 / 1,291 条全绿；`vitest.config.ts` 设 `globals: true` + `setupFiles: ['./src/test/setup.ts']`，基线 locale 仍为简体中文；`mocha`、`@types/mocha`、`.mocharc.json` 已删除，`npm test` = `npm run compile && vitest run`。旧测试文件保留原位，无删除、跳过、`only` 或弱化断言；唯一语义等价字面量更新是 `graph3dProviderContract.test.ts` 的源码导入契约由无后缀改为 `.js`，其余为 ESM 后缀、`__dirname` → `import.meta.dirname`、`createRequire(import.meta.url)` 与严格索引下的类型收窄。原登记「旧 mocha 过渡保留」不再适用 | 阶段 0 时保留旧套件是为了不动 1,225 条全绿回归基线；阶段 2 已证明同一批用例在 vitest 下逐条通过，迁移风险解除 | 用户（测试框架决策 3；阶段 2 追加拍板全量迁移） | 2026-12-26 | **已偿还关闭**。首切片的 `tests/unit/.../model.test.ts` 与旧 `src/test/storageModel.test.ts` 双覆盖仍可随域迁移逐步收敛，但不再属于 runner 过渡破例；后续不新增 mocha 依赖或测试 |
| EX-05 | 仓库根 `package.json`、`tsconfig.json`、`esbuild.mjs`、`.vscodeignore`、`out/` 产物与整个 `src/**` 的模块格式 | **受控双格式破例（对 §3.1「全项目统一 ESM」字面偏离；阶段 2 已按设计落地并保留为长期破例）**：源码统一 ESM（`"type": "module"`、`module`/`moduleResolution: NodeNext`、`verbatimModuleSyntax: true`；相对导入带 `.js`；测试 `__dirname` → `import.meta.dirname`）；`tsc -p ./` 输出 ESM 到 `out/` 供测试 / Node 宿主（`out/extension.js` 仍是 ESM 但不再是 `main`，且全部 `out/**/*.js` 不进 VSIX）；VS Code 扩展入口由同一份源码经 esbuild 打成 **CJS 单文件 `out/extension.cjs`**（`bundle`、`format: 'cjs'`、`platform: 'node'`、`target: 'node18'`、`external: ['vscode']`），`package.json#main` 指向它；9 个 webview bundle 仍为 IIFE；`vsce package` 成功输出到临时路径（91 文件、1.78 MB），归档 `extension/out/` 仅含 `extension.cjs`；Node 以 `vscode` 桩 `require` 该产物成功并导出 `activate` / `deactivate` / `viewTypeFor` | VS Code 扩展宿主按 `engines.vscode ^1.71.0` 兼容旧版，其加载 CJS 入口；仓库 `"type": "module"` 后 `.js` 会被 Node 当 ESM，必须用显式 `.cjs` 边界产物，避免隐式双实例；源码只维护一份 ESM，不混写 `require`；浏览器 webview 不适用 Node 模块规范（EX-02） | 用户（双格式决策 2；阶段 2 追加拍板实施） | 2026-12-26 | 作为**长期受控破例**保留：源码 ESM、VS Code 入口 CJS、Node 宿主 ESM、webview IIFE。剩余验证债：真实 VS Code 1.71 与本机 1.137 宿主内的激活 / 视图烟测未执行（本机无 1.71，未启动 GUI），`target: 'node18'` 在 1.71 自带 Node 16.14 上的真机兼容未实测；未来所有宿主都原生支持 ESM 入口后可再评估收敛 |
| EX-06 | 根 `tsconfig.json` | **已关闭（2026-12-26 阶段 2）**：`strict: true` 保留；`module: NodeNext`、`moduleResolution: NodeNext`、`verbatimModuleSyntax: true`、`noUncheckedIndexedAccess: true` 已开启，`types: ["node", "vitest/globals"]`；`target: ES2020` 与 `lib: ["ES2020"]` 未改（未迁到 bundler，NodeNext 即规范允许的 ESM 解析之一）。开启 `noUncheckedIndexedAccess` 后 `npx tsc --noEmit` 的 699 个错误（源码 415、`src/test` 284）已全部修复为 0，开关保持开启；未用 `any` / `@ts-ignore` / `@ts-expect-error`。范围说明：根 tsconfig 仅 `include: ["src/**/*.ts"]`，`tests/**` 仍由 vitest 转译运行、不参与 `tsc` 检查 | 阶段 0 时与旧 `module: commonjs` 构建链共享同一 tsconfig，开启会波及整个旧代码库；阶段 2 按用户追加拍板一次性切 ESM 并清偿 | 用户（阶段 2 追加拍板） | 2026-12-26 | **已偿还关闭**。阶段 2 时残余为 `tests/**/*.ts` 不在根 tsconfig 的 `include`、类型不由 `tsc --noEmit` 强制；该残余已在第二轮收尾修复（§6.6）：新增的 `tsconfig.tests.json` 由 `tsc -p tsconfig.tests.json` 检查，且 `npm run typecheck` 现在是 `tsc --noEmit && tsc -p tsconfig.tests.json`，两段均 0 错 |
| EX-07 | 资源树应用核心的模块级运行时绑定：`src/application/resource-tree/paths.ts` 的 `setPathOps`、`model.ts` 的 `setIdGenerator`、`storage-core.ts` 的 `setTempNameFactory`；绑定入口 `src/adapters/outbound/system/resource-tree-node-runtime.ts` 的 `configureNodeResourceTreeRuntime(platform)`，由 `src/composition/domains/resource-tree.ts` 与 `compare.ts` 在启动时调用 | **受控残余风险（未消除）**：本应纯函数的应用核心为兼容旧调用方，保留了进程级模块状态（`activePathOps` / `activeIdGenerator` / `activeTempNameFactory`）。当前单宿主、单进程、单平台的 VS Code 扩展与独立端各运行时是安全的，`configureNodeResourceTreeRuntime` 在组合根启动时一次性绑定 Node 实现；但同一 Node 进程若先后或同时以不同平台 / 不同配置（例如同时跑 win32 与 posix 路径语义、两套独立实例）初始化，后一次 `set*` 会覆盖前一次的全局绑定，出现跨实例串用 | 迁移期保留旧调用兼容与最小改动；不在本轮重构范围内重写资源树模型为实例注入 | 主代理 / 重构收尾记录（受控残余风险） | 2026-12-26 | **未偿还，接受为受控残余风险**：单宿主单进程下不触发；后续若需要同进程多平台 / 多实例，应把三个 `set*` 改为组合根持有的实例上下文或依赖注入，并补并发/多实例契约测试。当前没有这项测试，文档不得写成已消除 |

## 六、验证快照（2026-12-26，本机 Windows / Node v24.24.0 / npm 11.21.3）

### 6.1 阶段 0 时点快照（历史记录：当时仍是 `module: commonjs` 构建链与 mocha runner）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npx tsc --noEmit` | 退出码 0，无输出 |
| `npx eslint .` | 退出码 0，无输出（`npm run lint` 等价） |
| `npx depcruise src/application src/adapters src/composition --config .dependency-cruiser.cjs` | `✔ no dependency violations found (14 modules, 25 dependencies cruised)`，退出码 0 |
| `npx vitest run tests/unit tests/contract` | `Test Files 10 passed (10)`、`Tests 66 passed (66)`，退出码 0；约 4 秒，无 close timeout 告警 |
| `npm test`（旧 mocha 基线） | 编译通过、9 个 webview bundle 生成；`1225 passing`，退出码 0 |
| W-1 depcruise 临时副本探针（OS TEMP 副本，已删除） | 干净副本基线：`✔ no dependency violations found (14 modules, 25 dependencies cruised)`，退出码 0。副本 `application` 加入 `import * as nodeFs from 'node:fs'`、`import { execFile } from 'node:child_process'`、`import { readFile } from 'fs/promises'`、`import { version } from 'vitest'` 后：`core-no-node-builtins` 命中 3 项（解析名为 `fs/promises`、`fs`、`child_process`），`core-no-external-runtime` 命中 1 项（解析到 `node_modules/vitest/dist/index.js`），原始汇总 `x 4 dependency violations (4 errors, 0 warnings). 17 modules, 29 dependencies cruised.`，退出码 4 |
| W-3 / W-N1 临时双包探针（OS TEMP 副本，已删除） | `probe-alpha` 为被测包，`probe-beta` 提供 `model.ts`、`dto.ts`、`errors.ts`、`use-cases.ts`、`index.ts`。① `use-cases/nested.ts` 同包导入 `../model.js` 与 `../use-cases.js`：ESLint 该文件无输出，退出码 0。② `use-cases/nested-foreign.ts` 跨包引用 `../../probe-beta/index.js`：ESLint 无输出，退出码 0；顶层 `use-cases.ts` 引用对方 index 仍为 ESLint 退出码 0。③ `use-cases/nested-deep.ts` 跨包深导入 `../../probe-beta/model.js`：ESLint 无输出、退出码 0（嵌套层不以 ESLint 保证跨包边界），depcruise 报 `cross-package-deep-import: src/application/probe-alpha/use-cases/nested-deep.ts → src/application/probe-beta/model.ts`。④ `model.ts`、`dto.ts`、`errors.ts`、`port.ts`、`index.ts` 经对方 index：ESLint `eslint src/application` 报 `5 problems (5 errors, 0 warnings)`，5 项均为 `no-restricted-imports`，分别命中 `dto.ts`、`errors.ts`、`index.ts`、`model.ts`、`port.ts`，退出码 1；同一次 `eslint src/application` 中嵌套三个用例文件均无报错。depcruise 全量：`x 6 dependency violations (6 errors, 0 warnings). 28 modules, 40 dependencies cruised.`，退出码 6，其中 `cross-package-index-only-from-use-cases` 5 项对应 `port.ts`、`model.ts`、`index.ts`、`errors.ts`、`dto.ts`，`cross-package-deep-import` 1 项对应 `use-cases/nested-deep.ts`；`use-cases.ts`、`use-cases/nested.ts`、`use-cases/nested-foreign.ts` 与 `probe-beta` 内部引用均无违规 |
| W-2 ESLint 临时探针（OS TEMP 副本，已删除） | `globalThis.process.env`、`globalThis.console`、`globalThis.Buffer`、`globalThis.fetch`、`globalThis.require`、`globalThis['console']`、解构别名 `const { process: proc } = globalThis` 共 7 处：`no-restricted-syntax` 命中 7 项，原始汇总 `7 problems (7 errors, 0 warnings)`，无其它 ESLint 错误，退出码 1 |
| 真实 Windows 出站路径（编译产物，人工冒烟） | `buildContainer(readRuntimeConfig()).listStorage.execute()` 本机 win32 约 728ms 返回 3 个设备：`KINGSTON SNVS1000GB`（磁盘 0，挂载 `D:\`）、`Microsoft Storage Space Device`（磁盘 1，无挂载点）、`Microsoft 虚拟磁盘`（磁盘 2，挂载 `C:\`） |
| 旧兼容出口编译产物实测 | `require('./out/storage/enumerate.js').enumerateStorageNodes()` 本机约 718ms 返回 3 个设备（`storage:disk:0/1/2`），`Array.isArray(devices) === true`，退出码 0；`out/storage/windows.js` 保留 6 个旧导出（两段脚本常量、编码函数、`runPowerShell`、`parseWindowsStorageSnapshot`、`enumerateWindowsStorage`），适配器类为 `WindowsStorageProbe` |

### 6.2 阶段 2 快照（ESM 双格式 + vitest 全量 + noUncheckedIndexedAccess，最终工作区实测）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npx tsc --noEmit` | 退出码 0，无输出（`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax`、NodeNext 全开；开启 `noUncheckedIndexedAccess` 当次曾报 699 个错误，修完为 0） |
| `npx eslint .` | 退出码 0，无输出；另以 `eslint --format json tests src/test esbuild.mjs vitest.config.ts tools/docs-check.mjs .dependency-cruiser.cjs` 核对覆盖率：93 个文件（`src/test` 78、`tests` 11、工具/配置 4）0 error |
| `npx depcruise src/application src/adapters src/composition --config .dependency-cruiser.cjs` | `✔ no dependency violations found (14 modules, 25 dependencies cruised)`，退出码 0 |
| `npx vitest run` | 退出码 0；`Test Files  85 passed (85)`、`Tests  1291 passed (1291)`，`Duration  18.74s`；其中旧 `src/test` 75 文件 / 1,225 条、新 `tests/**` 10 文件 / 66 条 |
| `npm test` | 退出码 0；先 `tsc -p ./ && node esbuild.mjs`，输出 `esbuild: built 9 webview bundles`、`esbuild: built out/extension.cjs (cjs, node18, external: vscode)`；再 `vitest run`：`Test Files  85 passed (85)`、`Tests  1291 passed (1291)`，`Duration  16.38s` |
| `npm run compile`（从清空的 `out/`、`out/web/` 重建） | 退出码 0；`tsc -p ./` 产出 ESM 到 `out/`；`out/extension.js` 以 `import * as vscode from 'vscode';` 开头；`out/extension.cjs` 820,989 字节，以 `"use strict";` 开头、`require()` 仅引用 `vscode` 与 Node 内置模块；9 个 webview bundle 重新生成（`out/web/{binary,graph3d,html,image,markdown,mermaid,readonly,video,xaml}.js`，`graph3d.js` 855,987 字节） |
| CJS 产物加载烟测（Node v24.24.0） | 用 `Module._load` 桩把 `vscode` 替换为 Proxy 后 `require('./out/extension.cjs')` 退出码 0，导出 `activate`、`deactivate`、`viewTypeFor`（均为 function）；未执行扩展激活逻辑与任何 VS Code API 行为 |
| `npx vsce package --no-dependencies --out <OS TEMP>/wispkit-final-*.vsix` | 退出码 0；`DONE  Packaged: ... (91 files, 1.78 MB)`；归档 `extension/out/` 仅 `extension.cjs`，`extension/out/web/` 9 个 bundle 齐全；归档内 `extension/package.json` 为 `"main": "./out/extension.cjs"`、`"type": "module"`；仓库根所有 tracked `*.vsix` 未改动 |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出（无空白错误/冲突标记） |
| 依赖清理 | `npm install --no-audit --no-fund` 输出 `removed 42 packages in 2s`；`package-lock.json` 不再有 `node_modules/mocha`、`node_modules/@types/mocha` 条目；`node_modules/vitest` 仍在 |

> 自动化验证边界（阶段 2 更新）：全量 1,291 条 vitest 用例直接运行 TS 源，不包含真实 PowerShell 探针（真实路径为人工冒烟）；Linux/Darwin 适配器只由注入底层 IO 的确定性测试驱动，未在对应 OS 上跑；真实 VS Code 图形界面 / 扩展宿主内的激活与「存储器」视图烟测仍未执行，VS Code 1.71 真机未验证。阶段 2 已把 `vsce package` 复验到临时路径成功，并完成 CJS 产物在 Node 下的加载烟测；但这两项都不等于扩展在 VS Code 内真实运行验证。
>
> 依赖说明（阶段 2 更新）：`package.json` 相对 `bfa3934` 新增 `vitest`、`dependency-cruiser` 两个 devDependency，阶段 2 移除了 `mocha`、`@types/mocha`；无运行时依赖，版本号未改。`package-lock.json` 阶段 0 因新增依赖新增 125 个条目（含 3 个既有传递依赖小版本上移：`@types/estree` 1.0.9 → 1.0.11、`semver` 7.8.5 → 7.8.6、`source-map-js` 1.2.2 → 1.3.0），阶段 2 由 `npm install` 同步删除 mocha 相关 42 个包。阶段 0 的探针只位于 OS TEMP 临时副本/临时文件，使用后已删除；阶段 2 的 VSIX 验证输出也在 OS TEMP，未进入仓库或依赖树。

### 6.3 W0 共享基座快照（2026-12-26 追加，本机 Windows / Node v24.24.0 / npm 11.21.3）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npx tsc --noEmit` | 退出码 0，无输出（W0 新增 / 迁移文件均在 `strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax` + NodeNext 下通过） |
| `npx eslint .` | 退出码 0，无输出；`src/ui/**/*.ts` 的 strict 浏览器安全规则生效。W0 期间首轮曾报 5 个问题（i18n 冗余联合 / 不必要可选链 2、shared/media 父级导入限制 1、ui links 不必要条件 1、ui i18n 不必要 `??` 1），修复后为 0 |
| `npx depcruise src/application src/adapters src/composition src/ui --config .dependency-cruiser.cjs` | `✔ no dependency violations found (42 modules, 48 dependencies cruised)`，退出码 0 |
| `npx vitest run` | 退出码 0；`Test Files  89 passed (89)`、`Tests  1315 passed (1315)`、`Duration  21.06s`；其中旧 `src/test` 75 文件 / 1,225 条、阶段 2 新树 `tests/**` 10 文件 / 66 条、W0 新增 `tests/unit/application/shared/**` 4 文件 / 24 条（bytes 9、path-ops 8、media 4、system-terminal 3） |
| `npm test` | 退出码 0；先 `tsc -p ./ && node esbuild.mjs`，输出 `esbuild: built 9 webview bundles`、`esbuild: built out/extension.cjs (cjs, node18, external: vscode)`；再 `vitest run`：`Test Files  89 passed (89)`、`Tests  1315 passed (1315)`、`Duration  20.76s` |
| `npm run compile` | 退出码 0；生成 9 个 webview bundle（`out/web/{binary,graph3d,html,image,markdown,mermaid,readonly,video,xaml}.js`；其中 `graph3d.js` 855,985 字节、`xaml.js` 34,866 字节、`markdown.js` 108,192 字节）与 `out/extension.cjs` 823,529 字节、`out/extension.js` 3,629 字节（ESM）；`media/graph3d.js` 的新 i18n 导入路径经 esbuild 解析成功 |
| W0 临时副本探针（OS TEMP 副本 + `node_modules` junction，已删除） | depcruise（含 11 个探针文件）：`x 11 dependency violations (11 errors, 0 warnings). 54 modules, 60 dependencies cruised.`，退出码 11；命中 `ui-only-via-application-public`（ui → `storage/errors.ts`）、`ui-no-vscode-typings` + `ui-no-external-runtime`（ui → `@types/vscode/index.d.ts`）、`ui-no-node-builtins`（ui → `fs`）、`ui-no-adapters-or-composition`（ui → composition、ui → inbound adapter）、`only-composition-composes-adapters`（application → outbound adapter、ui → inbound adapter）、`inbound-no-outbound`（inbound → outbound）、`core-no-ui`（application → ui）与 `core-no-adapters-or-composition`（application → outbound adapter）；正向探针 `ui/__probe_ok.ts`（经 `application/shared/i18n` 与 ui 内部导入）与 `adapters/outbound/system/__probe_peer.ts`（adapter 同方向互引 + 引用 ui）均 0 违规。ESLint 定向探针退出码 1：`__probe_globals.ts` 3 errors（`no-restricted-globals` + `no-restricted-syntax`）、`__probe_node.ts` 2 errors（`no-restricted-imports`）、`__probe_vscode.ts` 2 errors（`no-restricted-imports`）、`__probe_adapter.ts` / `__probe_comp.ts` / `__probe_adapters.ts` 各 1 error（`no-restricted-imports`）；`__probe_deep.ts` ESLint 0 errors（由 depcruise 权威拦截） |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出 |

> W0 验证边界：本轮只做模块迁移、规则收紧、编译与全量 vitest；新增 24 条只覆盖 shared 原语、Node/纯 POSIX 路径实现、新核心媒体解码与系统终端计划，不包含真实浏览器 / webview / VS Code 宿主烟测。`src/ui/**` 的浏览器安全是 ESLint + depcruise 静态门禁，不是运行时沙箱；ESLint 对 `ui` 深导入业务包不报错（由 depcruise `ui-only-via-application-public` 负责）。W0 未重新执行 `vsce package` 与真实 VS Code 激活，阶段 2 的 VSIX 结果仍是 W0 之前产物。

### 6.4 Phase B 清零快照（2026-12-26 追加，本机 Windows / Node v24.24.0 / npm 11.21.3）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `src/` 顶层结构 | 仅 `application/ adapters/ composition/ ui/ main.ts`（旧根 `*Provider.ts`、`config.ts`、`extension.ts`、`mediaActions.ts`、`binaryView/**`、旧域目录全部删除） |
| `npx tsc --noEmit` | 退出码 0，无输出（`strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax` + NodeNext） |
| `npx tsc -p tsconfig.tests.json`（`typecheck:tests`） | 363 个历史非严格错误（测试内部分 fake `vscode` 对象未完整实现 `Uri`/`Memento`/`TextDocument` 类型；主 `typecheck` 不纳入，作为独立脚本登记，未关闭 strict/noUnchecked） |
| `npx eslint .` | 退出码 0；0 error、6 warning（`curly`，测试内历史写法）；`tests/**/*.ts` 与旧 `src/test` 同基线保留 `no-explicit-any: off` |
| `npx depcruise src --config .dependency-cruiser.cjs` | `✔ no dependency violations found (227 modules, 677 dependencies cruised)`，退出码 0 |
| `npx vitest run` / `npm test` | 退出码 0；`Test Files 141 passed (141)`、`Tests 1616 passed (1616)`（旧 1,225 → 迁移 72 回归文件，3 个重复退役，去掉 1 条已删旧 shim 的 Buffer 契约） |
| `npm run compile` | 退出码 0；9 webview + `out/extension.cjs` + `out/wispkit.cjs` + `out/web/mermaid-lib.js` |
| `require('./out/extension.cjs')`（vscode 桩） | 导出 `activate`、`deactivate`（function） |
| `node out/wispkit.cjs --help` / `--version` | 均退出码 0 |
| `npm run test:e2e` | 退出码 0；`E2E 全部通过 ✓`（1 条控制台 404 非阻塞资源告警） |
| `node packages/wispkit-dsh/scripts/build.mjs && node tests/dsh/selftest.mjs` | 退出码 0；`21 passed, 0 failed` |
| `npx vsce package --no-dependencies --out $env:TEMP\...vsix` | 退出码 0；`DONE Packaged ... (94 files, 2.86 MB)`；归档 `out/` 仅 `extension.cjs`/`wispkit.cjs`、`tools/` 5 文件（xaml-render Release 保留）、无 `packages`/`tests`/`src` |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出 |

> Phase B 验证边界：旧根/旧域/旧 shim 已清零；新入站 subtree/compare/resource-tree/storage 与独立 Web（HTTP handlers）均改走 `application`/`ui`/`adapters` 新树；独立 Web E2E 与 DSH 插件构建/自检在本机通过。**仍未验证**：真实 VS Code（1.71 / 1.137）扩展宿主内的激活与视图烟测、`.xaml` .NET 渲染器在非 Windows / 无 XamlRender.exe 时的真机降级、`tests` 严格类型检查的 363 个历史非严格错误（`typecheck:tests` 独立脚本，未放宽 strict）。`typecheck:tests` 的错误全部位于测试夹具的 fake `vscode` 对象，属迁移前已存在的非严格写法，Phase B 不伪造关闭 strict。

### 6.5 第一轮收尾同步快照（2026-12-26，历史记录：当时 `.lnk` 保存未实现、`typecheck:tests` 非零、141 文件 / 1,616 条）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npm run compile` | 退出码 0；9 webview bundle + `out/extension.cjs`（837,386 字节）+ `out/wispkit.cjs`（917,335 字节）+ 复制 `out/web/mermaid-lib.js`（2,661,855 字节）；`out/web/graph3d.js` 856,982 字节 |
| `node out/wispkit.cjs --help` / `--version` | 均退出码 0；帮助列出 `open` / `web` / `serve` / `--view` 等选项；版本输出 `wispkit 0.2.20` |
| `npm run typecheck` | 退出码 0，无输出 |
| `npm run lint` | 退出码 0；0 error、6 warning（`curly`，均在测试） |
| `npm run check:arch` | 退出码 0；`✔ no dependency violations found (227 modules, 677 dependencies cruised)` |
| `npx vitest run --reporter=json --outputFile=<TEMP>/wispkit-vitest.json` | 退出码 0；`success: true`，141 文件 / 156 通过，1,616 条断言 / 1,616 通过 / 0 失败；按目录：regression 72/1,202、application 30/192、adapters 26/156、ui 7/32、composition 2/10、contract 4/25 |
| `npm run test:e2e` | 退出码 0；`E2E 全部通过 ✓`；服务 URL `http://127.0.0.1:2192/?token=e2e-token`；6 张截图写入 `tests/e2e/artifacts/`；脚本记录 `控制台错误数: 1`（一条资源 404，未断言为零） |
| `node tests/dsh/selftest.mjs` | 退出码 0；`21 passed, 0 failed` |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` / `tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json`（已记录产物复核） | v2 16 步全部 ok、`consoleErrors: []`；editable 探针 14 步全部 ok（属上游 `dsh-ide-code` API 探针插件）；早期 `tests/artifacts/acceptance/dsh/legacy-verify/summary.json` 10 步中 9 ok / 1 失败，已被 v2 取代 |
| `npx vsce package --out <TEMP>/wispkit-doccheck-0.2.20.vsix` | 退出码 0；`DONE Packaged: ... (94 files, 2.94 MB)`；`out/` 只有 `extension.cjs` 与 `wispkit.cjs`；`docs/` 33、`media/` 44、`tools/` 5、`resources/` 1；无 `packages`/`tests`/`src`；未覆盖仓库根 tracked VSIX |
| 消息键实测（编译产物 `out/node/application/shared/i18n/messages/index.js`） | EN 958 个键、ES 958 个键，EN 缺于 ES 的键 0 个；三个 `package.nls*.json` 各 92 个键 |
| `npm run typecheck:tests`（非门禁） | **仍为非零退出（exit 2）**，报测试夹具历史严格类型错误；由另一项改动继续修复。错误总数不写死，以脚本输出为准；此前 §6.4 的 363 是 Phase B 时点快照 |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出（收尾文档改动未提交，无 commit / push） |

> 收尾验证边界：本轮独立端与 DSH 的「实测」只到 §6.5 所列证据；没有在真实 VS Code 1.71 / 1.137 宿主激活重构后的扩展，没有 Linux/macOS 真机运行，没有干净机器上的独立 CLI 全局安装实测；独立端 XAML 仅 Windows 且找到渲染器时实测 PNG，非 Windows / 缺渲染器降级未在非 Windows 实跑；`.lnk` 改写独立端未实现。DSH 只验证了 3D 工具链，命令面板 UI 选中、Explorer 真实右键、Electron 原生快捷键未自动化；`editableDocument` 14/14 属上游 API 探针而非 Wispkit 插件功能。

### 6.6 第二轮收尾同步快照（2026-12-26，历史记录：当时 142 文件 / 1,621 条、自检 21/21、editable 14/14、VSIX 94 files / 2.95 MB；已被 §6.7 取代）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npm run compile` | 退出码 0；9 webview bundle + `out/extension.cjs`（837,386 字节）+ `out/wispkit.cjs`（922,419 字节）+ 复制 `out/web/mermaid-lib.js`（2,661,855 字节）；`out/web/graph3d.js` 856,982 字节 |
| `node out/wispkit.cjs --help` / `--version` | 均退出码 0；版本输出 `wispkit 0.2.20` |
| `npm run typecheck` | 退出码 0，无输出；实际执行 `tsc --noEmit && tsc -p tsconfig.tests.json`，src 与 tests 两段都通过 |
| `npm run typecheck:tests` | 退出码 0，无输出；历史 363 个测试夹具类型错误已修复，测试类型检查已纳入主 typecheck |
| `npm run lint` | 退出码 0；0 error、6 warning（`curly`，均在测试） |
| `npm run check:arch` | 退出码 0；`✔ no dependency violations found (227 modules, 680 dependencies cruised)` |
| `npx vitest run --reporter=json --outputFile=<TEMP>/wispkit-vitest-round2.json` | 退出码 0；`success: true`，142 文件 / 142 通过，1,621 条断言 / 1,621 通过 / 0 失败；按目录：regression 72/1,202、application 30/192、adapters 27/161、ui 7/32、composition 2/10、contract 4/25 |
| `tests/unit/adapters/inbound/http/binary-save.test.ts` | 新增 5 条并全部通过：非 Windows 明确报错、根外路径被拒、坏字节解析失败、Windows 成功（`ShortcutWriter` 收到目标路径改动）、无改动返回 `info` 且不调用 writer。Windows 真机 smoke（webcli 报告）：临时 `.lnk` TargetPath 由 `notepad` 改为 `calc` 后读回成功；浏览器 E2E 未点击该表单 |
| `npm run test:e2e` | 退出码 0；`E2E 全部通过 ✓`；服务监听随机回环端口（本次复跑为 `http://127.0.0.1:12935/?token=e2e-token`）；6 张截图写入 `tests/e2e/artifacts/`；脚本记录 `控制台错误数: 1`（一条资源 404，未断言为零） |
| `node tests/dsh/selftest.mjs` | 退出码 0；`21 passed, 0 failed` |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（已记录产物复核，未重跑） | v2 16 步全部 ok、`consoleErrors: []`；editable 探针 14 步全部 ok（属上游 `dsh-ide-code` API 探针插件）；早期 `tests/artifacts/acceptance/dsh/legacy-verify/summary.json` 10 步中 9 ok / 1 失败，已被 v2 取代；本轮 DSH 插件无改动 |
| `npx vsce package --out <TEMP>/wispkit-doccheck-round2-final-0.2.20.vsix` | 退出码 0；`DONE Packaged: ... (94 files, 2.95 MB)`；`out/` 只有 `extension.cjs` 与 `wispkit.cjs`；`docs/` 33、`media/` 44、`tools/` 5、`resources/` 1；无 `packages`/`tests`/`src`；未覆盖仓库根 tracked VSIX |
| 消息键实测（编译产物） | EN 958 个键、ES 958 个键，键集合一致；三个 `package.nls*.json` 各 92 个键（本轮未变） |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出（改动未提交，无 commit / push） |

> 第二轮验证边界：`.lnk` 保存只在 Windows 可用并有单测 + Windows 真机 smoke；非 Windows 仅单测验证拒绝，不宣称支持；浏览器 E2E 仍未覆盖该表单，也未扩展到视频/HTML/XAML/二进制属性页/子树操作/存储器设备列表/对比 UI。DSH 仍只验证 3D 工具链；真实 VS Code 1.71 / 1.137 激活、Linux/macOS 真机、干净机器上的独立 CLI 全局安装均未验证。§6.4 的 363 个测试夹具错误、§6.4 的 227/677 依赖、§6.5 的 141 文件 / 1,616 条与 `typecheck:tests` 非零、以及「`.lnk` 改写独立端未实现」均为当时历史快照，当前以本节、§八、§九为准。

### 6.7 第三轮（最终）收尾同步快照（2026-12-26，当前实测；本机 Windows / Node v24.24.0 / npm 11.21.3）

| 命令 / 动作 | 原始结果 |
| --- | --- |
| `npm run compile` | 退出码 0；先清理 `out/` 再执行 `tsc -p ./ && node esbuild.mjs`；产出 9 webview bundle + `out/extension.cjs`（837,386 字节）+ `out/wispkit.cjs`（929,183 字节）+ 复制 `out/web/mermaid-lib.js`（2,661,855 字节）；`out/web/graph3d.js` 856,982 字节；清理后 `out/` 只含本轮 ESM 分片、`main.js(.map)` 与两个 CJS 入口 |
| `npm run typecheck` | 退出码 0，无输出；`tsc --noEmit && tsc -p tsconfig.tests.json`，src 与 tests 两段都通过 |
| `npm run typecheck:tests` | 退出码 0，无输出 |
| `npm run lint` | 退出码 0；0 error、6 warning（`curly`，均在测试） |
| `npm run check:arch` | 退出码 0；`✔ no dependency violations found (227 modules, 686 dependencies cruised)`（最终源码比第三轮初测的 682 条依赖多 4 条） |
| `npx vitest run --reporter=json --outputFile=<TEMP>/wispkit-vitest-round3b.json` | 退出码 0；`success: true`，**143 文件 / 143 通过，1,640 条断言 / 1,640 通过 / 0 失败**；按目录：regression 72/1,202、application 30/192、adapters 27/161、ui 7/32、composition 2/10、contract 5/44（http 2 文件 / 35 条 = router 16 + security 19；outbound 3 文件 / 9 条）；unit 138/1,596。第三轮中途一度测得 1,635 条，最终安全加固完成后以本次 1,640 为准 |
| `tests/contract/http/security.test.ts` | **21 条全部通过**：`delete` 绝对路径根外被拒且文件未删、`delete ../` 逃逸被拒；`rename` 名称含 `../`/绝对路径被拒；`moveTo`/`drop`/`cut`/`copy` 根外源被拒；系统打开根外被拒；在根内写入 `tools.json` 并发起带 `label`/`command` 的工具请求仍被拒绝且不执行；`saveText` 经根内指向根外的文件符号链接写入被拒；`newFile` 目标为符号链接被拒；`saveText`/`newFile` 写入保留目录 `.wispkit` 内被拒；`newFile`/`newFolder` 在根内创建 `root/dir1` 与 `root/dir1/child` 成功；根外目录被拒；`/view` 根外文件被拒；根内图片正常加载、根外图片被拒；`.WispkitView` 写入被拒；`.WispkitView` / `.wispkit` 为 junction / 符号链接时资源树与 XAML 临时写入被拒且不在根外创建文件；Mermaid 页 `</script>` 与 `<img>` 被转义 |
| 独立端安全实现（最终源码核对） | `wispkit.subtree.fileAction` 所有源/目标与 `saveText`/`newFile`/`newFolder` 父目录等经统一根校验；写入拒绝符号链接目标（`拒绝写入符号链接`）；服务保留目录 `.wispkit` 不得被用户文件动作写入（`不能写入 .wispkit 保留目录`）；`newFile`/`newFolder` 拒绝覆盖已存在目标；JSON 请求体上限 2 MiB → HTTP 413 `请求体过大`；Mermaid 标题经 `escapeHtml`、源码/路径经 `jsonForScript` 转义；**独立端不执行任何自定义工具**：`wispkit.subtree.tool` 一律返回 `{ type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' }`，不读取 tools 配置、不展开 `${path}`/`${folder}`、不启动工具进程（此前方案里的 `.wispkit/tools.json` 白名单执行已在最终源码中改为彻底禁用；安全契约专门验证即使根内预置 `tools.json` 并发送 `label`/`command` 也不执行） |
| `npm run test:e2e`（针对最终源码复跑） | 退出码 0；`E2E 全部通过 ✓`；服务监听随机回环端口（本次为 `http://127.0.0.1:<port>/?token=e2e-token`）；6 张截图已刷新；输出 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`。脚本用 `page.route('**/favicon.ico', …204)` 避免 favicon 噪声，把所有 404 响应 URL 收进 `notFoundUrls` 并打印（本次为空），把 `console.error`/`pageerror` 收进 `consoleErrors`，过滤文本含 `favicon` 的消息后断言其余为 0；子树断言真实行 `rows > 0`，资源树断言完整 addGroup → rename → export → import（replace）→ remove（移除后导出不再含导入节点），主题用 `emulateMedia({colorScheme:'dark'})` 断言 |
| `node tests/dsh/selftest.mjs` | 退出码 0；`23 passed, 0 failed`（新增根外 root 拒绝与符号链接/junction 逃逸拒绝，覆盖 `/wispkit/api/list?root`） |
| `tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` / `tests/artifacts/acceptance/dsh/legacy-verify-v2/editable-summary.json`（磁盘产物复核） | v2 16 步全部 ok、`consoleErrors: []`；editable 探针 **16 步全部 ok**、`consoleErrors: []`（新增等待 1200 ms 无自动保存、dirty 仍 true 两条；属上游 `dsh-ide-code` API 探针插件）；`tests/artifacts/acceptance/dsh/legacy-verify/` 与 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` 已加入 `.gitignore`，磁盘仍保留本轮产物 |
| `npx vsce package --out <TEMP>/wispkit-doccheck-round3-final-0.2.20.vsix` | 退出码 0；`DONE Packaged: ... (93 files, 2.99 MB)`（归档约 3.13 MB；`docs/` 33 个文件共 1.93 MB；`media/` 44、`out/` 2、`resources/` 1、`tools/` 5）；`out/` 只有 `extension.cjs` 与 `wispkit.cjs`；`docs/` 33、`media/` 44、`tools/` 5、`resources/` 1；`tsconfig.tests.json` 已被 `.vscodeignore` 排除；无 `packages`/`tests`/`src`；未覆盖仓库根 tracked VSIX |
| `node tools/docs-check.mjs` | 退出码 0；`docs-check: OK (29 docs, 9 topics x 3 languages)` |
| `git diff --check` | 退出码 0，无输出（改动未提交，无 commit / push） |

> 第三轮验证边界：独立端安全加固的「已修」指代码路径统一校验与 21 条安全契约覆盖的边界，不是独立第三方渗透测试；HTML 视图仍是同源宽松 CSP、无 iframe 沙箱——只打开可信 HTML、绝不把会话 token 给不可信内容，服务端文件动作仍受根白名单约束，自定义工具在独立端已禁用。独立端不执行任何自定义工具（`wispkit.subtree.tool` 直接返回错误），不存在 `.wispkit/tools.json` 白名单执行通道；`.wispkit` 是服务端保留目录，用户文件动作不得写入，但服务端自身的资源树存储仍位于其中。E2E 仍是 11 阶段 / 6 截图，未覆盖真实浏览器里的视频播放 UI、HTML 正常路径、XAML 降级、`.lnk` 保存表单、系统终端实际启动、存储器设备列表、对比 UI 与鉴权拒绝路径；安全拒绝（路径逃逸、保留目录写入、符号链接写入、已存在目标、请求体上限、Mermaid 注入）由契约测试覆盖而非浏览器攻击。DSH 仍只验证 3D 工具链；真实 VS Code 1.71 / 1.137 激活、Linux/macOS 真机、干净机器上的独立 CLI 全局安装均未验证；`resource-tree` 模块级运行时绑定作为 EX-07 受控残余风险保留，未消除。§6.4 的 363/677/141/1,616、§6.5 的 141/1,616/2.94、§6.6 的 142/1,621/21/21/14/14/2.95 均为当时历史快照，当前以本节、§八、§九为准。

### 6.8 第四轮：最终布局整理与三宿主真机验收快照（2026-12-26，当前实测）

**布局**：在 `chore/final-layout` 上以 `1a344be` 冻结基线后，把旧的 DSH 插件总目录拆为 `src/adapters/inbound/dsh/`（Host/Client 源码）+ `packages/wispkit-dsh/`（发布壳）+ `tests/dsh/`（自检/探针/夹具），构建产物统一 `out/dsh-plugin/`；`media` 下的 dist 构建目录取消，浏览器产物统一 `out/web/`；历史 21 个根 VSIX 移到 `archive/vsix/`，重构前 `tools/selftest/` 移到 `archive/selftest/`；新增 `dist/`（VSIX 与 DSH tgz）、`tools/package-vsix.mjs`、`tools/check-layout.mjs`（含文档/README/tsconfig 旧路径残留门禁）与 `tools/acceptance/`（`run-gates.mjs`、`vscode-gui.mjs` + `vscode-probe/`、`standalone-visible.mjs`、`dsh-visible.mjs`、`uia-windows.ps1`、`check-package.mjs`）。

**自动化门禁（`node tools/acceptance/run-gates.mjs after`，日志在 `tests/artifacts/acceptance/after/`）：14/14 通过** — compile；typecheck；lint 0 error / 6 既有 warning；`check:arch` 0 违规（227 模块 / **686** 依赖）；vitest **144 文件 / 1,647 条**；`test:e2e` 11 阶段（0 个 404、0 个非 favicon 错误）；`docs-check: OK (29 docs, 9 topics x 3 languages)`；`tests/dsh/selftest.mjs` 23/23；`check-layout` OK；`npm run package` **77 文件 / 2.99 MB**（`dist/wispkit-0.2.20.vsix`）；`npm run package:dsh` **11 文件 / 288 KB**（`dist/wispkit-dsh-0.1.0.tgz`）；`npm run package:cli` **28 文件 / 1.5 MB**（`dist/wispkit-cli-0.2.20.tgz`）；`package-check` OK（VSIX 不含 `src`/`tests`/`packages`/`media`/`out/node`/`out/dsh-plugin`/`out/wispkit-cli`/`tools/*.mjs`，DSH tarball 恰为 11 个文件、CLI tarball 与 `out/web` + `wispkit.cjs` 一致）；`cli-install` 把 CLI tarball 安装到临时 npm 前缀并验证 `--version`/`--help` 与 `wispkit web` 首页 200 / 无 token 403。

**真实宿主验收（证据在 `tests/artifacts/acceptance/real-host/`）**：

| 宿主 | 入口脚本 | 本轮实测 |
|---|---|---|
| 真实 VS Code GUI | `tools/acceptance/vscode-gui.mjs` + `tools/acceptance/vscode-probe/` | **1.151.1 / 1.137.0 / 1.71.2 各 21/21 步**、每版 13 张 CDP 截图、`probe-result*.json`、`report.json` 与 Windows UIA 快照：隔离 `--user-data-dir` / `--extensions-dir` 安装 VSIX；9 个自定义编辑器（markdown、mermaid、image、video、html、xaml、shellLink、executable、text）全部打开并渲染；资源树 / 存储器 2 个视图；`wispkit.subtree.open`；只读模式写 `workbench.editorAssociations` 并在重载后让原生 `vscode.open` 被 `wispkit.text` 拦截。1.151.1 / 1.137.0 另有 CDP iframe DOM 文本与 UIA 内容节点；1.71.2 因 Playwright `connectOverCDP` 不兼容旧 Electron 自动回退 raw CDP（截图 + 主框架 DOM，无 iframe 帧，UIA 仅窗口级节点），其 Mermaid 2D 因缺内置预览扩展按设计降级为源码 |
| 独立端可见 Edge | `tools/acceptance/standalone-visible.mjs` | **23/23**、14 张截图、`summary.json`、`uia-window.json`、`api-diff.json`：video 元数据 + Range 206 + 静音播放、HTML 内联脚本、XAML 渲染 PNG、`.lnk` 表单真实点击保存落盘（目标改为 `calc.exe` 并读回）、`.exe` 只读属性、子树真实行 + 刷新、存储器 3 设备 + 挂载/信息子行、资源树 UI 增删往返、对比双栏（左右各 13 行）+ 输入路径跳转显示 `subdir/inside.md`、鉴权与跨源拒绝、UIA 识别可见 Edge 窗口、0 控制台错误 / 0 个 404 |
| 隔离可见 DSH + UIA | `tools/acceptance/dsh-visible.mjs` | **25/25**、11 张截图、`summary.json`、`uia-window.json`：隔离 `DSH_HOME` + 临时 `USERPROFILE`；真实 UI 进入 IDE（工作区行菜单「IDE编程」）、活动栏 Wispkit 面板点击 `demo.md` 打开 3D（canvas + `__wispkitGraph3dSelftest` totalNodes=6）、真实 `Ctrl+Shift+P` 命令面板输入并以键盘执行、Explorer 真实右键菜单点击、刷新后重开、UIA 读到窗口与面板/3D 文本。上游 `open.ensure` 偶发 500 不阻断流程 |

**验收发现并修复的独立端缺陷（新增 `tests/unit/adapters/inbound/http/view-shell.test.ts` 7 条回归）**：① `withBridge` 把桥脚本注入在 `</body>`（运行时脚本之后），且桥用 URL `path` 覆盖显式 `msg.path` → 改为注入 `</head>` 之前、默认 `path` 只作兜底；② `.lnk/.exe` 属性页 CSP 缺 `connect-src 'self'`，桥的 `fetch('/api/message')` 被拦 → 补上；③ 存储器视图只认 `type: 'mount'/'info'`，实际模型是 `type:'folder' + storageMount:true` / `type:'storageInfo'` → 修正；④ 对比视图缺 `navigate/up/refresh` 且右栏根为白名单外的用户主目录（必 0 行）→ 新增 compare 消息处理与 `compareRoots` 状态（`resolveCompareInput` + `realRoot` 校验）、右栏缺省改为 `realRoot`、桥支持数组回包。代码审查追加修复：`compare.read` 展开子目录不改写栏根（首读才初始化）、HTML 视图的桥位于用户 head 脚本与用户 CSP meta 之前、独立只读页隐藏无效的「解锁编辑」按钮、子树行 `parentPath` 改为父目录。

**未关闭边界**：Linux / macOS 真机；VS Code 深度交互（编辑保存、drawio、拖拽、系统终端、媒体另存为）；独立端系统终端实际启动点击、拖放、XAML 非 Windows 降级；DSH Electron 原生快捷键（Web 形态无 Electron 宿主）、隔离 profile 之外安装、其它 DSH 版本 / 桌面壳；npm registry / Marketplace 发布本身；独立 CLI 的全局安装已由第五轮 `cli-install` 门禁在临时前缀验证（见 §6.9）。§6.5–§6.7 的数字与旧路径是当时记录，当前口径以本节与 §八、§九为准。

### 6.9 第五轮：开源发布准备（2026-12-28，当前实测）

- **证据目录归位**：本地验证产物目录（原先带前导点的 `.selftest`）整体迁移到无前导点的 `tests/artifacts/`（仍被 gitignore；`tests/**` 使 VSIX 自动排除它；`vitest.config.ts`、`tsconfig.tests.json` 与 ESLint 显式排除，避免扫描历史探针副本）。`tools/acceptance/`、`tests/dsh/probes/`、`check-layout`、三语文档、`CONTRIBUTING.md` 与 `.vscodeignore` 中的引用全部同步，`check-layout` 增加旧目录残留与存在检查。
- **独立 CLI 发行包**：新增 `packages/wispkit-cli/` 发布壳（`package.json`、`README.md`、`scripts/build.mjs`）；`npm run compile` 追加 staging 到 `out/wispkit-cli/`（`wispkit.cjs` + `web/` 25 文件 + 清单 + README）；新增 `npm run build:cli`、`package:cli`、`package:all` 与 `docs:check`、`verify` 脚本。`npm run package:all` 向 `dist/` 产出三件发布物：`wispkit-0.2.20.vsix`（**77 文件 / 2.99 MB**）、`wispkit-cli-0.2.20.tgz`（**28 文件 / 约 1.5 MB**）、`wispkit-dsh-0.1.0.tgz`（**11 文件 / 约 288 KB**）。
- **部署验证**：`tools/acceptance/check-package.mjs` 校验三件发布物的成员清单与禁用项；新增 `tools/acceptance/check-cli-install.mjs`，把 CLI tarball 全局安装到临时 npm 前缀，运行安装后的 `wispkit --version` / `--help`，启动 `wispkit web` 并验证带 token 首页 200、无 token 403。`run-gates.mjs` 门禁扩为 **14 项**（新增 `package:cli`、`cli-install`），本轮 `14/14` 通过；日志在 `tests/artifacts/acceptance/after/`。
- **开源发布材料**：新增三语 `docs/installation{,.zh-CN,.es}.md`（构建、三类安装、验证、升级/卸载、排障、已验证边界），`CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md`、`.github/ISSUE_TEMPLATE/*`、`.github/pull_request_template.md`、`.github/workflows/release.yml`（tag 触发构建并附加三件发布物）；`ci.yml` 增补 docs-check、check-layout、三件打包与包/CLI 安装检查；README 三语增补 VS Code / Node / Tests / Docs / PRs Welcome 徽章、三类安装入口与治理文档链接；`package.json` 的 `author` 与 `LICENSE` 版权改为 `Wispkit contributors`。`docs-check` 现为 **29 docs, 9 topics x 3 languages**。
- **测试与既有边界**：测试仍为 **144 文件 / 1,647 条**（§6.9 未改动业务源码，仅改包装脚本、证据路径、文档与门禁）；真实宿主证据随目录迁移位于 `tests/artifacts/acceptance/real-host/`，脚本输出路径同步更新。

## 七、路线与收尾状态

1. **阶段 1 余下切片 —— 已完成（Phase B，2026-12-26）**：subtree / compare / resource-tree / storage 等域的生产接线全部收口到 `adapters/inbound/vscode/**`、`application/<domain>`、`ui/` 与 `composition/domains/**`；`out/extension.cjs` 改从 10 行 `entry.ts` 构建；旧根 `*Provider.ts`、`config.ts`、`extension.ts`、`mediaActions.ts`、`binaryView/**` 与全部旧域目录、旧 shim、`src/test/**` 已删除。§6.4 的「旧域仍在」表述仅属于 W0 时点。
2. **阶段 2、W0、EX-01 入口收口 —— 已完成**：EX-04 / EX-05 / EX-06 关闭并保留受控双格式登记（源码 ESM + NodeNext + verbatimModuleSyntax + noUncheckedIndexedAccess；VS Code 入口 CJS `out/extension.cjs`，external 仅 `vscode`；独立入口 CJS `out/wispkit.cjs` 自包含；webview 9 个 IIFE）；`src/main.ts` 27 行、`entry.ts` 10 行，满足薄入口约束。
3. **独立本地 Web 宿主 —— 已实现并验证到 §6.7 所列级别**：`src/main.ts` → `adapters/inbound/cli/{args,presenters,run}.ts` → `adapters/inbound/http/{server,router,middleware,handlers}/**`；`composition/standalone.ts` 注入 Node 文件系统 / 进程 / 系统打开 / 剪贴板 / `PowerShellShortcutWriter` / 平台 pathOps / `ListStorage`；`application/standalone/` 提供视图路由与根目录守卫；`ui/standalone/` 与 `media/standalone.js` 为外壳。第三轮已完成安全加固：服务端触达路径统一 `realpath` + 根校验、条目名校验、写入拒绝符号链接目标、新建拒绝覆盖已存在目标、`.wispkit` 保留目录拒绝用户文件写入、2 MiB 请求体上限 → 413、Mermaid 标题/源码转义、**独立端彻底禁用自定义工具执行**（`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 配置、不展开模板、不启动进程）；`.lnk` 保存已在 Windows 实现（非 Windows 明确报错，5 条单测 + Windows 真机 smoke）；E2E 已强化并针对最终源码复跑通过（11 阶段：子树真实行、资源树完整往返、`emulateMedia` 主题；`/favicon.ico` 回 204，打印 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0`）。能力与缺口见 §八第 3 列；**未实现**的独立端能力不得写成已完成（如非 Windows 的 `.lnk` 改写与 XAML 渲染、自定义工具、存储器挂载操作）；EX-07 资源树模块级运行时绑定为受控残余风险，未消除 |
4. **`dsh-ide-code` 插件宿主 —— 已实现独立包 `wispkit-dsh`（发布壳 `packages/wispkit-dsh/`，源码 `src/adapters/inbound/dsh/`），实测范围仅 3D 工具链**：Host 只读路由 + Client 的 `registerTool` / `registerCommand` / `registerSidebarPanel` / `registerMenu`（apiVersion 2）。自检 **23/23**（新增 `/wispkit/api/list?root` 校验：根外 root 403/不存在 404/非目录 400，符号链接/junction 逃逸被拒）；`tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` 16/16、上游 editable 探针 16/16；`tests/artifacts/acceptance/dsh/legacy-verify/`、`tests/artifacts/acceptance/dsh/legacy-verify-v2/` 已 gitignore 但磁盘保留。Markdown / Mermaid 2D / 图片 / 视频 / HTML / XAML / 只读 / 二进制 / 子树 / 对比 / 资源树 / 存储器在 DSH 上**未实现、未注册**，只能作为后续工作登记，不能计入已完成。
5. **后续待办（未实施 / 仅规划，不写进「已完成」；第四轮已关闭其中 VS Code 真机激活与独立端可见浏览器覆盖，详见 §6.8）**：真实 VS Code 1.71 / 1.137 宿主内激活与逐视图回归、独立端剩余视图的真实浏览器 E2E（视频播放 UI、HTML 正常路径、XAML 降级、`.lnk` 保存表单、系统终端实际启动、存储器设备列表、对比 UI、鉴权拒绝路径）、Linux / macOS 真机适配器验证、独立 CLI 在无仓库 `node_modules` 的干净环境安装运行、DSH 其余视图与命令面板 / 右键 / 原生快捷键自动化、非 Windows 的快捷方式改写；EX-07 的实例化注入改造（同进程多平台/多实例前必须做）。第三轮已完成的安全加固、禁用独立端自定义工具执行、E2E 强化、测试类型检查（363 → 0，已纳入主 `typecheck`）与 Windows `.lnk` 保存不在此列——均有实测证据，见 §6.7。通知 / 外部发送、Clock/ID 等 `shared/` 原语只在出现第二个真实复用方时再建，不提前建空包。

## 八、能力矩阵（2026-12-26 收尾实测更新）

> **第四轮补充（§6.8）**：矩阵中 VS Code 列的「未复测」按“深度交互未逐项复测”理解；第四轮真实 GUI 已打开并渲染全部 9 个自定义编辑器与 2 个视图并验证只读模式（1.151.1 / 1.137.0 / 1.71.2 各 21/21 步）。
>
> **2026-12-28 对等轮更新（见 §十）**：DSH 列在 §十已更新为共享独立端路由 / 可编辑文档 / 工具 / 资源面板；本表保留 2026-12-26 收尾时点记录。
>
> **图例**：**完整** = 已实现并有列出的实测证据；**基础** = 只有列出的子集已实现或只验证到所列层级；**未实现** = 该宿主不注册 / 不处理，或明确不提供；**未复测** = 有重构前真实宿主历史证据，但重构后的产物没有在真实宿主复跑。证据缩写：*单测* = vitest（**144 文件 / 1,647 条全部通过**，含 20 条安全契约）；*E2E* = `npm run test:e2e`（独立本地 Web + 系统 Edge headless，11 阶段 / 6 截图；子树真实行 `rows > 0`、资源树完整 `addGroup → rename → export → import → remove`、`emulateMedia({ colorScheme: 'dark' })` 主题；`/favicon.ico` 回 204，打印任何 404 响应 URL 列表——本次为空——所有非 favicon 控制台/页面错误断言为 0）；*真机 DSH* = `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（隔离 DSH profile + Edge；v2 汇总 16/16，自检 23/23）；*上游探针* = `dsh-ide-code` 的 `editableDocument` 探针 16/16（更新后新增两条无自动保存检查），不属于 Wispkit 插件功能。VS Code 列的历史真机结果是重构前产物，不因矩阵更新而变成「已复测」。

| 能力域 | VS Code 扩展（`out/extension.cjs`） | 独立本地 Web / CLI（`out/wispkit.cjs`） | DSH 插件 `wispkit-dsh` | 证据 / 关键边界 |
| --- | --- | --- | --- | --- |
| Markdown | **完整（第四轮复测打开/渲染；深度交互未复测）**：9 个自定义编辑器之一，沿用 `markdown.api.render`、第三方 preview scripts/styles 与 markdownItPlugins、目录/缩放/查找/主题/右键/编辑、drawio；历史真机证据保留 | **基础可用**：`markdown-it`（`html:false`，相对图片改写 `/file`）+ 共享 `media/markdown.js`（目录/缩放/查找/主题/右键）；`wispkit.save` 经 `/api/message` 落盘。**不可用**：`markdown.api.render`、第三方贡献脚本/样式、drawio、正文内 Mermaid。E2E 验证标题/正文/工具栏，保存用直接 POST 验证（非 UI 点击） | **未实现 / 未注册**（只有 3D 工具与面板文件打开） | 单测 + 契约 + E2E 阶段 3–4；VS Code 未复测；独立端不假装拥有扩展生态 |
| Mermaid 2D | **完整（第四轮复测打开/渲染；深度交互未复测）**：`.mmd` 视图交给已装/内置 Mermaid 预览脚本；单独 3D 解析自研 | **基础可用**：独立 `.mmd` 页面加载 `mermaid-lib.js` 调 `window.mermaid.render`，渲染/源码/打开 3D 按钮。E2E 只断言 `#stage` 存在与 `window.mermaid` 已定义，未断言 SVG 实际绘制；正文内 Mermaid 不渲染 | **未实现 / 未注册** | E2E 阶段 8；VS Code 未复测 |
| 图片 | **完整（第四轮复测打开/渲染；深度交互未复测）**：图片自定义编辑器，滚轮缩放/拖动平移、右键另存/复制路径/复制源、HEIC/TIFF/JXL 外部打开兜底 | **基础**：共享图片页经 `/file` 解码与缩放/平移；E2E `naturalWidth > 0`（阶段 5）。右键只支持复制路径/外部打开，另存为未接通；HEIC 等解码受浏览器内核限制 | **未实现 / 未注册** | 单测 + E2E 阶段 5；浏览器实际交互仅解码被断言 |
| 视频 | **完整（第四轮复测打开/渲染；深度交互未复测）**：原生 `<video>`、外部播放器兜底；历史探测 17/17 | **基础**：共享视频页经 `/file`，HTTP Range 单区间 206 / 非法 416 由契约测试与单测覆盖；实际播放 UI、系统播放器兜底未在 E2E | **未实现 / 未注册** | 契约 + E2E 未覆盖播放 |
| HTML | **完整（第四轮复测打开/渲染；深度交互未复测）**：宽松 CSP 包装页、`vscode://file/` 链接改写与命令路由；设计上即宽松策略 | **基础**：`buildHtmlFromSource` 宽松 CSP、`<base>` 指向 `/dir/` 解析相对资源；同源提供、**无 iframe 沙箱**、无 `vscode://` 路由；E2E 正常路径未覆盖；**只打开可信 HTML 且绝不把会话 token 给不可信内容**——即便 HTML 页面脚本能调用同源 API，服务端文件动作仍受根白名单约束，自定义工具在独立端已禁用 | **未实现 / 未注册** | 源码核对 + 单测；安全边界见 §九 / 限制页 36 |
| XAML | **完整（第四轮复测打开/渲染；深度交互未复测）**：Windows .NET WPF 离屏渲染（静态快照，需 .NET 10 Windows Desktop 与已编译程序集），高亮自研；非 Windows 无渲染 | **基础**：Windows 且相对 cwd 找到 `tools/xaml-render/bin/Release/net10.0-windows/XamlRender.exe` 时经同一 .NET 渲染器输出 PNG（本轮实测）；非 Windows 或找不到渲染器只显示源码与失败原因（降级分支未在非 Windows 实跑）；临时文件在 `<root>/.wispkit/xaml-render` | **未实现 / 未注册** | 独立端 Windows PNG 实测；降级路径未真机验证 |
| 只读文本 | **完整（第四轮复测打开/渲染；深度交互未复测）**：全局只读模式、`editorAssociations` 拦截、`FsTextPrefixReader` 只读前缀、高亮 + 解锁编辑；历史真机 | **基础**：独立只读页有行号/高亮与 64 KB / 800 行截断，但适配器**先读整份文件再截断**（复用了截断逻辑，不是前缀 IO）；无全局模式/编辑器关联/解锁回原生编辑器。E2E 验证 `hello e2e` 显示（阶段 6） | **未实现 / 未注册** | 单测 + E2E 阶段 6；不得把 VS Code 的「不加载整份文件」主张套到独立端 |
| `.lnk` / `.exe` 属性页 | **完整（第四轮复测打开/渲染；深度交互未复测）**：解析 + 属性页 + 系统打开策略；`.lnk` 改写（`wispkit.binary.save` → `PowerShellShortcutWriter`）仅 Windows；真机窗口行为仍属历史未验证项 17 / 23 | **基础 + Windows `.lnk` 保存已实现**：解析并展示两类属性页、系统打开；Windows 上 `.lnk` 编辑表单可保存——`wispkit.binary.save` → `saveShortcut` 先经读取 `realpath` 根白名单解析 `.lnk`，复用 `PowerShellShortcutWriter` / `diffShortcutEdits` 只写回改动字段（无改动 → `info`「没有需要保存的改动。」；成功 → `ok`「已保存，属性已刷新。」）；**非 Windows 明确返回错误** `只有 Windows 能改写快捷方式。`，不渲染表单、不宣称支持。E2E 未点该表单 | **未实现 / 未注册** | 单测 `tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条（非 Windows 报错、根外拒绝、坏字节、Windows 成功且 writer 收到目标路径改动、无改动 info 不调 writer）+ Windows 真机 smoke（临时 `.lnk` 目标 `notepad` → `calc` 并读回成功）；浏览器 E2E 未覆盖；非 Windows 拒绝仅单测 |
| 子树 | **完整（第四轮复测打开/渲染；深度交互未复测）**：webviewPanel 目录树、可配置列、图标主题、自定义工具、系统终端、内部/外部拖拽含拖出到资源管理器；历史真机 | **基础**：固定 4 列（名称/大小/类型/修改时间）、目录读取、排序、新建文件/文件夹/重命名/剪切/复制/粘贴/删除/移动/系统打开；所有 `subtree.fileAction` 源/目标经统一 `realpath` + 根校验，rename/new 名称拒绝分隔符/`..`/绝对路径/NUL；写入拒绝符号链接目标（`拒绝写入符号链接`）；服务保留目录 `.wispkit` 拒绝用户文件写入（`不能写入 .wispkit 保留目录`）；`newFile`/`newFolder` 拒绝覆盖已存在目标；`systemTerminal` folder 也校验根。**独立端已禁用自定义工具执行**：`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 配置、不展开 `${path}`/`${folder}`、不启动工具进程；E2E 断言子树真实行数据（`rows > 0`） | **未实现 / 未注册** | 单测 + 20 条安全契约（含根内预置 `tools.json` 后工具请求仍被拒且不执行、`.wispkit` 写入被拒、符号链接写入被拒）+ E2E 阶段 9（真实行）；文件操作/系统终端实际点击未在浏览器里逐项验证；EX-07 受控残余见 §五 |
| 资源树 | **完整（第四轮复测打开/渲染；深度交互未复测）**：TreeView + 拖放控制器、`.WispkitView/resource-tree.json` 原子写、工作区占位符、文件夹状态缓存与警告、导入导出；历史真机（含多根、并发、符号链接） | **基础**：CRUD（addGroup/addFolder/rename/remove/move/moveUp/moveDown）+ import（replace/merge）/export 已实现，存于 `<root>/.wispkit/resource-tree.json`；独立页面用浏览器 `prompt`；无拖拽/占位符/外部编辑监听/文件夹状态警告/图标主题/自定义工具。契约测试覆盖 addGroup→rename→remove、导入导出、非法 JSON 400；**E2E 断言完整 addGroup → rename → export → import（replace）→ remove 往返**（阶段 10） | **未实现 / 未注册** | 单测 + 契约 + E2E 阶段 10（完整往返）；持久化位置与 VS Code 不同；`.wispkit/` 已加入仓库 `.gitignore` |
| 存储器 / 挂载 | **完整（第四轮复测打开/渲染；深度交互未复测）**：`wispkit.storage` TreeView 经 `ListStorage` 枚举设备/挂载点，随资源树区域显示；Windows 真机 PowerShell 路径历史人工冒烟；Linux/Darwin 仅注入 IO 单测/契约 | **基础**：`--view storage` 页面只读列出本机设备与挂载点；同页下方是资源树 CRUD/导入导出。**未实现**挂载/卸载/弹出操作；设备列表未被 E2E 覆盖 | **未实现 / 未注册** | 单测 + 契约（三平台探测）；E2E 阶段 10 只测资源树 API，不测设备列表 |
| 对比 | **完整（第四轮复测打开/渲染；深度交互未复测）**：comparePanel 双栏、`vscode.diff` / 命令 / 剪贴板等宿主耦合交互；历史文档 | **基础**：双栏目录浏览（左 = URL 传入目录，右 = 白名单根 `realRoot`；第四轮修正，原用户主目录在白名单外会显示 0 行），共享排序与文件操作消息；`navigate/up/refresh` 已实现（第四轮）；`GET /api/diff?left=&right=` 经 `diff` 包返回 unified diff（3 行上下文），契约测试覆盖。右栏通常落在允许根外，被路径守卫拒绝；无 VS Code diff 编辑器；对比 UI 无 E2E | **未实现 / 未注册** | 单测 + 契约（仅 `/api/diff`）；UI 未实测 |
| 3D 图 | **完整（第四轮复测打开/渲染；深度交互未复测）**：`wispkit.graph3d` webviewPanel，共享 graph3d 模型与 three.js bundle；重构前真机证据完整保留 | **完整**：共享 graph3d 页面 + 内联 three.js bundle，经 `--view graph3d` 或 `.md`/`.mmd` 打开；E2E 只断言 `.wispkit-3d-app` 出现且 `<canvas>` 已创建（阶段 7），未断言旋转/合并/分栏交互 | **完整 / 已真机实测（仅 3D 工具链）**：`wispkit.graph3d` 工具页 + 面板文件列表 + 命令 + 菜单；真机隔离 DSH + Edge 验出 WebGL canvas、`__wispkitGraph3dSelftest` 布局（totalNodes 6 / 5）、apiVersion 2 capabilities 全 true、面板列出 `demo.md`/`demo.mmd` 并点击打开 3D、`executeCommand('wispkit.openGraph3d')` 打开工具；自检 **23/23**（含 `/wispkit/api/list?root` 根外与符号链接逃逸拒绝），v2 汇总 16/16，控制台错误 0 | 单测 + E2E 阶段 7 + 真机 DSH 证据；命令面板 UI 选中 / Explorer 真实右键 / 原生快捷键未自动化 |
| 命令 / 菜单 / NLS | **完整（第四轮复测打开/渲染；深度交互未复测）**：`package.json contributes`（9 编辑器、2 视图、命令/菜单/配置）+ `package.nls*.json`（各 92 键）+ 源码 `t()` 三语词表（EN/ES 各 958 键） | **基础**：自有外壳与能力切换；页面复用 bundle 注入的 i18n meta；无 VS Code 清单 NLS/贡献机制。CLI 参数错误映射退出码 2，配置错误 3，启动失败 4，中断 130；`--help`/`--version` 退出 0 | **基础**：注册工具 `wispkit.graph3d`、命令 `wispkit.openGraph3d`、侧栏面板 `wispkit.panel`、菜单 `wispkit.openGraph3d.menu`（explorerEntry），由 `ctx.effect` 随插件卸载清理；界面文案走共享 Wispkit i18n 词表；不持久化状态 | 单测（CLI args/presenters）、E2E 主题、真机 DSH 注册与 executeCommand；UI 选中未自动化 |
| 仅 VS Code 生态集成 | **按定义存在（未复测）**：默认/可选编辑器接管、`editorAssociations`、`markdown.previewScripts/Styles` 与 `markdownItPlugins`、`contributes` 菜单/命令、内置命令白名单、`workspace.fs`、`vscode://`、拖出到系统资源管理器、媒体另存为/drawio 宿主动作等 | **不可用（未实现）**：不提供 VS Code 扩展生态兼容；只做独立端明确列出的能力，缺失能力不冒充可用 | **不可用**：不提供 VS Code 扩展生态兼容；仅使用 DSH `ideCode` API v2 暴露的工具/命令/面板/菜单 | 这些能力留在 `adapters/inbound/vscode`；README 与架构能力矩阵都明确标为不可用 / 未实现 |

> 上游 `dsh-ide-code` API v2 的 `editableDocument`（revision r1→r2、`dirty=true`、关闭确认弹窗、磁盘哨兵未写）是用独立探针插件 `tests/dsh/fixtures/v2-editable-probe` 实测的 16/16（更新后新增两条无自动保存检查），契约与实现属 `dsh-ide-code`；`wispkit-dsh` 本身不注册可编辑文档，不得把它算作 Wispkit 能力。

## 九、未验证项与风险

- **已清零的历史风险（不再成立）**：旧根 `*Provider.ts` / 旧域目录 / 旧 shim / `src/test/**` / EX-03 过渡白名单已全部删除（Phase B）；EX-04 / EX-05 / EX-06 已关闭，独立本地 Web 宿主、HTTP/CLI 入站、DSH 插件不再是「未实施」；测试类型检查已修复并纳入主 `typecheck`，`.lnk` 保存已在 Windows 实现。§6.1–§6.6 与 §一早期行中的旧数字/旧状态仅是其记录时点的历史快照，当前状态以 §6.7、§八、§九为准。
- **VS Code 运行态（第四轮已关闭主要缺口，见 §6.8）**：第四轮已在真实 VS Code 1.151.1 / 1.137.0 / 1.71.2 GUI 中安装重构后的 VSIX，打开 9 个自定义编辑器与 2 个视图并验证只读模式与重载后原生拦截（各 21/21 步，13 张截图 + UIA 证据）。仍未逐项复测的是深度交互：编辑保存、drawio、拖拽、系统终端、媒体另存为等（见限制页第 17–23 条），以及 Linux/macOS 宿主。
- **类型检查边界（第二轮更新，已关闭）**：`npm run typecheck` 现为 `tsc --noEmit && tsc -p tsconfig.tests.json`，同时检查 `src/**`（根 `tsconfig.json`，strict）与 `tests/**/*.ts`（`tsconfig.tests.json`，继承根配置、`noEmit`）；两段实测均退出 0。独立的 `npm run typecheck:tests` 同样退出 0。测试夹具的历史严格类型错误（§6.4 的 363 是 Phase B 时点快照）已修到 0，未放宽 strict；测试类型错误现在会让主门禁与 CI 失败，不再是未决旁路。
- **Linux / macOS 与平台边界**：`WindowsStorageProbe` / `DarwinStorageProbe` / `LinuxStorageProbe` 的真实 OS 调用（PowerShell CIM / `mount` / `/proc/mounts`、`/sys/block`）只由注入底层 IO 的契约/单测驱动，未在 Linux/macOS 真机运行；`system-open` / 终端启动 / 图标提取的 POSIX 分支只有代码路径；Windows PowerShell 真机人工冒烟为历史记录，不在自动化门禁内。CI 仍只有 Windows。
- **独立端验证边界**：E2E 11 阶段只断言 §6.7 / 构建文档所列内容：外壳、文件树、Markdown 标题/正文/工具栏、API 级保存、图片解码、只读文本、3D canvas 创建、Mermaid 库加载、子树真实行（`rows > 0`）、资源树完整 `addGroup → rename → export → import（replace）→ remove`（随后导出不含导入节点）、`emulateMedia({ colorScheme: 'dark' })` 主题响应；`/favicon.ico` 回 204，脚本打印任何 404 响应 URL 列表（本次为空），并断言所有非 favicon 控制台/页面错误为 0。**未覆盖**：视频播放 UI、HTML 正常路径、XAML 降级、`.lnk/.exe` 属性页与系统打开、`.lnk` 保存表单（由 5 条单测 + Windows 真机 smoke 覆盖，不由浏览器 E2E 覆盖）、子树文件操作点击 / 系统终端实际启动（自定义工具执行已禁用，不是仅未测试）、存储器设备列表、对比 UI 与 diff 渲染、经浏览器触发的鉴权/Host/Origin 拒绝，以及新增安全拒绝（路径逃逸、条目名校验、`.wispkit` 保留目录写入、符号链接写入、已存在目标拒绝、2 MiB 请求体上限、Mermaid 注入）——后者由 20 条安全契约与单测而非浏览器攻击覆盖。独立端 `.lnk` 改写**仅 Windows 可用**：Windows 保存经 `saveShortcut`（`PowerShellShortcutWriter` / `diffShortcutEdits`，读取 `realpath` 根白名单）生效，已由 5 条单测与 Windows 真机 smoke（`notepad` → `calc` 读回）验证；非 Windows 返回明确错误 `只有 Windows 能改写快捷方式。`，不宣称支持；该表单未走浏览器 E2E 点击。只读页先读整份文件再截断，不承诺前缀 IO；HTML 为同源宽松 CSP 且无 iframe 沙箱——只打开可信 HTML 且绝不把会话 token 给不可信内容；独立 CLI 只在有仓库 `node_modules` 的检出中启动过，干净机器 / 全局安装未验证，自包含依据 esbuild 配置；`resource-tree` 核心的模块级运行时绑定（EX-07）为受控残余风险，未消除。 第四轮可见 Edge 验收（`tools/acceptance/standalone-visible.mjs`，23/23，§6.8）补上了视频播放、HTML、XAML 渲染 PNG、`.lnk` 表单保存、`.exe` 属性、子树刷新、存储器挂载子行、资源树 UI、对比跳转、鉴权拒绝与控制台/404 卫生，并修复 4 个独立端缺陷。
- **独立端安全边界**：回环绑定 + 会话 token（cookie / header / query）+ Host/Origin/Sec-Fetch-Site 校验 + `realpath` 根白名单；第三轮已把服务端触达的每条路径统一纳入 `realpath` + 根校验（所有 `subtree.fileAction` 源/目标、`saveText`/`newFile`/`newFolder` 父目录、`/view`、`graph3d.refresh` 的 `filePath`、`systemTerminal` folder、本地 `openExternal`/`copyPathToClipboard`）、条目名拒绝分隔符/`..`/绝对路径/NUL、写入拒绝符号链接目标、`newFile`/`newFolder` 拒绝已存在目标、服务保留目录 `.wispkit` 拒绝用户文件写入、JSON 请求体上限 2 MiB → 413、Mermaid 标题/源码转义；**独立端不执行任何自定义工具**：`wispkit.subtree.tool` 一律返回 `独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。`，不读取 tools 配置、不展开 `${path}`/`${folder}`、不启动工具进程（VS Code 自身仍通过 `wispkit.subtree.tools` 配置并使用自定义工具；独立端仍支持子树文件 CRUD、系统终端与系统打开，但 VS Code 的终端执行模式不适用于独立端；不存在 `.wispkit/tools.json` 白名单执行通道；根内预置 `tools.json` 并发送 `label`/`command` 的请求也在 21 条安全契约中验证为拒绝且不执行）。**仍有残余**：无 TLS、无用户隔离，能读到 token 的本机进程或用户可使用该会话；HTML 视图仍是同源宽松 CSP、无 iframe 沙箱，带 token 的恶意 HTML 可调用同源 API——只打开可信 HTML 且绝不把 token 给不可信内容；没有独立第三方安全审计/渗透测试，E2E 不攻击服务端；**本地预置的 NTFS 硬链接不受 `realpath`/`lstat` 防护**——根内硬链接与根外文件共享 inode，经 `saveText` 覆盖会同时修改根外内容；创建硬链接需要本地文件系统写权限，远端 HTML/API 无法创建，登记为非阻断边界；理论上 `lstat` → 写入的 TOCTOU 竞态也仍存在（检查与写入分离）；细节见限制页第 36 条；`systemTerminal` 仍会经 `processRunner` 启动系统终端（folder 已根校验、启动超时 15 秒），未经 E2E 实测。
- **DSH 插件边界**：只注册只读 3D 工具 / 命令 / 侧栏面板 / 菜单，其余视图未实现未注册；自检 **23/23**（新增 `/wispkit/api/list?root` 校验：根外 root 403 / 不存在 404 / 非目录 400，符号链接/junction 逃逸拒绝）；`tests/artifacts/acceptance/dsh/legacy-verify-v2/summary.json` 16/16、上游 editable 探针 **16/16**（新增两条无自动保存检查）；真机证据来自隔离 DSH profile + Edge，命令面板 UI 选中、Explorer 右键真实点击、Electron 原生快捷键未自动化，未验证隔离 profile 之外安装，不持久化状态；早期 `tests/artifacts/acceptance/dsh/legacy-verify/summary.json` 10 步中 1 步失败已被 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` 取代。`tests/artifacts/acceptance/dsh/legacy-verify/` 与 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` 已列入 `.gitignore`，磁盘仍保留作本轮本地证据。`editableDocument` 16/16 属上游 `dsh-ide-code` API 探针，不是 Wispkit 能力。 第四轮可见 DSH 验收（`tools/acceptance/dsh-visible.mjs`，25/25，§6.8）已覆盖真实命令面板输入执行与 Explorer 右键菜单；仍剩 Electron 原生快捷键、隔离 profile 之外安装与其它 DSH 版本。
- **文档时点（第三轮已对齐）**：三语 `README`、`architecture`、`build-and-verify`、`test-and-quality`、`requirements`、`limitations`、`views-and-interaction`、`index` 与内部 `development-notes` 已全部对齐第三轮实测：**143 文件 / 1,640 条用例**、VSIX **93 files / 2.99 MB**、EN/ES 各 958 消息键、graph3d 856,982 字节、mermaid-lib 2,661,855 字节、`out/extension.cjs` 837,386 字节、`out/wispkit.cjs` 929,183 字节、`check:arch` 227 模块 / 686 依赖、`npm run typecheck` / `typecheck:tests` 均 0 错、`docs-check: OK (29 docs, 9 topics x 3 languages)`。`tools/docs-check.mjs` 只验 frontmatter、三语齐全、相对链接与锚点，不验语义或编码；文档改动不改变版本号 0.2.20。 第四轮已更新三语 README/docs、requirements 第四次同步记录与本节 §6.8（144 文件 / 1,647 条、VSIX 77 files / 2.99 MB、CLI tgz 28 files / 1.5 MB、DSH tgz 11 files / 288 KB、真实宿主验收证据）；第五轮开源发布准备见 §6.9。
- **提交状态（第四/五轮）**：最终布局整理、文档同步、验收工具与第五轮开源发布准备均在 `chore/final-layout` 分支上本地提交（不 push、不改 remote）；`dsh-ide-code` 保持 `feat/extension-api @ fbb75e5` 未动。

## 十、2026-12-28 追加：DSH 对等轮与独立端补项（不修改前文历史时点）

> 本节是后续追加记录；§6.1–§6.9、§七、§八的历史时点数字与状态保留原样，不据本轮回改。

- **DSH 不再只有 3D**：Host 源为 `src/adapters/inbound/dsh/index.js` + `src/adapters/inbound/dsh/host/main.ts`（旧 `host/graph3d.js` 已删除）。`packages/wispkit-dsh/scripts/build.mjs` 用 esbuild 把 Host 核心（复用独立端 `createRouter`）打成 `out/dsh-plugin/host/core.js`，`host/pure.js` 保留供自检；Client `client.js` 重建（约 754,483 bytes / 736.8 KiB）；`out/dsh-plugin/media/` 复制全部 `out/web/*`；staged tarball **38 文件 / 约 1.6 MB**。
- **共享路由挂载**：在 DSH `webServer` 的 `/wispkit` 前缀下提供服务，路由含 `/view`、`/file`（Range）、`/dir/`、`/assets/*`、`/api/message`、`/api/tree`、`/api/diff`、`/api/resource-tree`、`/api/storage`、`/api/wispkit-view`、`/api/health`。所有路由经 DSH 会话鉴权；非 GET 额外同源校验（`Origin` 主机等于 `Host`，`Sec-Fetch-Site: cross-site` 拒绝）。允许根 = DSH `workspaceRegistry` + `WISPKIT_ROOTS`/`WISPKIT_ROOT`（分号分隔），回退插件 `demo/`；路径按完整允许根列表做 `realpath` 多根校验；写入拒绝符号链接并保留 `.wispkit` 与 `.WispkitView`。`basePath` 已加入独立端 router/config，DSH 下 Markdown 图片、HTML `<base>` 与页面链接走 `/wispkit/...`。
- **Client 注册（apiVersion 2 + `dsh-ide-code` fork 新增）**：10 个可编辑文档 provider：8 个格式自动 `registerEditableDocument` provider（`wispkit.markdown`、`wispkit.mermaid`、`wispkit.image`、`wispkit.video`、`wispkit.html` 不带 `allow-same-origin` 的沙箱 iframe、`wispkit.xaml`、`wispkit.shellLink`、`wispkit.executable`）+ `wispkit.readonlyAuto`（`auto: true`、优先级 50，仅在 `wispkit.toggleReadOnly` 打开全局只读开关后匹配非格式文件，默认关闭）+ 仅显式 `wispkit.text`（`auto: false`）；注册前探测 `registerEditableDocument`/`openDocument`/`openTextDocument`，原版缺失时保留 3 个工具、面板与非可编辑菜单；工具 `wispkit.graph3d` / `wispkit.subtree` / `wispkit.compare`；侧栏面板 `wispkit.panel`（`Wispkit 资源管理`，标签 `自定义资源管理` / `存储器`，含资源树 CRUD、内部拖拽、资源管理器菜单添加、导入导出、打开 JSON、对比浏览、复制路径 / 系统资源管理器 / 系统终端、重命名/移动/上移/下移/删除/刷新；存储器枚举设备与挂载行浏览/复制/资源管理器/终端）；`explorerEntry` / `explorerBlank` / `tab` 菜单与对齐 VS Code id 的命令，另有 `wispkit.openGraph3d` 别名、`wispkit.reopenAsText`、`wispkit.openReadonly` 及资源树/存储器/二进制命令 id。资源树统一存于 `<workspace>/.WispkitView/resource-tree.json`，与 VS Code、独立端共享。
- **fork 依赖**：`dsh-ide-code` 需含 `feat/extension-api` 的 API v2 新增：`registerEditableDocument` 可选 `auto`（默认 true，`listEditableDocuments` 摘要含 `auto`）、`openDocument(path, { providerId })`、`openTextDocument(path, { line?, column? })`（`Promise<boolean>`；干净可编辑标签转为普通文本标签，脏标签返回 `false`）。上游 `selftest-extensions2` 142 项检查通过，capabilities 键集合未变；缺少这些新增时 Client 跳过可编辑文档注册。
- **独立端补项**：资源树路径统一为 `<root>/.WispkitView/resource-tree.json`（原 `.wispkit/resource-tree.json`）；新增 `ensure` 动作、`GET /api/resource-tree` 返回 `file`；新增 `/api/health`、`/api/storage`、`/api/wispkit-view`；`basePath` 挂载；消息桥新增 `wispkit.requestSource`、`wispkit.renderXaml`（渲染器查找支持 `WISPKIT_XAML_RENDERER`，临时文件在 `.wispkit/xaml-render`）、`wispkit.binary.openTarget`（仅允许根内）、无操作 `dirty`/`setTheme`/`setMermaidTheme`，向 `${basePath}/api/message` 提交并带 `root` 参数，iframe 中暴露 `window.__wispkitBridge` 供 DSH 脏状态/保存联动；`markdown-it` 输出注入 `data-line` 源映射属性使段落就地编辑在独立端与 DSH 都可用；`--view storage` 页新增刷新 / 对比浏览 / 打开资源树 JSON 按钮，挂载行与文件夹行新增浏览 / 复制路径 / 系统资源管理器动作；多根 `resolveAllowedPath` / `resolveAllowedParentPath` 支持，写入保留 `.wispkit` 与 `.WispkitView`。
- **验证（2026-12-28）**：测试 **146 文件 / 1,680 条**（新增 `tests/contract/http/dsh-host.test.ts` 17 条、`tests/unit/adapters/inbound/http/message-extras.test.ts` 9 条，router 17、markdown-render 9），`check:arch` 231 模块 / 705 依赖；DSH 自检 **24/24**；隔离可见 DSH 验收 `tools/acceptance/dsh-visible.mjs` **56/56 步**（证据 `tests/artifacts/acceptance/real-host/dsh-visible/`；运行日志仅记录到已知上游 `open.ensure` 500，所有步骤通过，浏览器控制台错误为 0）；独立端可见 Edge 仍 **23/23**；E2E 11 阶段；14 项门禁；VSIX 77 文件 / 2.99 MB、CLI 28 文件 / 约 1.5 MB、DSH 38 文件 / 约 1.5 MB；docs-check `29 docs, 9 topics x 3 languages`。旧 DSH 证据（`legacy-verify-v2` v2 16/16、上游可编辑探针 16/16、旧自检 23/23）保留为历史。VS Code 扩展行为不变（只改共享独立端 HTTP / markdown-render 代码）。
