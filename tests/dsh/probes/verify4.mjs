#!/usr/bin/env node
/** 命令面板 UI 探测：进入 IDE 后 Ctrl+Shift+P，搜索 Wispkit 命令，验证真实 UI 路径。 */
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
await page.waitForTimeout(5000)

// 尝试打开命令面板：先试 Ctrl+Shift+P，再试 F1，再试 Ctrl+P
let panelFound = false
for (const keys of [['Control', 'Shift', 'KeyP'], ['F1'], ['Control', 'KeyP']]) {
  await page.keyboard.press(keys[0] === 'Control' || keys[0] === 'Shift' ? keys[0] : keys[0])
  await page.keyboard.press(keys.join('+'))
  await page.waitForTimeout(1200)
  const found = await page.evaluate(() => {
    const input = document.querySelector('.ide-overlay-root input[type="text"], .ide-overlay-root [role="combobox"], .ide-overlay-root input[placeholder]')
    return !!input
  })
  if (found) { panelFound = true; break }
}

const cmdDump = await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll('.ide-overlay-root input, .ide-overlay-root [role="listbox"], .ide-overlay-root [role="option"], .ide-overlay-root [class*="command"], .ide-overlay-root [class*="palette"]'))
  return els.slice(0, 20).map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 60), text: (el.textContent || '').trim().slice(0, 60), ph: (el.getAttribute('placeholder') || '').slice(0, 40) }))
})
writeFileSync(join(verifyDir, 'command-palette-dump.json'), JSON.stringify({ panelFound, dump: cmdDump }, null, 2))
await page.screenshot({ path: join(verifyDir, '20-command-palette.png') }).catch(() => {})

console.log('PANEL_FOUND ' + panelFound)
console.log('DUMP ' + JSON.stringify(cmdDump).slice(0, 800))

await browser.close()
