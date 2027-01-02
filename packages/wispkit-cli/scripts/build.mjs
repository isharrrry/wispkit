#!/usr/bin/env node
/**
 * Stage the standalone CLI release package into out/wispkit-cli:
 *   - wispkit.cjs (self-contained CJS bundle from out/wispkit.cjs)
 *   - web/ (browser runtime assets copied from out/web)
 *   - package.json + README.md from packages/wispkit-cli
 * `npm run package:cli` then packs this directory into dist/wispkit-cli-<version>.tgz.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(packageRoot, '..', '..')
const sourceBundle = join(repoRoot, 'out', 'wispkit.cjs')
const sourceWeb = join(repoRoot, 'out', 'web')
const outRoot = join(repoRoot, 'out', 'wispkit-cli')

if (!existsSync(sourceBundle) || !existsSync(sourceWeb)) {
	console.error('build:cli: 缺少 out/wispkit.cjs 或 out/web，请先在仓库根运行 npm run compile')
	process.exit(1)
}

rmSync(outRoot, { recursive: true, force: true })
mkdirSync(outRoot, { recursive: true })

const bundleText = readFileSync(sourceBundle, 'utf8')
if (!bundleText.startsWith('#!')) {
	console.error('build:cli: out/wispkit.cjs 缺少 shebang，无法作为可执行 bin 分发')
	process.exit(1)
}
copyFileSync(sourceBundle, join(outRoot, 'wispkit.cjs'))
cpSync(sourceWeb, join(outRoot, 'web'), { recursive: true })
cpSync(join(repoRoot, 'out', 'integrations'), join(outRoot, 'integrations'), { recursive: true })
copyFileSync(join(packageRoot, 'package.json'), join(outRoot, 'package.json'))
copyFileSync(join(packageRoot, 'README.md'), join(outRoot, 'README.md'))

for (const required of ['wispkit.cjs', 'package.json', 'README.md', 'web/graph3d.js', 'web/mermaid-lib.js', 'web/markdown.css']) {
	if (!existsSync(join(outRoot, required))) {
		console.error(`build:cli: 暂存包缺少 ${required}`)
		process.exit(1)
	}
}
console.log('build: out/wispkit-cli 就绪（wispkit.cjs + web/ + 发布清单）')
