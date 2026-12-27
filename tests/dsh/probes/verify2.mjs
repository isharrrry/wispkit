#!/usr/bin/env node
/**
 * 深度证据采集：完整 __wispkitGraph3dSelftest 数据 + 工具标签 DOM 结构 + 关闭/重开验证。
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const verifyDir = join(root, 'tests', 'artifacts', 'acceptance', 'dsh', 'probes')
mkdirSync(verifyDir, { recursive: true })

const DSH_URL = process.env.DSH_URL
const DSH_HOME = process.env.DSH_HOME
const MMD_PATH = process.env.MMD_PATH || join(root, 'tests', 'dsh', 'fixtures', 'demo.mmd')
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const require = createRequire(join(DSH_HOME, 'profiles', 'web', 'package.json'))
const { chromium } = require('playwright-core')

const browser = await chromium.launch({ headless: true, executablePath: EDGE_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(7000)

// 进入 IDE + 打开工具
await page.evaluate(() => { const G = window.__IDE_CODE__?.G; if (G?.enterIde) G.enterIde() })
await page.waitForTimeout(5000)
await page.evaluate(() => { const s = window.__IDE_CODE__?.G?.ideCodeExtensions?.service; if (s) s.openTool('wispkit.graph3d') })
await page.waitForTimeout(2000)

// 输入路径 + 打开
await page.evaluate((p) => {
  const input = document.querySelector('[data-tool-id="wispkit.graph3d"] input[type="text"]')
  if (!input) return
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, p)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, MMD_PATH)
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"] button')).find((x) => (x.textContent || '').includes('打开'))
  if (b) b.click()
})
await page.waitForTimeout(5000)

// 工具标签 DOM 结构
const tabDom = await page.evaluate(() => Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"]')).map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 60), text: (el.textContent || '').trim().slice(0, 40) })))

const frame = page.frames().find((f) => f.url().includes('/wispkit/page'))
const deep = await frame.evaluate(() => {
  const st = window.__wispkitGraph3dSelftest
  const canvases = Array.from(document.querySelectorAll('canvas')).map((c) => ({ w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight }))
  const layouts = st.layouts().map((l) => ({ side: l.side, strategy: l.strategy, algorithm: l.algorithm, mutex: l.mutex, danglingEdgeCount: l.danglingEdgeCount, edgeCount: l.edgeCount, nodes: l.nodes.map((n) => ({ id: n.id, label: n.label, origin: n.origin, x: n.x, y: n.y, z: n.z, radius: n.radius })) }))
  const labelPlans = st.labelPlans().length
  const imagePlans = st.imagePlans().length
  const webgl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } })()
  return { canvases, layouts, labelPlans, imagePlans, webgl }
})

writeFileSync(join(verifyDir, 'selftest.json'), JSON.stringify(deep, null, 2))
writeFileSync(join(verifyDir, 'tab-dom.json'), JSON.stringify(tabDom, null, 2))

// 关闭工具 → 验证移除
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"] button')).find((x) => (x.textContent || '').includes('关闭'))
  if (b) b.click()
})
await page.waitForTimeout(1500)
const afterClose = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)

// 重开 → 验证可再次打开
await page.evaluate(() => { const s = window.__IDE_CODE__?.G?.ideCodeExtensions?.service; if (s) s.openTool('wispkit.graph3d') })
await page.waitForTimeout(1500)
const afterReopen = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)

await page.screenshot({ path: join(verifyDir, '07-reopen.png') }).catch(() => {})

console.log('TAB_DOM ' + JSON.stringify(tabDom))
console.log('CANVASES ' + JSON.stringify(deep.canvases))
console.log('LAYOUTS ' + JSON.stringify(deep.layouts.map((l) => ({ side: l.side, nodes: l.nodes.length, edges: l.edgeCount, coords: l.nodes.slice(0, 2).map((n) => `${n.label}@(${n.x.toFixed(2)},${n.y.toFixed(2)},${n.z.toFixed(2)})`) }))))
console.log('LABEL_PLANS ' + deep.labelPlans + ' IMAGE_PLANS ' + deep.imagePlans + ' WEBGL ' + deep.webgl)
console.log('AFTER_CLOSE ' + afterClose + ' AFTER_REOPEN ' + afterReopen)

await browser.close()
