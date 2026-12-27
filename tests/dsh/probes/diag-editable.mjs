#!/usr/bin/env node
import { createRequire } from 'node:module'
import { join } from 'node:path'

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

// 轮询 project 就绪
let projectReady = false
let projectRoot = ''
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000)
  projectRoot = await page.evaluate(() => window.__IDE_CODE__?.G?.projectRoot || '')
  if (projectRoot) { projectReady = true; break }
}
console.log('PROJECT_READY ' + projectReady + ' root=' + projectRoot)

// openDocument（单独 evaluate，等异步 openFile 完成）
const openRet = await page.evaluate(() => {
  const svc = window.__IDE_CODE__?.G?.ideCodeExtensions?.service
  try { return svc.openDocument('probe.wprobe') } catch (e) { return 'throw:' + String(e) }
})
await page.waitForTimeout(4000)
const docCount = await page.evaluate(() => document.querySelectorAll('[data-doc-id="v2editable.probe"]').length)
const allDocIds = await page.evaluate(() => Array.from(document.querySelectorAll('[data-doc-id]')).map((e) => e.getAttribute('data-doc-id')))
const tabCount = await page.evaluate(() => document.querySelectorAll('.ide-tab').length)
const treeText = await page.evaluate(() => {
  const el = document.querySelector('.ide-overlay-root [class*="tree"], .ide-overlay-root [class*="explorer"], .ide-overlay-root [class*="empty"]')
  return el ? (el.textContent || '').trim().slice(0, 120) : ''
})
console.log('OPEN_RET ' + JSON.stringify(openRet))
console.log('DOC_COUNT ' + docCount + ' docIds=' + JSON.stringify(allDocIds) + ' tabCount=' + tabCount)
console.log('TREE_TEXT ' + JSON.stringify(treeText))
await browser.close()
