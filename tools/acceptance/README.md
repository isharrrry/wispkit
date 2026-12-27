# tools/acceptance

第四轮「最终布局整理」落地的验收工具集。所有证据写到仓库内的 `tests/artifacts/acceptance/`（已 gitignore），不进入 VSIX / DSH 发布包。详细说明与实测结果见 [构建与验证](../../docs/build-and-verify.zh-CN.md) 的「真实宿主验收」一节与内部记录 [NodeJS 规范重构 §6.8](../../docs/nodejs-spec-refactor.zh-CN.md)。

| 文件 | 作用 |
|---|---|
| `run-gates.mjs` | 依次跑 compile、typecheck、lint、check:arch、vitest、test:e2e、docs-check、`tests/dsh/selftest.mjs`、check-layout、package、package:dsh、package:cli、package-check、cli-install（共 14 项），日志与 `summary.txt` 写入 `tests/artifacts/acceptance/<label>/`。用法：`node tools/acceptance/run-gates.mjs after`（或 `npm run verify`） |
| `check-package.mjs` | 校验三件发布物：`dist/wispkit-<version>.vsix`（含入口与 `out/web` 资源，不含源码 / 测试 / 开发脚本 / 治理文档）、`dist/wispkit-dsh-0.1.0.tgz`（恰为 11 个文件）、`dist/wispkit-cli-<version>.tgz`（28 个文件，与 `out/web` + `wispkit.cjs` 清单一致）；`dist/` 恰为三个文件 |
| `check-cli-install.mjs` | 部署烟测：把 `dist/wispkit-cli-<version>.tgz` 全局安装到临时 npm 前缀，脱离仓库运行 `wispkit --version` / `--help`，启动 `wispkit web` 并验证带 token 首页 200、无 token 403，最后清理临时前缀与进程 |
| `vscode-gui.mjs` + `vscode-probe/` | 真实 VS Code GUI 验收：隔离 `--user-data-dir` / `--extensions-dir` 安装 VSIX 与驱动扩展，以 CDP 截图并读取 webview iframe，以 Windows UIA 取树快照；阶段 1 打开 2 个视图与 9 个自定义编辑器，阶段 2 重载验证只读拦截。用法：`node tools/acceptance/vscode-gui.mjs --edition all`（或 `151` / `137` / `171`） |
| `standalone-visible.mjs` | 独立本地 Web/CLI 的**可见**系统 Edge 验收（非 headless）：视频 Range/播放、HTML、XAML、`.lnk` 表单保存与 `.exe`、子树、存储器、资源树、对比、鉴权拒绝、UIA 窗口、控制台/404 卫生。用法：`node tools/acceptance/standalone-visible.mjs` |
| `dsh-visible.mjs` | 隔离 `DSH_HOME` + 临时 `USERPROFILE` + **可见** Edge 的真实 DSH 验收：真实 UI 进 IDE、面板点击 3D、真实 `Ctrl+Shift+P` 命令面板输入执行、Explorer 右键菜单、刷新重开、UIA。用法：`node tools/acceptance/dsh-visible.mjs` |
| `uia-windows.ps1` | PowerShell UIAutomation 辅助脚本：按窗口标题枚举顶层窗口及后代控件为 JSON（供两个 GUI 脚本调用）。也有一行命令用法：`powershell -File tools/acceptance/uia-windows.ps1 -TitleLike "Visual Studio Code" -Out uia.json` |

注意：

- `vscode-gui.mjs` 的 1.151.1 默认使用标准路径 `C:\Program Files\Microsoft VS Code\Code.exe`，1.137.0 与 1.71.2 分别用环境变量 `WISPKIT_VSCODE_137` / `WISPKIT_VSCODE_171` 指定 `Code.exe` 路径；缺失的版本会 `SKIP`。1.71.2 的 Electron 不支持 Playwright `connectOverCDP`，脚本自动回退 raw CDP（截图 + 主框架 DOM）。
- `dsh-visible.mjs` 不会触碰 `~/.dsh` 与正在使用的 3080 端口；它另外使用临时 `USERPROFILE`，避免在工作区外写入。可用 `WISPKIT_IDE_CODE_DIR` 指定 `dsh-ide-code` 检出目录（默认取仓库同级 `../dsh-research/dsh-ide-code`），`DSH_BIN` 指定 `dsh` 入口（默认从 `PATH` 调 `dsh`），`EDGE_PATH` 指定 Edge 可执行文件。
- `vscode-probe/` 是一个仅用于验收的私有扩展（`narnat-local.wispkit-acceptance-probe`），由 `vscode-gui.mjs` 临时打包并安装到隔离扩展目录，不进 VSIX。
- 这些验收不替代日常门禁 `tests/unit`、`tests/contract`、`tests/e2e`；它们验证的是真实宿主里的安装、激活、渲染与关键交互。
