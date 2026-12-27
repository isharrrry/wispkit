#!/usr/bin/env node
/**
 * 真实 DSH 页面验收（只读自动化）：playwright-core + 系统 Edge 打开隔离 dsh web，
 * 进入 IDE → 打开 wispkit.graph3d 工具 → 验证 iframe 内 3D canvas / __wispkitGraph3dSelftest。
 *
 * 进入 IDE 优先走 UI 入口（.ide-header-entry / 工作区菜单），失败则用 dsh-ide-code 的
 * 内部 enterIde 驱动覆盖层；打开工具用公开的 ideCode.openTool（可观察入口）。
 *
 * 环境变量：DSH_URL / DSH_HOME / MMD_PATH / EDGE_PATH / HEADLESS
 * 产物：tests/artifacts/acceptance/dsh/probes/（截图 + summary.json + console 日志）
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const verifyDir = join(root, 'tests', 'artifacts', 'acceptance', 'dsh', 'probes')
mkdirSync(verifyDir, { recursive: true })

const DSH_URL = process.env.DSH_URL || ''
const DSH_HOME = process.env.DSH_HOME || ''
const MMD_PATH = process.env.MMD_PATH || join(root, 'tests', 'dsh', 'fixtures', 'demo.mmd')
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const HEADLESS = process.env.HEADLESS !== '0'

if (!DSH_URL) { console.error('缺少 DSH_URL'); process.exit(2) }
if (!DSH_HOME) { console.error('缺少 DSH_HOME'); process.exit(2) }

const require = createRequire(join(DSH_HOME, 'profiles', 'web', 'package.json'))
const { chromium } = require('playwright-core')

const summary = { steps: [], screenshots: [], consoleErrors: [] }
const step = (name, ok, detail) => {
  summary.steps.push({ name, ok, detail })
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  const browser = await chromium.launch({
    headless: HEADLESS,
    executablePath: EDGE_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (msg) => { if (msg.type() === 'error') summary.consoleErrors.push(msg.text().slice(0, 300)) })
  page.on('pageerror', (err) => summary.consoleErrors.push(String(err).slice(0, 300)))

  const shot = async (name) => {
    const p = join(verifyDir, `${name}.png`)
    await page.screenshot({ path: p }).catch(() => {})
    summary.screenshots.push(name)
  }

  try {
    await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForTimeout(7000)
    await shot('01-landing')

    // ① ideCode 服务与工具注册
    const probe = await page.evaluate(() => {
      const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
      const svc = G && G.ideCodeExtensions && G.ideCodeExtensions.service
      if (!svc || typeof svc.listTools !== 'function') return { ok: false }
      const tools = svc.listTools().map((t) => t.id)
      return { ok: true, tools, hasWispkit: tools.includes('wispkit.graph3d') }
    })
    step('ideCode 服务注册 wispkit.graph3d', probe.ok === true && probe.hasWispkit === true, JSON.stringify(probe))

    // ② 进入 IDE（UI 优先，fallback enterIde）
    const enterVia = await page.evaluate(() => {
      const header = document.querySelector('.ide-header-entry')
      if (header) { header.click(); return 'header-entry' }
      const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
      if (G && typeof G.enterIde === 'function') { G.enterIde(); return 'enterIde' }
      return 'none'
    })
    step('进入 IDE', enterVia !== 'none', enterVia)
    await page.waitForTimeout(5000)
    const overlayCount = await page.evaluate(() => document.querySelectorAll('.ide-overlay-root').length)
    step('IDE 覆盖层出现', overlayCount > 0, `count=${overlayCount}`)
    await shot('02-ide')

    // ③ 打开工具（公开 openTool）
    await page.evaluate(() => {
      const svc = window.__IDE_CODE__ && window.__IDE_CODE__.G && window.__IDE_CODE__.G.ideCodeExtensions && window.__IDE_CODE__.G.ideCodeExtensions.service
      if (svc) svc.openTool('wispkit.graph3d')
    })
    await page.waitForTimeout(2500)
    const toolTab = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)
    step('工具标签 wispkit.graph3d 出现', toolTab > 0, `count=${toolTab}`)
    await shot('04-tool')

    // ④ 输入路径并打开 iframe
    if (toolTab > 0) {
      await page.evaluate((p) => {
        const input = document.querySelector('[data-tool-id="wispkit.graph3d"] input[type="text"]')
        if (!input) return false
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
        setter.call(input, p)
        input.dispatchEvent(new Event('input', { bubbles: true }))
        return true
      }, MMD_PATH).catch(() => false)
      await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"] button')).find((b) => (b.textContent || '').includes('打开'))
        if (btn) btn.click()
      })
      await page.waitForTimeout(4000)
      await shot('05-graph')

      const iframeCount = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"] iframe').length)
      step('工具页出现 iframe', iframeCount > 0, `count=${iframeCount}`)

      const frame = page.frames().find((f) => f.url().includes('/wispkit/page'))
      if (frame) {
        const canvasCount = await frame.evaluate(() => document.querySelectorAll('canvas').length).catch(() => -1)
        step('iframe 内出现 canvas', canvasCount > 0, `count=${canvasCount}`)

        const selftest = await frame.evaluate(() => {
          const st = window.__wispkitGraph3dSelftest
          if (!st || typeof st.layouts !== 'function') return { available: false }
          const layouts = st.layouts()
          return { available: true, layouts: layouts.map((l) => ({ side: l.side, nodes: l.nodes.length, algorithm: l.algorithm })) }
        }).catch((e) => ({ available: false, error: String(e) }))
        step('__wispkitGraph3dSelftest 可用', selftest.available === true, JSON.stringify(selftest).slice(0, 200))
        if (selftest.available) {
          const total = selftest.layouts.reduce((s, l) => s + l.nodes, 0)
          step('布局数据非空', total > 0, `总节点=${total} ${JSON.stringify(selftest.layouts)}`)
        }

        const meta = await frame.evaluate(() => {
          const el = document.getElementById('wispkit-3d-data')
          if (!el) return null
          try {
            const data = JSON.parse(el.getAttribute('data-wispkit') || '{}')
            return { file: data.filePath, elements: (data.elements || []).length }
          } catch { return null }
        }).catch(() => null)
        step('iframe 内数据 meta 存在', meta !== null, JSON.stringify(meta))
        await shot('06-canvas')
      } else {
        step('iframe 定位（/wispkit/page）', false, '未找到 frame')
      }
    }

    // ⑤ 关闭 → 再打开（可重复）
    await page.evaluate(() => {
      const svc = window.__IDE_CODE__ && window.__IDE_CODE__.G && window.__IDE_CODE__.G.ideCodeExtensions && window.__IDE_CODE__.G.ideCodeExtensions.service
      if (svc) svc.openTool('wispkit.graph3d')
    }).catch(() => {})
    await page.waitForTimeout(500)
    const reopenCount = await page.evaluate(() => document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length)
    // 一个工具标签在 DOM 里表现为 3 个带 data-tool-id 的嵌套元素（tab + 内容容器 + 组件根）
    step('再次 openTool 复用同标签（不新建）', reopenCount === 3, `count=${reopenCount}`)
  } catch (error) {
    step('流程异常', false, error instanceof Error ? error.message : String(error))
    await shot('99-error').catch(() => {})
  } finally {
    writeFileSync(join(verifyDir, 'summary.json'), JSON.stringify({ ...summary, url: DSH_URL, mmd: MMD_PATH, time: new Date().toISOString() }, null, 2))
    await browser.close().catch(() => {})
  }
}

await main()
