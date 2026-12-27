#!/usr/bin/env node
/**
 * 真实 DSH 页面 v2 验收：apiVersion/capabilities、侧栏面板、命令、3D 渲染。
 * 产物：tests/artifacts/acceptance/dsh/probes/
 * 环境变量：DSH_URL / DSH_HOME / MMD_PATH / EDGE_PATH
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

const summary = { steps: [], consoleErrors: [] }
const step = (name, ok, detail) => {
  summary.steps.push({ name, ok, detail })
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ headless: true, executablePath: EDGE_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => { if (m.type() === 'error') summary.consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => summary.consoleErrors.push(String(e).slice(0, 300)))

const shot = async (name) => { await page.screenshot({ path: join(verifyDir, `${name}.png`) }).catch(() => {}) }

const serviceExpr = `(window.__IDE_CODE__ && window.__IDE_CODE__.G && window.__IDE_CODE__.G.ideCodeExtensions && window.__IDE_CODE__.G.ideCodeExtensions.service)`

await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(7000)

// ① apiVersion / capabilities / 注册清单
const meta = await page.evaluate((expr) => {
  const svc = eval(expr)
  if (!svc) return { ok: false }
  return {
    ok: true,
    apiVersion: svc.apiVersion,
    capabilities: svc.capabilities,
    tools: svc.listTools().map((t) => t.id),
    panels: svc.listSidebarPanels().map((p) => p.id),
    commands: svc.listCommands().map((c) => c.id),
    menus: svc.listMenus().map((m) => `${m.id}@${m.location}`),
  }
}, serviceExpr)
step('apiVersion === 2', meta.ok && meta.apiVersion === 2, `apiVersion=${meta.ok ? meta.apiVersion : 'no-service'}`)
step('capabilities 全 true', meta.ok && meta.capabilities && Object.values(meta.capabilities).every((v) => v === true), JSON.stringify(meta.capabilities))
step('面板已注册 wispkit.panel', meta.ok && (meta.panels || []).includes('wispkit.panel'), JSON.stringify(meta.panels))
step('命令已注册 wispkit.openGraph3d', meta.ok && (meta.commands || []).includes('wispkit.openGraph3d'), JSON.stringify(meta.commands))
step('菜单已注册 wispkit.openGraph3d.menu', meta.ok && (meta.menus || []).some((m) => m.startsWith('wispkit.openGraph3d.menu')), JSON.stringify(meta.menus))

// ② 进入 IDE
await page.evaluate(() => { const G = window.__IDE_CODE__?.G; if (G?.enterIde) G.enterIde() })
await page.waitForTimeout(5000)
const overlay = await page.evaluate(() => document.querySelectorAll('.ide-overlay-root').length)
step('IDE 覆盖层出现', overlay > 0, `count=${overlay}`)
await shot('10-ide')

// ③ 活动栏 Wispkit 入口 + 展开面板
const activityButtons = await page.evaluate(() => Array.from(document.querySelectorAll('.ide-overlay-root button, .ide-overlay-root [role="button"], .ide-overlay-root [role="tab"]')).map((b) => ({ cls: String(b.className).slice(0, 60), text: (b.textContent || '').trim().slice(0, 30), aria: (b.getAttribute('aria-label') || '').slice(0, 40), title: (b.getAttribute('title') || '').slice(0, 40) })).filter((b) => b.text || b.aria || b.title))
writeFileSync(join(verifyDir, 'activity-buttons.json'), JSON.stringify(activityButtons, null, 2))
const wispkitEntry = activityButtons.find((b) => (b.text || '').includes('Wispkit') || (b.aria || '').includes('Wispkit') || (b.title || '').includes('Wispkit'))
step('活动栏出现 Wispkit 侧栏入口', wispkitEntry !== undefined, wispkitEntry ? JSON.stringify(wispkitEntry) : '未找到')

// 点击入口（fallback openSidebarPanel）
const clickedEntry = await page.evaluate((expr) => {
  const btn = Array.from(document.querySelectorAll('.ide-overlay-root button, .ide-overlay-root [role="button"]')).find((b) => (b.textContent || '').includes('Wispkit') || (b.getAttribute('aria-label') || '').includes('Wispkit') || (b.getAttribute('title') || '').includes('Wispkit'))
  if (btn) { btn.click(); return 'ui-click' }
  const svc = eval(expr)
  if (svc && typeof svc.openSidebarPanel === 'function') { svc.openSidebarPanel('wispkit.panel'); return 'openSidebarPanel-api' }
  return 'none'
}, serviceExpr)
step('展开 Wispkit 面板', clickedEntry !== 'none', clickedEntry)
await page.waitForTimeout(2000)

const panelCount = await page.evaluate(() => document.querySelectorAll('[data-panel-id="wispkit.panel"]').length)
step('面板内容出现', panelCount > 0, `count=${panelCount}`)
await shot('11-panel')

// ④ 面板文件列表 + 点击打开 3D
const panelFiles = await page.evaluate(() => Array.from(document.querySelectorAll('[data-panel-id="wispkit.panel"] button')).map((b) => (b.textContent || '').trim()).filter((t) => /\.(md|mmd|markdown|mermaid)$/i.test(t)))
step('面板列出 .md/.mmd 文件', panelFiles.length >= 2, JSON.stringify(panelFiles))
const clickFile = await page.evaluate(() => {
  const btn = Array.from(document.querySelectorAll('[data-panel-id="wispkit.panel"] button')).find((b) => /\.(md|mmd)$/i.test((b.textContent || '').trim()))
  if (!btn) return ''
  btn.click()
  return (btn.textContent || '').trim()
})
step('点击面板文件打开 3D', clickFile !== '', clickFile)
await page.waitForTimeout(3000)

const toolTab = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)
step('工具标签出现', toolTab > 0, `count=${toolTab}`)
await shot('12-tool-from-panel')

// ⑤ iframe canvas + selftest
const frame = page.frames().find((f) => f.url().includes('/wispkit/page'))
if (frame) {
  const canvasCount = await frame.evaluate(() => document.querySelectorAll('canvas').length).catch(() => -1)
  step('iframe 内出现 canvas', canvasCount > 0, `count=${canvasCount}`)
  const selftest = await frame.evaluate(() => {
    const st = window.__wispkitGraph3dSelftest
    if (!st || typeof st.layouts !== 'function') return { available: false }
    const layouts = st.layouts()
    return { available: true, totalNodes: layouts.reduce((s, l) => s + l.nodes.length, 0), layouts: layouts.map((l) => ({ side: l.side, nodes: l.nodes.length })) }
  }).catch((e) => ({ available: false, error: String(e) }))
  step('__wispkitGraph3dSelftest 可用', selftest.available === true, JSON.stringify(selftest).slice(0, 160))
  step('布局数据非空', selftest.available === true && selftest.totalNodes > 0, `总节点=${selftest.totalNodes}`)
  await shot('13-canvas')
} else {
  step('iframe 定位', false, '未找到 frame')
}

// ⑥ 命令 executeCommand 打开工具
await page.evaluate((expr) => { const svc = eval(expr); if (svc) return svc.executeCommand('wispkit.openGraph3d') }, serviceExpr)
await page.waitForTimeout(1500)
const afterCommand = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)
step('executeCommand 打开工具', afterCommand > 0, `count=${afterCommand}`)

writeFileSync(join(verifyDir, 'summary.json'), JSON.stringify({ ...summary, time: new Date().toISOString() }, null, 2))
await browser.close()
