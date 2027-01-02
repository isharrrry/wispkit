#!/usr/bin/env node
/**
 * 构建 wispkit-dsh 发布包到 out/dsh-plugin（唯一出口，可重复清理重建）：
 *   ① out/dsh-plugin/host/pure.js —— 从 out/node 的 Wispkit 纯逻辑打包（自检用）；
 *   ② out/dsh-plugin/host/core.js + index.js —— DSH Host 路由核心（复用 standalone HTTP 路由）与入口；
 *   ③ out/dsh-plugin/media/* —— 复制 out/web 的全部浏览器产物；
 *   004 out/dsh-plugin/demo/* —— 复制默认只读演示夹具（demo.md / demo.mmd）；
 *   ⑤ out/dsh-plugin/client.js —— 把客户端源码包进 window.__ModuleLoader__.load；
 *   ⑥ 复制包清单、Cordis 补丁与 README，形成可直接 npm pack 的目录。
 * 复用 Wispkit 根 node_modules 的 esbuild，不要求为发布包单独 npm install。
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, copyFileSync, cpSync, mkdirSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const wispkitRoot = resolve(packageRoot, '..', '..')
const outRoot = join(wispkitRoot, 'out', 'dsh-plugin')
const sourceRoot = join(wispkitRoot, 'src', 'adapters', 'inbound', 'dsh')

const requireFromWispkit = createRequire(resolve(wispkitRoot, 'package.json'))
const { build, transform } = requireFromWispkit('esbuild')

rmSync(outRoot, { recursive: true, force: true })
mkdirSync(join(outRoot, 'host'), { recursive: true })
mkdirSync(join(outRoot, 'media'), { recursive: true })
mkdirSync(join(outRoot, 'demo'), { recursive: true })
cpSync(join(wispkitRoot, 'out', 'integrations'), join(outRoot, 'integrations'), { recursive: true })

// ① host/pure.js
const pureEntry = [
  "export { graphSourceKind, extractElementsForSource } from './out/node/application/graph3d/model/sources.js'",
  "export { attachNodeImages } from './out/node/application/graph3d/use-cases.js'",
  "export { renderGraph3dPage } from './out/node/ui/graph3d/page.js'",
  "export { setLocale, currentLocale } from './out/node/application/shared/i18n/index.js'",
  "export { generateNonce } from './out/node/adapters/inbound/vscode/webview/nonce.js'",
].join('\n')
await build({
  stdin: { contents: pureEntry, resolveDir: wispkitRoot, loader: 'js' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  outfile: join(outRoot, 'host', 'pure.js'),
  logLevel: 'warning',
})

// ② Host 源码：core.js 从 out/node 打包（复用 standalone HTTP 路由/页面/消息桥），index.js 为入口
const hostEntry = join(wispkitRoot, 'out', 'node', 'adapters', 'inbound', 'dsh', 'host', 'main.js')
if (!existsSync(hostEntry)) {
  console.error(`build: 缺少编译产物 ${hostEntry}，请先在 Wispkit 根运行 npm run compile`)
  process.exit(1)
}
await build({
  entryPoints: [hostEntry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  outfile: join(outRoot, 'host', 'core.js'),
  logLevel: 'warning',
})
copyFileSync(join(sourceRoot, 'index.js'), join(outRoot, 'index.js'))

// ③ 浏览器媒体产物（全部 out/web 页面资源）
const webRoot = join(wispkitRoot, 'out', 'web')
if (!existsSync(webRoot)) {
  console.error(`build: 缺少源产物 ${webRoot}，请先在 Wispkit 根运行 npm run compile`)
  process.exit(1)
}
for (const name of readdirSync(webRoot)) {
  copyFileSync(join(webRoot, name), join(outRoot, 'media', name))
}

// ④ 默认演示夹具
for (const name of ['demo.md', 'demo.mmd']) {
  copyFileSync(join(wispkitRoot, 'tests', 'dsh', 'fixtures', name), join(outRoot, 'demo', name))
}

// ④b XAML 渲染器（Windows 可选组件；存在时随插件分发，找不到时页面按源码降级）
const xamlRendererRoot = join(wispkitRoot, 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows')
if (existsSync(join(xamlRendererRoot, 'XamlRender.exe'))) {
  mkdirSync(join(outRoot, 'xaml-render'), { recursive: true })
  for (const name of readdirSync(xamlRendererRoot)) {
    if (name.endsWith('.pdb')) continue
    copyFileSync(join(xamlRendererRoot, name), join(outRoot, 'xaml-render', name))
  }
}

// ⑤ client.js
const clientSrc = readFileSync(join(sourceRoot, 'client', 'index.js'), 'utf8')
const full = `window.__ModuleLoader__.load({\n  id: 'wispkit-dsh',\n  factory(require) {\n${clientSrc}\n  },\n})\n`
const minified = await transform(full, { minify: true, target: 'es2020', charset: 'utf8', legalComments: 'none' })
writeFileSync(join(outRoot, 'client.js'), minified.code)

// ⑥ 发布清单与说明
for (const name of ['package.json', 'cordis.patch.yml', 'README.md']) {
  copyFileSync(join(packageRoot, name), join(outRoot, name))
}

console.log('build: out/dsh-plugin 就绪（host + media + demo + client.js + 发布清单）')
