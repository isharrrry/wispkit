#!/usr/bin/env node
/**
 * 构建 wispkit-dsh 发布包到 out/dsh-plugin（唯一出口，可重复清理重建）：
 *   ① out/dsh-plugin/host/pure.js —— 从 out/node 的 Wispkit 纯逻辑打包；
 *   ② out/dsh-plugin/host/graph3d.js + index.js —— 复制 src/adapters/inbound/dsh 源码；
 *   ③ out/dsh-plugin/media/graph3d.{js,css} —— 复制 out/web 的浏览器产物；
 *   ④ out/dsh-plugin/demo/* —— 复制默认只读演示夹具（demo.md / demo.mmd）；
 *   ⑤ out/dsh-plugin/client.js —— 把客户端源码包进 window.__ModuleLoader__.load；
 *   ⑥ 复制包清单、Cordis 补丁与 README，形成可直接 npm pack 的目录。
 * 复用 Wispkit 根 node_modules 的 esbuild，不要求为发布包单独 npm install。
 */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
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

// ② Host 源码
copyFileSync(join(sourceRoot, 'index.js'), join(outRoot, 'index.js'))
copyFileSync(join(sourceRoot, 'host', 'graph3d.js'), join(outRoot, 'host', 'graph3d.js'))

// ③ 浏览器媒体产物
for (const name of ['graph3d.js', 'graph3d.css']) {
  const source = join(wispkitRoot, 'out', 'web', name)
  if (!existsSync(source)) {
    console.error(`build: 缺少源产物 ${source}，请先在 Wispkit 根运行 npm run compile`)
    process.exit(1)
  }
  copyFileSync(source, join(outRoot, 'media', name))
}

// ④ 默认演示夹具
for (const name of ['demo.md', 'demo.mmd']) {
  copyFileSync(join(wispkitRoot, 'tests', 'dsh', 'fixtures', name), join(outRoot, 'demo', name))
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
