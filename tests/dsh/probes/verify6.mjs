#!/usr/bin/env node
/** 可选验证：markDirty 后（dirty=true）点「关闭」，检查是否出现关闭确认弹窗。 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const verifyDir = join(root, 'tests', 'artifacts', 'acceptance', 'dsh', 'probes')
mkdirSync(verifyDir, { recursive: true })

const DSH_URL = process.env.DSH_URL
const DSH_HOME = process.env.DSH_HOME
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const require = createRequire(join(DSH_HOME, 'profiles', 'web', 'package.json'))
const { chromium } = require('playwright-core')

const browser = await chromium.launch({ headless: true, executablePath: EDGE_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(7000)

await page.evaluate(() => { const G = window.__IDE_CODE__?.G; if (G?.enterIde) G.enterIde() })
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000)
  const root = await page.evaluate(() => window.__IDE_CODE__?.G?.projectRoot || '')
  if (root) break
}
await page.waitForTimeout(1000)
await page.evaluate(() => { const svc = window.__IDE_CODE__?.G?.ideCodeExtensions?.service; if (svc) svc.openDocument('probe.wprobe') })
await page.waitForTimeout(3000)

// markDirty
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-markdirty]'); if (b) b.click() })
await page.waitForFunction(() => (document.querySelector('[data-v2-probe-dirty]') || {}).textContent?.includes('dirty=true'), null, { timeout: 3000, polling: 100 }).catch(() => {})
// 等待 ≥1000ms：自动保存不应清脏（D1 跳过 editable），dirty 仍应 true，再点关闭
await page.waitForTimeout(1200)

// 点关闭（dirty=true），观察确认弹窗
await page.evaluate(() => { const b = document.querySelector('[data-v2-probe-close]'); if (b) b.click() })
await page.waitForTimeout(1500)

const result = await page.evaluate(() => {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [class*="modal"], [class*="confirm"], [class*="dialog"]'))
  const buttons = Array.from(document.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter((t) => t && (t.includes('保存') || t.includes('放弃') || t.includes('取消') || t.includes('确认') || t.includes('不保存')))
  return {
    docCount: document.querySelectorAll('[data-doc-id="v2editable.probe"]').length,
    dialogCount: dialogs.length,
    dialogText: dialogs.map((d) => (d.textContent || '').trim().slice(0, 120)).slice(0, 3),
    confirmButtons: buttons.slice(0, 8),
  }
})
console.log(JSON.stringify(result, null, 2))
writeFileSync(join(verifyDir, 'close-confirm.json'), JSON.stringify(result, null, 2))
await page.screenshot({ path: join(verifyDir, '32-close-confirm.png') }).catch(() => {})
await browser.close()
