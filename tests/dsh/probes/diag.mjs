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
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })

await page.goto(DSH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
await page.waitForTimeout(7000)

const diag = await page.evaluate(() => {
  const ide = window.__IDE_CODE__
  const G = ide && ide.G
  return {
    ideCodeType: typeof ide,
    version: ide && ide.version,
    hasG: typeof G,
    ideCodeExtensions: G && typeof G.ideCodeExtensions,
    modeValue: G && typeof G.mode?.get === 'function' ? G.mode.get() : 'n/a',
    documentDataIde: document.documentElement.getAttribute('data-ide'),
    hasEnterIde: G && typeof G.enterIde,
    hasIdeHeaderEntry: document.querySelectorAll('.ide-header-entry').length,
    hasOverlayRoot: document.querySelectorAll('.ide-overlay-root').length,
    // dsh-ide-code 是否提供 ideCode 服务（反射探测）
    listToolsAvailable: (() => {
      try {
        const api = ide && ide.G && ide.G.ideCodeExtensions && ide.G.ideCodeExtensions.service
        return api ? typeof api.listTools : 'no-service'
      } catch { return 'err' }
    })(),
  }
})
console.log(JSON.stringify(diag, null, 2))

// 若 ideCode 服务已注册，尝试通过它 openTool 并观察
const opened = await page.evaluate(() => {
  try {
    const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
    const svc = G && G.ideCodeExtensions && G.ideCodeExtensions.service
    if (!svc) return { ok: false, reason: 'no service' }
    const list = svc.listTools()
    const target = list.find((t) => t.id === 'wispkit.graph3d')
    return { ok: true, tools: list.map((t) => t.id), hasWispkit: !!target }
  } catch (e) { return { ok: false, reason: String(e) } }
})
console.log('OPEN_PROBE ' + JSON.stringify(opened))

console.log('ERRORS ' + JSON.stringify(errors.slice(0, 20)))
await browser.close()
