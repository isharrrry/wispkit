#!/usr/bin/env node
/**
 * 真实 DSH 页面 editableDocument probe 验收：
 *   registerEditableDocument → openDocument('.wprobe') → 渲染（无 Monaco）
 *   → markDirty → save → revision r1→r2 → 无 fs.write（磁盘哨兵文件不变）→ 关闭无残留。
 * 产物：tests/artifacts/acceptance/dsh/probes/
 * 环境变量：DSH_URL / DSH_HOME / EDGE_PATH / WPROBE_PATH（磁盘哨兵 probe.wprobe 绝对路径）
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const verifyDir = join(root, 'tests', 'artifacts', 'acceptance', 'dsh', 'probes')
mkdirSync(verifyDir, { recursive: true })

const DSH_URL = process.env.DSH_URL
const DSH_HOME = process.env.DSH_HOME
const WPROBE_PATH = process.env.WPROBE_PATH || join(root, 'tests', 'dsh', 'fixtures', 'probe.wprobe')
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const require = createRequire(join(DSH_HOME, 'profiles', 'web', 'package.json'))
const { chromium } = require('playwright-core')

const summary = { steps: [], consoleErrors: [] }
const step = (name, ok, detail) => {
  summary.steps.push({ name, ok, detail })
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const beforeDisk = existsSync(WPROBE_PATH) ? readFileSync(WPROBE_PATH, 'utf8') : '<missing>'

const browser = await chromium.launch({ headless: true, executablePath: EDGE_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => { if (m.type() === 'error') summary.consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => summary.consoleErrors.push(String(e).slice(0, 300)))
const shot = async (name) => { await page.screenshot({ path: join(verifyDir, `${name}.png`) }).catch(() => {}) }

const serviceExpr = `(window.__IDE_CODE__ && window.__IDE_CODE__.G && window.__IDE_CODE__.G.ideCodeExtensions && window.__IDE_CODE__.G.ideCodeExtensions.service)`

await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(7000)

// ① 文档 provider 已注册
const reg = await page.evaluate(() => {
  const svc = window.__IDE_CODE__ && window.__IDE_CODE__.G && window.__IDE_CODE__.G.ideCodeExtensions && window.__IDE_CODE__.G.ideCodeExtensions.service
  if (!svc) return { ok: false }
  return { ok: true, docs: svc.listEditableDocuments().map((d) => d.id), caps: svc.capabilities }
})
step('listEditableDocuments 含 v2editable.probe', reg.ok && (reg.docs || []).includes('v2editable.probe'), JSON.stringify(reg))
step('capabilities.editableDocument===true', reg.ok && reg.caps && reg.caps.editableDocument === true)

// ② 进入 IDE + 等待 project 就绪 + openDocument
await page.evaluate(() => { const G = window.__IDE_CODE__?.G; if (G?.enterIde) G.enterIde() })
let projectReady = false
let projectRoot = ''
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000)
  projectRoot = await page.evaluate(() => window.__IDE_CODE__?.G?.projectRoot || '')
  if (projectRoot) { projectReady = true; break }
}
step('project 已打开（G.projectRoot 非空）', projectReady, projectRoot)
const openDiag = await page.evaluate(() => {
  const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
  const svc = G && G.ideCodeExtensions && G.ideCodeExtensions.service
  if (!svc) return { svcExists: false, projectRoot: G && G.projectRoot }
  let ret
  try { ret = svc.openDocument('probe.wprobe') } catch (e) { ret = 'throw:' + String(e) }
  return { svcExists: true, ret, projectRoot: G.projectRoot }
})
console.log('OPEN_DIAG ' + JSON.stringify(openDiag))
await page.waitForTimeout(4000)

const docCount = await page.evaluate(() => document.querySelectorAll('[data-doc-id="v2editable.probe"]').length)
step('editable 标签出现', docCount > 0, `count=${docCount}`)
await shot('30-editable')

// ③ 渲染组件 + 无 Monaco
const render = await page.evaluate(() => {
  const doc = document.querySelector('[data-doc-id="v2editable.probe"]')
  if (!doc) return { found: false }
  return {
    found: true,
    hasProbe: !!doc.querySelector('[data-v2-probe]'),
    text: (doc.querySelector('[data-v2-probe-text]') || {}).textContent || '',
    dirty: (doc.querySelector('[data-v2-probe-dirty]') || {}).textContent || '',
    revision: (doc.querySelector('[data-v2-probe-revision]') || {}).textContent || '',
    monacoCount: doc.querySelectorAll('.monaco-editor').length,
  }
})
step('渲染组件可见（data-v2-probe）', render.found && render.hasProbe, JSON.stringify(render))
step('初始内容 probe v1 + revision r1', render.text === 'probe v1' && render.revision.includes('r1'), `text=${render.text} rev=${render.revision}`)
step('editable 标签无 Monaco 编辑器', render.monacoCount === 0, `monaco=${render.monacoCount}`)

// ④ markDirty：点击后轮询等待 React commit，直到 DOM 出现 dirty=true（最多 3 秒）
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-markdirty]'); if (b) b.click() })
const dirtyBecameTrue = await page.waitForFunction(() => {
  const el = document.querySelector('[data-v2-probe-dirty]')
  return el !== null && (el.textContent || '').includes('dirty=true')
}, null, { timeout: 3000, polling: 100 }).then(() => true).catch(() => false)
const afterDirty = await page.evaluate(() => ({
  text: (document.querySelector('[data-v2-probe-text]') || {}).textContent || '',
  dirty: (document.querySelector('[data-v2-probe-dirty]') || {}).textContent || '',
}))
step('markDirty 后内容 probe v2', afterDirty.text === 'probe v2', JSON.stringify(afterDirty))
step('markDirty 后 dirty 变 true（DOM）', dirtyBecameTrue, `dirtyBecameTrue=${dirtyBecameTrue} 实际=${afterDirty.dirty}`)

// ④b 等待 ≥1000ms：断言无自动保存（saveCalls 仍 0）、dirty 保持 true（D1 自动保存跳过 editable）
await page.waitForTimeout(1200)
const afterIdle = await page.evaluate(() => ({
  saveCallsLen: (window.__v2ProbeSaveCalls || []).length,
  dirty: (document.querySelector('[data-v2-probe-dirty]') || {}).textContent || '',
}))
step('等待 1200ms 无自动保存（saveCalls 仍 0）', afterIdle.saveCallsLen === 0, `saveCalls=${afterIdle.saveCallsLen}`)
step('等待 1200ms 后 dirty 仍为 true', afterIdle.dirty.includes('dirty=true'), afterIdle.dirty)

// ⑤ save → revision r1 → r2
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-save]'); if (b) b.click() })
await page.waitForTimeout(800)
// 第二次：再 markDirty → 等 dirty=true 提交 → save
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-markdirty]'); if (b) b.click() })
await page.waitForFunction(() => (document.querySelector('[data-v2-probe-dirty]') || {}).textContent?.includes('dirty=true'), null, { timeout: 3000, polling: 100 }).catch(() => {})
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-save]'); if (b) b.click() })
await page.waitForTimeout(800)

const saveCalls = await page.evaluate(() => window.__v2ProbeSaveCalls || [])
step('saveDocument 收到 revision r1→r2', saveCalls.length === 2 && saveCalls[0].revision === 'r1' && saveCalls[1].revision === 'r2', JSON.stringify(saveCalls))
step('saveDocument 收到 path=probe.wprobe', saveCalls.every((c) => c.path === 'probe.wprobe'), JSON.stringify(saveCalls.map((c) => c.path)))
await shot('31-after-save')

// ⑥ 无 fs.write：磁盘哨兵文件内容不变
const afterDisk = existsSync(WPROBE_PATH) ? readFileSync(WPROBE_PATH, 'utf8') : '<missing>'
step('磁盘 probe.wprobe 未被写入（仍 probe v1）', beforeDisk === afterDisk && afterDisk === 'probe v1\n', `before=${JSON.stringify(beforeDisk)} after=${JSON.stringify(afterDisk)}`)

// ⑦ 关闭无残留
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-close]'); if (b) b.click() })
await page.waitForTimeout(1500)
const afterClose = await page.evaluate(() => document.querySelectorAll('[data-doc-id="v2editable.probe"]').length)
const disposed = await page.evaluate(() => window.__v2ProbeDisposed === true)
step('关闭 editable 标签后无残留', afterClose === 0, `count=${afterClose}`)
step('disposeDocument 被调用', disposed === true, `disposed=${disposed}`)

writeFileSync(join(verifyDir, 'editable-summary.json'), JSON.stringify({ ...summary, saveCalls, beforeDisk, afterDisk, time: new Date().toISOString() }, null, 2))
await browser.close()
