# wispkit-cli

Wispkit 的独立本地 Web / CLI 发行包：一个自包含的 `wispkit.cjs` 加一套 `web/` 浏览器运行时，不依赖 VS Code，也不需要仓库源码或 `node_modules`。启动的 HTTP 服务只监听回环地址（`127.0.0.1` / `localhost` / `[::1]`），并使用会话 token 保护访问。

## 安装

需要 Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`（与仓库构建环境一致）。

```powershell
# 在 Wispkit 仓库根目录先构建发行包（或从 GitHub Release 下载 wispkit-cli-<version>.tgz）
npm run compile
npm run package:cli        # → dist/wispkit-cli-0.2.20.tgz

# 全局安装（Windows / macOS / Linux 同一命令）
npm install -g .\dist\wispkit-cli-0.2.20.tgz
```

安装后 `wispkit` 进入 PATH。想先试用而不全局安装，也可以直接运行：

```powershell
node .\packages\wispkit-cli\scripts\build.mjs
node .\out\wispkit-cli\wispkit.cjs --help
```

卸载：`npm uninstall -g wispkit-cli`。

## 使用

```powershell
wispkit --version
wispkit --help
wispkit open .\README.zh-CN.md          # 启动本地服务并打开该文件
wispkit web --root . --port 0 --open    # 浏览目录（随机回环端口）
wispkit serve .\docs\architecture.md    # open 的别名
```

- `--view`：`markdown | mermaid | image | video | html | xaml | readonly | binary | graph3d | subtree | compare | storage`
- `--root`：允许浏览的根目录（默认当前目录）；所有文件读取、写入与系统打开都经 `realpath` + 根白名单校验。
- `--port`：默认 `0`（随机空闲端口）；`--host` 只允许回环地址。
- `--token`：会话 token（默认随机生成）；不接受无 token 的请求。

## 包内布局

```text
wispkit.cjs        esbuild 打出的自包含 CJS 入口（bin: wispkit）
web/               浏览器运行时与静态资源（12 个 webview bundle 的产物 + CSS / 图标 / mermaid-lib）
package.json       包清单
README.md          本文件
```

`wispkit.cjs` 运行时从自身旁边的 `web/` 读取页面资源；请保持二者在同一目录下，不要单独移动 `wispkit.cjs`。

## 能力边界

独立端支持 Markdown、Mermaid 2D、图片、视频、HTML、XAML（Windows + .NET 10 Windows Desktop 运行时）、只读文本、`.lnk` / `.exe` 属性页、3D 图、子树文件 CRUD、资源树、存储器列表与对比（双栏浏览 + `/api/diff`）。不支持的 VS Code 生态能力（`markdown.api.render` / 第三方预览脚本 / drawio 扩展集成 / 扩展命令收集 / 自定义工具执行等）见主仓库的[宿主能力矩阵](../../docs/architecture.zh-CN.md#宿主能力矩阵实现与验证状态)与[已知限制](../../docs/limitations.zh-CN.md)。

## 验证

- `npm run package:cli` 产出的 tarball 由 `tools/acceptance/check-package.mjs` 校验文件清单与入口；
- `node tools/acceptance/check-cli-install.mjs` 会把该 tarball 全局安装到一个临时前缀，运行 `wispkit --version` / `--help`，再用安装出来的 `wispkit web` 起服务并请求首页，验证脱离仓库也能使用；
- 完整验收证据在 `tests/artifacts/acceptance/`（本地生成、gitignored），说明见 [构建与验证](../../docs/build-and-verify.zh-CN.md)。
