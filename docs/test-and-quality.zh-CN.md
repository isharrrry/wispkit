---
type: Guide
title: 测试与质量约束
description: 不可让渡的质量目标、测试层级及其盲区、什么算证据、合并门禁、实测记录、缺陷分级与残余风险
tags: [test, quality, verification, defects, risk]
status: stable
generated: { by: dsh/deepseek-flash, at: 2026-11-09T10:20:00+08:00 }
---

# 测试与质量约束

**English** | [中文](test-and-quality.zh-CN.md) | [Español](test-and-quality.es.md)

> 本扩展靠什么判断「已经够好」：不可让渡的目标、每一级测试能看见什么、哪种证据被采信、什么条件下
> 允许合并、数字怎么记录、以及明知而携带的风险落在哪里。

## 本文档的地位

本文档是契约中「质量」的那一半。[`requirements.md`](requirements.md) 规定必须成立什么；本文档规定
如何证明它成立、什么算通过。两者冲突时以需求为准，本文档为错。

## 1. 范围与分工

| 文档 | 回答什么 |
| :--- | :--- |
| [`requirements.md`](requirements.md) | 本扩展必须做什么（按需求编号），以及不承诺什么 |
| [`build-and-verify.md`](build-and-verify.md) | 有哪些命令、各自做什么、测试布局与打包步骤 |
| [`limitations.md`](limitations.md) | 做不到什么，以及哪些从未验证过 |
| **本文档** | 怎么证明、何时可合并、证据怎么记录 |

命令写在 `build-and-verify.md`，本文档只引用。同一个命令写两处，就是文档开始对一条已变化的命令
说谎的起点。

## 2. 质量目标与硬约束

| # | 目标 | 由什么强制 |
| :--- | :--- | :--- |
| **QO-1** | **绝不修改 VS Code 本身**。不改本仓之外的任何文件，任何行为都不依赖补丁。 | 只通过九个 `CustomEditorProvider` 注册与贡献视图实现；VS Code 交付物是一份含本扩展的 VSIX。独立 CLI/Web bundle 也随该 VSIX 分发；`packages/wispkit-dsh/` 是独立发布包（源码在 `src/adapters/inbound/dsh/`） |
| **QO-2** | **除已记录的 HTML 例外外，内容安全必须严格**。Markdown / XAML / 只读 / 3D / 子树 / 对比 / 外壳页面里的任何东西都不得加载远程资源，也不得运行没有 nonce 的内联脚本；HTML 视图与独立端 HTML 页面按设计使用宽松策略，因为浏览 HTML 就需要页面自带脚本运行。 | 每个此类页面的 Strict CSP，并在页面测试中断言；独立端 HTTP 层沿用同一严格策略并加 `connect-src 'self'`。HTML 例外记录在 §10 / 限制页 |
| **QO-3** | **在 VS Code 里只读意味着没有被加载**。VS Code 只读模式读取字节预算内的内容，不创建文本文档。独立端只读页面只承诺截断后的预览：它当前的端口先读整份文件再截断。 | VS Code 的截断与「不创建文档」单元断言；独立端读取器不宣称前缀 IO |
| **QO-4** | **VS Code bundle 不新增第三方运行时包；独立端 bundle 内联其声明的运行时依赖**。VS Code 宿主层是跑在自带 Node 上的纯 TypeScript；独立 CLI/Web 工具在清单声明 `markdown-it`、`diff`、`mermaid` 为运行时依赖并打进 `out/wispkit.cjs`；唯一原生前置是 XAML 视图所需的 .NET 运行时。 | 清单里的依赖列表；`out/extension.cjs` 只把 `vscode` 留作 external；三个运行时包自包含在 `out/wispkit.cjs` |
| **QO-5** | **平台下限是契约**。不得使用比声明的 `engines.vscode` 下限更新的 API。 | 对着下限的类型定义编译；用了更新的 API 就编不过 |
| **QO-6** | **诚实标注**。未验证的必须写成未验证。 | §10 的残余清单、`limitations.md`、以及 README 的已知限制 |

为了换一个功能而花掉上述任何一条的改动，无论测试多绿都不予接受。

## 3. 测试层级与各自能看见什么

| 层级 | 施加对象 | 能证明 | 看不见 |
| :--- | :--- | :--- | :--- |
| **T1 — 纯逻辑 / 单测** | 在普通 Node 里用 **vitest 3.2.4** 跑逻辑与适配器（面向页面的用例用 jsdom）。任何触碰编辑器 API 的东西都隔离在适配器 / 端口之后，好让其余部分无需实例即可测试；fake `vscode` 对象在 `tests/helpers`。 | HTML 生成、CSP 文本、树构建、链接解析、配置解析、格式化、高亮、application 用例、HTTP 路由/鉴权/路径守卫、存储解析 | 真实 VS Code 渲染；CSP 是否真的挡住了什么；第三方脚本是否真的运行；真实 Chromium 布局 |
| **T2 — 前端产物** | 把生成的 webview 页面当数据检查 | 页面里该有的元素、nonce 与属性确实在 | 浏览器会不会拿它们做出正确的事 |
| **T3 — 真机探针** | 真实 VS Code 窗口内的一个临时自检扩展，可配置等待时间并在页面里注入 | 真实渲染、CSP 是否放行、贡献脚本是否真的执行、手势与布局行为 | 探针没有插桩的任何东西；它不在每次改动时都跑 |
| **T4 — 样例回放** | 手工或由探针打开 `demo/R<n>-*` 夹具 | 有文档的场景仍然按文档所述工作 | 没有夹具的场景 |
| **T5 — 一致性** | 对文档集做跨语言与链接检查 | 三个语言版本保持等价、没有断链 | 内容是否属实 |
| **T6 — CI** | 干净检出，单个 runner | 门禁可以从零复现 | 未使用的 runner 上的平台行为 |
| **T7 — 独立端浏览器 E2E** | 随机回环端口上的 `out/wispkit.cjs web` + 由 `playwright-core` 控制的真实系统 Edge（headless） | 列出的独立端阶段在真实浏览器里渲染成功：外壳、文件树、Markdown 正文/工具栏、API 级保存、图片解码（`naturalWidth > 0`）、只读文本、3D canvas 已创建、Mermaid 库已加载、**子树表格渲染出真实行（`rows > 0`）**、**资源树经 `/api/resource-tree` 的完整 `addGroup → rename → export → import → remove`（且随后导出不再包含导入节点）**，以及**真实 `emulateMedia({ colorScheme: 'dark' })` 主题响应**。`/favicon.ico` 由 Playwright 路由回 HTTP 204；脚本打印任何 404 响应 URL 列表（本次为空），并断言所有非 favicon 控制台/页面错误为 0 | VS Code webview；视频播放 UI、HTML 正常路径、XAML、二进制属性页、对比 UI、`.lnk` 保存表单、系统终端、存储器设备列表；独立端已禁用自定义工具执行；安全攻击（路径逃逸、保留目录与符号链接写入、请求体上限、Mermaid 注入）由契约层测试而非本浏览器套件覆盖；11 个阶段没有断言的其它内容 |

决定性的盲区：**T1 跑在 Node / jsdom 里，而它们既不执行 CSP，也不加载第三方脚本。** 因此任何关于安全
策略或贡献脚本的主张都必须走到 T3（或独立端 HTTP 边界的专门测试），否则就要标注为未验证。T7 只对它
断言的阶段证明真实浏览器行为，不是安全策略测试。这是整张表里最重要的一条边界。

## 4. 什么算证据

| 采信 | 为什么 |
| :--- | :--- |
| 关于一次交互之后发生了什么的断言 | 行为错了它就会红 |
| 连同实测数字一起引用的探针结果 | 可以被重跑并复现 |
| 对非法配置的拒绝断言 | 解析器一旦开始接受它就会红 |
| 由 runner 打印、原文照抄的计数 | 可重算 |

| 不采信 | 为什么 |
| :--- | :--- |
| 「这条规则存在」/「这段样式被写进去了」 | 本仓已经为这个教训付过一次代价 |
| 用截图代替断言 | 不可重复，也不可比对 |
| 只说「命令退出码 0」而不给计数行 | 退出码不携带真正重要的那个数字 |
| 从旧文档里抄来的数字 | 那是记忆，不是测量 |

第二张表的第一行不是假设。曾经有一个断言只验证「某条样式规则被写进了页面」而通过，可它本该抓到的
渲染缺陷直接穿了过去。取代它的规则是：**断言场景做了什么，而不是文件说了什么**。每一个新测试都按
这句话评审。

## 5. 充分性

1. `requirements.md` 里的每条需求至少到达 §3 的某一级，且覆盖关系在 §7 点名。
2. 关于 webview 的每一类主张——渲染、内容安全、贡献脚本、手势——要么在 T3（VS Code）/ T7（列出的独立端
   阶段）施加过，要么在 §10 / 限制页登记为未验证。只有 T1 的结果永远不算够。
3. 每个写在文档里的场景都有可回放的 `demo/R<n>-*` 夹具，或被明确标为没有。
4. 每个解析外部输入的部件（配置文件、工具占位符、磁盘上的 JSON）除正常路径外都配一条拒绝用例。
5. runner 报告的用例数等于设计的用例数。被跳过或静默丢弃的用例不是通过。

覆盖率百分比在这里不作为充分性判据。它无法区分「断言了结果的测试」与「仅仅执行过一行的测试」，而
本仓恰恰被这个区别咬过。

## 6. 环境

| 项 | 要求 | 说明 |
| :--- | :--- | :--- |
| Node.js | 测试栈接受的版本区间，最低支持版本在 CI 中固定 | 下限由测试所用的 DOM 实现决定，而非扩展本身 |
| VS Code | 声明的 `engines.vscode` 下限 | 真机验证时用的是更新的版本；两者都记在 `build-and-verify.md` |
| .NET | **10 Windows Desktop 运行时**，仅 XAML 视图 | 框架依赖型渲染器；其余八个视图不需要任何原生件 |
| CI runner | Windows，是刻意选的 | 若干测试契约断言 Windows 路径语义，POSIX runner 会失败，尽管扩展本身跨平台 |
| 门禁顺序 | 安装、lint、typecheck、check:arch、编译、测试——固定 | lint / typecheck / check:arch 在测试之前，因为测试命令会再编译一次，事后发现的失败会被报成测试失败 |
| 浏览器（仅 E2E） | 系统 Microsoft Edge + `playwright-core` headless | 不进 CI，也不在主门禁内；`npm run test:e2e` 是本轮在 Windows 上手工跑的 |

精确版本与命令原文由 `build-and-verify.md` 持有。本表只记录质量论证所依赖的部分。

## 7. 追踪关系

需求编号存放在 `requirements.md`；样例目录是可回放的证据。本表按名称对应，以免把编号抄进第二份
文档。

| 能力 | 需求 | 层级 | 可回放证据 |
| :--- | :--- | :--- | :--- |
| 贡献的预览脚本在严格策略下运行 | R1 | T1、T2、T3 | `demo/R1-injection` |
| 目录导航与跟随高亮 | R2 | T1、T2、T4 | `demo/R2-toc` |
| Mermaid 放大与平移 | R3 | T1、T3、T4 | `demo/R3-mermaid` |
| 图片滚轮缩放与右键拖拽平移 | R4 | T1、T3、T4 | `demo/R4-image` |
| 内部链接与行号跳转 | R5 | T1、T2、T4 | `demo/R5-jump` |
| XAML 并排渲染与回写 | R6 | T1、T3 | `demo/R6-xaml`（第一代）、`demo/R12-xaml`（第二代） |
| 3D 图浏览 | R8 | T1、T2、T3 | `demo/R8-graph3d` |
| 自定义资源管理 | R9 | T1、T2、T3 | `demo/R9-resource-tree` |
| 全局只读模式 | R10 | T1、T2 | `demo/R10-readonly` |
| 子树面板 | R11 | T1、T2 | `demo/R11-subtree` |
| Mermaid 文件独立浏览 | R13 | T1、T2、T4 | `demo/R8-graph3d/04-standalone.mmd` |
| 编辑器内视频播放 | R14 | T1、T3 | 真实窗口探针；无夹具目录 |
| Markdown 段落原地编辑 | R15 | T1、T3 | 真实窗口探针；无夹具目录 |
| Markdown 文档内查找 | R16 | T1、T2、T3 | 真实窗口探针；无夹具目录 |
| Markdown 正文缩放 | R17 | T1、T3 | 真实窗口探针；无夹具目录 |
| 扩展自身界面与页面的本地化 | R18 | T1、T5 | 清单包与 `src/application/shared/i18n/messages`；`localizationCoverage.test.ts` |
| 内容安全策略 | 横切 | T1、T2、T3 | 在页面测试中断言；并在真实窗口验证过 |
| 文档等价性 | 横切 | T5 | 本套文档 |
| 独立本地 Web / CLI 宿主（重构后新增，不在 `R` 编号内） | — | T1、T2、T7 | `tests/contract/http/router.test.ts`、`tests/unit/adapters/inbound/{cli,http}/**`、`tests/unit/application/standalone/**`、`tests/e2e/standalone.e2e.mjs` 与 `tests/e2e/artifacts/`；能力矩阵见[架构](architecture.zh-CN.md#宿主能力矩阵实现与验证状态) |
| DSH 插件 `wispkit-dsh`——共享独立端路由 / 可编辑文档 / 工具 / 资源面板（独立包，不在 `R` 编号内） | — | T1 自检 + 隔离可见 DSH 验收 + Host 契约 | `tests/dsh/selftest.mjs`（24/24）、`tools/acceptance/dsh-visible.mjs`（56/56 步；`tests/artifacts/acceptance/real-host/dsh-visible/`）、`tests/contract/http/dsh-host.test.ts`（17 条）；旧 `tests/artifacts/acceptance/dsh/legacy-verify-v2/`（16/16、上游可编辑探针 16/16）作为历史保留；不进 VSIX |

有两处编号例外是刻意的，任何对本表的改写都必须保留：**`R7` 已退役、不出现在任何位置**——它原本
分配的能力后来被拆成两项，编号被腾空而不是改派；**`R12` 不是一项独立能力**，它指名为 `R6` 生成的
第二代夹具集，因此属于证据列而不是表格行。

反向追踪就是把同一张表倒着读：一个说不出自己在保护哪项能力的测试，不属于这套测试集。

## 8. 准入与准出

**准入。** 依赖按提交在仓库中的锁文件安装完毕。vitest 直接转译并运行 TypeScript 测试源，所以
`npm test` 测的总是当前源码；它包含的 compile 仍会重新生成 webview bundle 与两个 CJS 入口 bundle，
而 E2E、自检与打包证据依赖的正是这些产物。

**准出。** 每一步都跑，按下列顺序，不允许短路：

| 步 | 是什么 | 通过标准 |
| :--- | :--- | :--- |
| 1 | 按锁文件安装 | 完成且不改动锁文件 |
| 2 | Lint | 退出码为零 |
| 3 | 类型检查 | `npm run typecheck` 退出码为零：`tsc --noEmit`（src）与 `tsc -p tsconfig.tests.json`（tests）两段都通过 |
| 4 | 架构检查 | `depcruise src` 退出码为零，无违规无循环 |
| 5 | 编译 | 两个阶段都成功；产出 12 个 webview bundle、`out/extension.cjs`、`out/wispkit.cjs` 与 `out/web/mermaid-lib.js` |
| 6 | 测试 | 零失败，且报告的用例总数与 §9 一致 |

`npm run test:e2e`、`node tests/dsh/selftest.mjs` 与 `node tools/docs-check.mjs` 是六步 CI
门禁之外另行记录的检查。`npm run typecheck:tests` 是第 3 步中测试那半段的独立别名，同样退出码 0；
测试类型错误不再是旁路问题，而会让主门禁失败。

**不允许有条件通过。** 门禁失败就报失败，并给出步骤与计数行。没有「重跑到绿」这一步；一个已知
不稳定的测试是 §10 里的缺陷。

## 9. 记录

记录规则：

1. 数字必须能在写明的环境上、用写明的命令重算出来。否则删除而不是加限定语。
2. 一条记录带日期、运行时版本与计数输出行。
3. 数字变化时，持有它的文档必须在同一次改动里变化。

记录时间 **2026-12-28**，Windows，Node **v24.24.0**，npm **11.21.3**，包版本 **0.2.20**
（对等轮：DSH 在 `/wispkit` 下挂载共享独立端路由、独立端补项、`.WispkitView` 资源树路径统一；计数已在本工作区重新实测）：

| 测量项 | 命令 | 结果 |
| :--- | :--- | :--- |
| Lint | `npm run lint` | 退出码 0：**0 error、6 warning**（`curly`，都在测试里） |
| 类型检查 | `npm run typecheck`（`tsc --noEmit && tsc -p tsconfig.tests.json`） | 退出码 0，`src/**` 与 `tests/**` 均 0 错误 |
| 测试类型 | `npm run typecheck:tests`（`tsc -p tsconfig.tests.json`） | 退出码 0；测试类型仍是 `npm run typecheck` 的后半段 |
| 架构检查 | `npm run check:arch` | 退出码 0：`✔ no dependency violations found (231 modules, 705 dependencies cruised)` |
| 用例 | `npm test` / `npx vitest run --reporter=json` | **1,680 passing**，0 失败，**146 个测试文件全部通过（146/146）**；JSON 断言 1,680 通过 / 0 失败 |
| 测试文件 | 在 `tests/**/*.test.ts` 中计数 | **146 个测试文件**（unit 140 + contract 6） |
| 测试构成 | 同一份 JSON 按目录汇总 | application 30 / 192；adapters 29 / 180；ui 7 / 32；composition 2 / 10；regression 72 / 1,202；contract 6 / 64 |
| 平台 | — | Windows，本地开发机（CI runner 是 Node 22.22.2；本轮跑在 Node 24.24.0 上） |
| VSIX 内容 | `npm run package` → `dist/wispkit-0.2.20.vsix` | **77 个归档文件、2.99 MB**（`DONE Packaged: … (77 files, 2.99 MB)`）；`out/` 共 27 个文件：`extension.cjs`、`wispkit.cjs` 与 `out/web/` 下 25 个浏览器/静态文件；`docs/` 33、`tools/` 5、`resources/` 1；`packages/`、`media/`、`tests/`、`src/` 与 `tsconfig.tests.json` 均排除 |
| CLI / DSH 发行包 | `node tools/acceptance/check-package.mjs` | `wispkit-cli-0.2.20.tgz` **28 个文件 / 约 1.5 MB**（`wispkit.cjs` + `web/` 25 个 + 清单 + README）；`wispkit-dsh-0.1.0.tgz` **38 个文件 / 约 1.6 MB**（`host/core.js`、`host/pure.js`、`client.js`、`media/` 全部资源、`demo/`、`xaml-render/`、清单、README）；`dist/` 恰为三个发布物；`check-cli-install.mjs` 验证临时前缀全局安装、`--version`/`--help` 与 `wispkit web` 首页/鉴权 |
| 界面消息键 | 在编译产物 `out/node/application/shared/i18n/messages/index.js` 上计数 | **EN 958 个键、ES 958 个键**，键集合完全一致；清单包各 92 个键 |
| 独立端 E2E | `npm run test:e2e` | 退出码 0，`E2E 全部通过 ✓`，11 个阶段，6 张截图已刷新；输出包含 `404 URL 列表: (无)` 与 `控制台非 favicon 错误数: 0` —— `/favicon.ico` 回 204，任何 404 响应 URL 会被打印（本次没有），所有非 favicon 控制台/页面错误断言为 0；子树真实行（`rows > 0`）、资源树完整往返与 `emulateMedia` 主题响应都被断言 |
| 独立端 `.lnk` 保存 | `npm test`（`tests/unit/adapters/inbound/http/binary-save.test.ts` 5 条）+ Windows 真机 smoke | 单测：非 Windows 明确报错（`只有 Windows`）、越界路径被拒、坏字节解析失败、Windows 成功且 `ShortcutWriter` 收到目标路径改动、无改动返回 `info` 且不调用 writer。Windows 真机 smoke：把临时 `.lnk` 的 TargetPath 从 `notepad` 改为 `calc` 并成功读回。复用 `PowerShellShortcutWriter` / `diffShortcutEdits`，路径经根 `realpath` 白名单校验。浏览器 E2E 未操作该表单 |
| 独立端安全加固 + 对等补项 | `npm test`（`tests/contract/http/security.test.ts` 21 条；`tests/contract/http/dsh-host.test.ts` 17 条；`message-extras.test.ts` 9 条）+ `router.ts` / `handlers/message.ts` / `handlers/view.ts` / `ui/standalone/shell.ts` 源码核对 | 21 条安全契约：`delete` 绝对路径/`../` 逃逸被拒且文件未删；`rename` 名称含 `../` 或绝对路径被拒；`moveTo`/`drop`/`cut`/`copy` 根外源被拒；系统打开根外被拒；根内写入 `tools.json` 并发起带 `label`/`command` 的工具请求仍被拒且不执行；`saveText` 经根内指向根外的文件符号链接被拒；`newFile` 目标为符号链接被拒；`saveText`/`newFile` 写入保留目录 `.wispkit` 内被拒；`.WispkitView` 写入尝试被拒；`.WispkitView` 或 `.wispkit` 为 junction / 符号链接时资源树与 XAML 临时写入被拒（`safe-dir.ts`，403 / `UnsafePath`）且不在根外创建文件；保留目录及其文件不得作为 `delete`/`rename`/`cut`/`copy`/`moveTo`/`drop` 的源；`newFile`/`newFolder` 在根内创建 `root/dir1` 与 `root/dir1/child`；根外目录被拒；`/view` 根外被拒；根内图片正常加载、根外图片被拒；Mermaid 页 `</script>` 与 `<img>` 被转义。对等补项：多根允许列表（`resolveAllowedPath` / `resolveAllowedParentPath`）；写入拒绝 `.wispkit` **与 `.WispkitView`**；DSH Host 挂载 `/wispkit` + 会话鉴权 + 非 GET 同源校验 + `workspaceRegistry` + 环境变量根 + `demo/` 回退 + `/wispkit` 前缀资源/桥/主题 + `requestSource` + `saveText` 保留目录拒绝 + `.WispkitView/resource-tree.json` 与 `root` 选择 + `wispkit-view` 清单 + `.lnk` 目标根约束；`message-extras` 覆盖 requestSource、renderXaml 失败结构、`.WispkitView` 写入拒绝、多根允许列表、binary.openTarget 非 lnk 拒绝与 `basePath=/wispkit`；`markdown-render` 覆盖 `data-line` 注入与 `<basePath>/file` 改写。独立端 / DSH 不读取 tools 配置、不启动工具进程。不是正式外部安全审计；浏览器 E2E / 可见验收不发动攻击 |
| DSH 插件 | `node tests/dsh/selftest.mjs`；`node tools/acceptance/dsh-visible.mjs`；旧 `tests/artifacts/acceptance/dsh/legacy-verify-v2/` | 自检 **24 passed, 0 failed**；隔离可见 DSH 验收 **56/56 步**（`tests/artifacts/acceptance/real-host/dsh-visible/`），覆盖 10 个 provider、设置面板默认开启 IDE 内链接、全高主题中文页与 Mermaid、默认打开格式、`note.txt` 不被劫持、资源 CRUD / 资源管理器添加 / 存储器卡片与根外禁用、3D / 子树 / 对比、IDE 内链接跳转、菜单、先切文本再重新用 Wispkit 打开、Markdown 编辑经宿主桥保存、命令面板、刷新与 UIA；运行运行日志仅记录到已知上游 `open.ensure` 500；浏览器控制台错误为 0，所有步骤通过。fork 新 API（`auto`、`openDocument` 行/列、`openTextDocument`、工具 `theme`）已由上游 `selftest-extensions2` 142 项检查验证。旧 v2 汇总 16/16 + 可编辑探针 16/16 作为历史保留 |
| 文档 | `node tools/docs-check.mjs` | `docs-check: OK (29 docs, 9 topics x 3 languages)` |

**本次记录最初发现的一处不一致，已解决。** 本文档早先版本记录的是 75 个文件 / 1,225 条用例与
198 个文件 / 1.92 MB 的 VSIX。那组数字对重构前的 mocha 构建成立；重构把测试套件迁到 vitest，也改变了
bundle 布局与文档集。上表取代它们，是当前记录。

**覆盖率是测试，不是评审习惯。** 本地化让这件事变得具体：一条从未被提取的字符串照常编译、照常过
lint、照常通过所有行为测试，所以门禁必须去检查源码，而不是等人注意到。`localizationCoverage.test.ts`
遍历 `src/` 与 `media/` 里的 `t(` 调用点，键在英文或西班牙文词表中缺失即失败，并比对
`package.nls.json`、`package.nls.zh-cn.json` 与 `package.nls.es.json` 的键集合。它现在位于
`tests/unit/regression/i18n/localizationCoverage.test.ts`，在第 6 步之内，所以一条未翻译的字符串会和
一处坏掉的行为一样让门禁失败。

## 10. 缺陷与残余问题

| 等级 | 定义 | 该类的例子 |
| :--- | :--- | :--- |
| **致命** | webview 逃出内容策略，或扩展修改了自身工作区之外的状态 | 页面加载远程脚本 |
| **严重** | 可见行为错误，或某个门禁步骤没有强制它声称的东西 | 只断言「规则被写入」而非「规则生效」的测试 |
| **一般** | 行为正确，文档或记录错误 | 文档里一个过时的计数 |

未决残余问题：

| # | 问题 | 等级 | 状态 |
| :--- | :--- | :--- | :--- |
| R-1 | `build-and-verify.md` 曾携带过时计数（57 个文件 / 952 用例） | 一般 | 已关闭——在同一次改动里对齐到 §9 的数字 |
| R-2 | jsdom 不执行内容策略、不加载第三方脚本，因此 T1 无法证明任何安全主张 | 严重 | 已接受——这类主张必须走 T3，并已如此标注 |
| R-3 | XAML 渲染器是静态快照，没有数据上下文也没有消息循环；空的 Blazor 宿主是正确的，不是失败 | 严重 | 已接受——作为限制写明，不当作缺陷 |
| R-4 | CI runner 只有 Windows；POSIX 行为没有任何自动化证据 | 严重 | 已接受——在 §11 记为风险 |
| R-5 | 真机探针不在门禁内；只在 webview 改动需要时才跑 | 严重 | 已接受——T3 是刻意的动作，不是自动动作 |
| R-6 | 重构后的 CJS bundle（`out/extension.cjs`）第四轮已在真实 VS Code 1.151.1 / 1.137.0 / 1.71.2 GUI 中安装并打开 9 个自定义编辑器 + 2 个视图、验证只读模式（`tools/acceptance/vscode-gui.mjs`，各 21/21 步）；编辑保存 / drawio / 拖拽等深度交互仍未逐项点击 | 严重 | 大部分已关闭——证据在 `tests/artifacts/acceptance/real-host/vscode-*`；剩余深度交互边界见[已知限制](limitations.zh-CN.md) |
| R-7 | `npm run typecheck:tests` 曾因历史夹具类型问题为非零（Phase B 快照时 363 个） | 一般 | 已关闭——在未放宽 strict 的前提下修复到 0；`typecheck` 现在同时运行 `tsc --noEmit` 与 `tsc -p tsconfig.tests.json`，两段均退出 0 |
| R-8 | 新宿主扩大了攻击面：独立端在回环上用 bearer token 鉴权（无 TLS），HTML 视图放行页面脚本，`.lnk` 保存会调用 Windows 脚本宿主；DSH 插件读取工作区注册表 / `WISPKIT_ROOTS` 下的文件（并通过共享路由写盘） | 严重 | 已加固：服务端触达的每条路径都按多根允许列表做 `realpath` + 根校验（所有子树文件动作、save/new 的父目录、`/view`、`graph3d.refresh`、`systemTerminal` folder、对比、`wispkit.binary.openTarget`、本地 `openExternal`/`copyPathToClipboard`）；rename/new 名称拒绝分隔符/`..`/绝对路径/NUL；写入拒绝符号链接目标；服务保留目录 `.wispkit` 与 `.WispkitView` 拒绝用户文件写入；`newFile`/`newFolder` 拒绝已存在目标；JSON 请求体上限 2 MiB → 413；Mermaid 标题/源码转义，防 `</script>` 与 HTML 注入；**独立端 / DSH 直接拒绝自定义工具执行**（`wispkit.subtree.tool` 返回错误；不读取 tools 文件、不启动任何进程）；DSH 每条路由要求会话鉴权，非 GET 追加同源校验；DSH HTML 放进不带 `allow-same-origin` 的沙箱 iframe；服务内部目录/文件（`.WispkitView`、`.wispkit/xaml-render`）经 `safe-dir.ts` 拒绝符号链接 / junction 逃逸，XAML 临时源码在 `finally` 中删除、失败 PNG 删除、超过 6 小时的预览清理。21 条安全契约 + 17 条 DSH Host 契约 + `message-extras` 加上 `.lnk` 保存、token、Range、路径守卫与路由测试覆盖这些边界。未覆盖：独立端 HTML 页面仍是同源宽松 CSP、无 iframe 沙箱——只打开可信 HTML 且绝不暴露 token；DSH HTML 仍在沙箱内按宽松 CSP 运行页面脚本；能偷到 token 的本机恶意进程；**本地预置的 NTFS 硬链接不受 `realpath` / `lstat` 防护**——根内硬链接与根外文件共享 inode，经 `saveText` 覆盖会同时修改根外内容；创建硬链接需要本地文件系统写权限，远端 HTML/API 无法创建，登记为非阻断边界；理论上 `lstat` → 写入的 TOCTOU 竞态也仍存在；没有正式独立安全审计 |
| R-9 | Linux / macOS 适配器（存储探测、系统打开、终端启动、路径语义）只由注入 IO 的测试驱动，没有在真实 Linux / macOS 宿主上跑过 | 严重 | 已接受——记为未验证；CI 仍只有 Windows |

R-3 与 R-4 也出现在 README 的已知限制与 `limitations.md` 中。这些清单互相矛盾时，以更严格的那条
为准，直到其中一份被改正。

## 11. 风险

| 风险 | 影响 | 当前缓解 | 未缓解部分 |
| :--- | :--- | :--- | :--- |
| 某项安全主张建立在 jsdom 之上 | 策略回归在无人察觉的情况下发布 | 凡涉及 CSP 或贡献脚本的改动都做真实窗口探针；否则该主张标注为未验证 | 探针不是自动的 |
| 路径语义在另一个平台上不同 | 非 Windows 用户遇到门禁看不见的失败 | 代码避免绝对路径，改用编辑器的 URI 处理 | 另一个平台上没有 CI |
| XAML 渲染器是外部运行时依赖 | 没有 .NET 10 Windows Desktop 时 XAML 视图完全不工作 | 渲染器作为运行时依赖随 VSIX 分发；失败会被报出而不是静默 | 运行时本身无法随包分发 |
| webview 无法把自己的资源 URL 反查成路径 | 宿主与 webview 对「是哪一个元素」产生分歧 | 宿主从文档正文重新读取路径；图片另做一次属性交叉校验 | 媒体只能按索引与类型识别，陈旧的页面可能定位错误 |
| 文档计数漂移 | 读者相信了过时的数字 | §9 的记录规则 | 依赖变更纪律；R-1 说明它确实会滑 |
| 把夹具当成测试 | 用「demo 里能跑」替代断言 | 每个场景既有 `demo/R<n>-*` 夹具，也有可测时的测试 | 人工回放终究是人工的 |
| 重构后的双格式 bundle 与源码行为不一致 | vitest 全绿但 VS Code 或 CLI 在激活时失败 | `npm run compile`、Node + `vscode` 桩 `require('./out/extension.cjs')`、`node out/wispkit.cjs --help`、`npm run test:e2e`、VSIX 归档检查两个 `.cjs` | 还没有真实 VS Code 激活，也没有真实 Node 18 运行；`target: node18` 对 VS Code 1.71 宿主的兼容是静态推断而非实测 |
| 独立端运行时依赖漂移 | esbuild 不再内联某个依赖时，`out/wispkit.cjs` 在无 `node_modules` 的机器上崩 | 依赖在 `package.json` 声明（`markdown-it`、`diff`、`mermaid`）并由 esbuild 打进 bundle；CLI 烟测与 E2E 在存在 `node_modules` 的仓库里启动 bundle，所以自包含是依据 bundle 配置推断的，不是干净机器实测 | 没有在无本仓库的机器上做全局安装 / `npm pack` 运行 |
| 新宿主的大多数视图缺少真机覆盖 | 独立端或 DSH 路径在单测里看着完整，却从未真实绘制或点击过 | 只有列出的 E2E / DSH 产物称为已验证（独立端 11 阶段 headless E2E + 23/23 可见 Edge；DSH 24/24 自检 + 56/56 可见 Edge；VS Code 21/21 × 3 版本）；能力矩阵把其余格子标为基础、未实现或未验证 | 视频、HTML、XAML、二进制属性页、对比、存储器设备列表的纯浏览器交互中未被这些脚本断言的部分；DSH Electron 原生快捷键与隔离 profile 外安装；独立端存储器工具栏按钮未逐项点击 |
| 独立端快捷方式改写行为异常 | 保存静默无效、越出根目录，或在非 Windows 上看起来可用 | 复用 VS Code 的 `diffShortcutEdits` / `PowerShellShortcutWriter`；5 条单测锁定非 Windows 报错、越界拒绝、坏字节、Windows 成功与无改动 info；Windows 真机 smoke 把临时 `.lnk` 目标从 `notepad` 改为 `calc` 并读回 | 表单未走浏览器 E2E 点击；非 Windows 拒绝仅单测；writer 依赖 Windows 脚本宿主，未在其他 Windows 版本复跑 |
| 独立端加固回退或被绕过 | 路径逃逸、保留目录被篡改、符号链接写入逃逸、请求体洪水，或经 Mermaid 页面脚本注入 | 所有服务端触达路径共用 `realpath` + 多根校验；21 条安全契约 + 17 条 DSH Host 契约 + `message-extras` 锁定子树路径逃逸、`/view` 逃逸、根内预置 `tools.json` 后工具请求仍被拒、`.wispkit` / `.WispkitView` 保留目录写入被拒、符号链接写入被拒、根外新建被拒、DSH 前缀/鉴权/同源与 `</script>`/`<img>` 转义；写入拒绝符号链接；独立端 / DSH 根本不执行工具；请求体在 `router.ts` 中封顶 2 MiB 并返回 413；独立端 HTML 仍由显式的可信内容警告兜底，DSH HTML 放进不带 `allow-same-origin` 的沙箱 | 独立端 HTML 页面仍以同源宽松 CSP 运行且无 iframe 沙箱，信任内容一旦选错服务端不会隔离它；DSH HTML 仍在沙箱内以宽松 CSP 运行页面脚本；E2E 只断言无非 favicon 错误并打印 404 URL 列表，不是渗透测试；可见 DSH 56/56 通过，日志仅记录已知上游 `open.ensure` 500，浏览器控制台错误为 0；没有独立安全审计或模糊测试；本地预置的 NTFS 硬链接（与根外文件同 inode，覆盖根内名字会改根外内容；需本地写权限，远端无法创建）与理论上的 `lstat` → 写入 TOCTOU 是登记在限制页第 36 条的非阻断残余；`systemTerminal` 仍会经 `processRunner` 启动系统终端（folder 已根校验，启动超时 15 秒），未经 E2E 实测 |

## 12. 变更协议

| 若你改动了… | 你还必须更新… | 因为… |
| :--- | :--- | :--- |
| 任何被需求覆盖的行为 | `requirements.md` 中的对应条目 | 需求是权威，本文档只负责证明 |
| 任何测试、门禁步骤或命令 | 本文档 §6、§8、§9，以及 `build-and-verify.md` | 两份文档都持有门禁，必须一起动 |
| 任何被测量的数字 | 本文档 §9 与 `build-and-verify.md` | 重复的数字会静默分叉 |
| 某个 webview 的策略或脚本加载 | 本文档 §3、§4，并补一次真实窗口探针结果 | T1 看不见这一类改动 |
| 哪些被验证、哪些没有 | 本文档 §10、`limitations.md`、README 的已知限制 | 三份清单描述的是同一批残余风险 |
| 某个样例夹具 | 本文档 §7 | 可回放证据清单是记录的一部分 |
| 本仓任何文档 | 它的中文版**与**西语版，且在同一次改动内 | 单一语言的文档就是缺陷 |

## 附录——引用结构的裁剪说明

本文档的章节骨架改编自一套 GJB 质量记录包（STP / STD / STR、型式试验、计量校准、电气安全、
9001C 设计记录集）。以下章节被整体删除，因为它们描述的是硬件交付物，对一个 VS Code 扩展没有
可观测对象：

| 被删除的章节 | 为什么不适用 |
| :--- | :--- |
| 硬件环境（温湿度、供电、机柜） | 交付物是 VSIX，运行环境是用户机器上的 VS Code |
| 型式试验、环境应力筛选、EMC 发射与敏感度 | 没有物理实体，也没有电磁发射 |
| 计量校准、溯源链、测量不确定度 | 没有测量仪器；「准确」由断言而非仪器保证 |
| 电气安全、接地、绝缘耐压 | 同上 |
| 设计评审 / 验证 / 确认 / 更改记录（9001C 8.3） | 单人维护、无独立评审方；该职责由 §8 的门禁与 §12 的变更协议承担 |
| 进度安排与人员资源（STP §5.2 / 5.3） | 没有可记录的排期与角色分工 |

被保留并改写成软件语境的是：范围、测试级别与类型、测试环境、测试项清单（§7 追踪表）、
准入与准出、需求追踪、测试记录、缺陷与失败处理、风险。

写这一节的目的，是让刻意的裁剪不被误认为缺失的章节。
