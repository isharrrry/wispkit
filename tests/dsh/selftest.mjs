#!/usr/bin/env node
/**
 * wispkit-dsh 发布包自检（不启动服务器；先运行 npm run build:dsh）：
 *   ① 纯逻辑解析 demo.mmd 出节点；
 *   ② 页面渲染含 meta / 脚本 / acquireVsCodeApi 桩 / 主题 class；
 *   ③ 安全边界：默认根 + 根外路径拒绝；
 *   ④ client.js 构建产物含模块注册与工具 id。
 * 用法：先 npm run build:dsh，再 npm run test:dsh
 */
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const pluginRoot = join(root, 'out', 'dsh-plugin')
const graph = await import(pathToFileURL(join(pluginRoot, 'host', 'graph3d.js')).href)

let passed = 0
let failed = 0
const check = (name, cond, detail) => {
  if (cond) {
    passed += 1
    console.log(`  ok   ${name}`)
  } else {
    failed += 1
    console.error(`  FAIL ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  }
}

// ① 纯逻辑解析
const mmd = join(pluginRoot, 'demo', 'demo.mmd')
const parsed = await graph.parseGraph(mmd)
const first = parsed.elements[0]
check('demo.mmd 解析出元素', parsed.elements.length >= 1, `elements=${parsed.elements.length}`)
check('解析出节点', first !== undefined && first.nodes.length >= 3, first === undefined ? 'no element' : `nodes=${first.nodes.length}`)
check('节点含 id/label', first !== undefined && first.nodes.every((n) => typeof n.id === 'string' && typeof n.label === 'string'))

// ①b markdown 围栏分支
const md = await graph.parseGraph(join(pluginRoot, 'demo', 'demo.md'))
const mdFirst = md.elements[0]
check('demo.md 围栏解析出流程图', md.elements.length >= 1 && mdFirst !== undefined && mdFirst.kind === 'flowchart', `elements=${md.elements.length} nodes=${mdFirst === undefined ? 0 : mdFirst.nodes.length}`)
check('demo.md 解析出节点', mdFirst !== undefined && mdFirst.nodes.length >= 3, mdFirst === undefined ? 'no element' : `nodes=${mdFirst.nodes.length}`)

// ② 页面渲染
const html = await graph.renderGraph3dHtml(mmd, 'dark')
check('页面含数据 meta', html.includes('wispkit-3d-data'))
check('页面含运行时脚本', html.includes('/wispkit/asset/graph3d.js'))
check('页面含样式引用', html.includes('/wispkit/asset/graph3d.css'))
check('页面含 acquireVsCodeApi 桩', html.includes('window.acquireVsCodeApi'))
check('页面含主题 class', html.includes('vscode-dark'))

// ③ 安全边界
const roots = graph.allowedRoots()
check('默认根为打包自带 demo', roots.length === 1 && roots[0].includes('demo'))
await assert.rejects(
  () => graph.assertAllowedPath('C:/Windows/System32/drivers/etc/hosts', roots),
  /outside allowed roots|not found/,
)
await assert.rejects(
  () => graph.parseGraph(join(root, 'package.json'), roots),
  /outside allowed roots|not found|only \.md/,
)
check('根外路径被拒绝', true)

// ③b 文件枚举
const listed = await graph.listSourceFiles(roots)
check('listSourceFiles 枚举出 demo 文件', listed.length >= 2 && listed.some((p) => p.endsWith('demo.mmd')) && listed.some((p) => p.endsWith('demo.md')), `files=${listed.length}`)
check('枚举文件均为源文件扩展名', listed.every((p) => /\.(md|markdown|mmd|mermaid)$/i.test(p)))

// ③c 白名单旁路修复：根外 root 被拒（listSourceFiles 不枚举根外目录）
const outsideList = await graph.listSourceFiles(['C:/Windows/System32'])
check('根外 root 被拒（listSourceFiles 不枚举）', outsideList.length === 0, `files=${outsideList.length}`)

// ③d 符号链接逃逸被拒（若系统允许创建 symlink）
let symlinkTested = false
let symlinkRejected = false
try {
  const linkPath = join(pluginRoot, 'demo', '.escape-link')
  const outsideTarget = join(tmpdir(), 'wispkit-escape-target')
  mkdirSync(outsideTarget, { recursive: true })
  try {
    symlinkSync(outsideTarget, linkPath, 'junction')
  } catch {
    symlinkSync(outsideTarget, linkPath, 'dir')
  }
  const escapeList = await graph.listSourceFiles([linkPath])
  symlinkTested = true
  symlinkRejected = escapeList.length === 0
  rmSync(linkPath, { force: true })
  rmSync(outsideTarget, { recursive: true, force: true })
} catch {
  // 系统不允许创建 symlink，跳过
}
if (symlinkTested) {
  check('符号链接逃逸被拒', symlinkRejected, symlinkRejected ? '' : 'escapeList 非空')
} else {
  check('符号链接逃逸测试跳过（无法创建 symlink）', true, 'skipped')
}

// ④ client.js 构建产物
const clientJs = join(pluginRoot, 'client.js')
check('client.js 已生成', existsSync(clientJs))
const clientText = existsSync(clientJs) ? readFileSync(clientJs, 'utf8') : ''
check('client.js 含模块注册', clientText.includes('__ModuleLoader__') && clientText.includes('wispkit-dsh'))
check('client.js 注册 wispkit.graph3d', clientText.includes('wispkit.graph3d'))
check('client.js 声明 ideCode 注入', clientText.includes('ideCode'))
check('client.js 含 v2 registerCommand', clientText.includes('registerCommand') && clientText.includes('wispkit.openGraph3d'))
check('client.js 含 v2 registerSidebarPanel', clientText.includes('registerSidebarPanel') && clientText.includes('wispkit.panel'))
check('client.js 含 v2 registerMenu', clientText.includes('registerMenu') && clientText.includes('wispkit.openGraph3d.menu'))

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
