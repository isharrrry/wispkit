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
await page.waitForTimeout(8000)

const state = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button')).map((b) => ({
    cls: String(b.className).slice(0, 40),
    text: (b.textContent || '').trim().slice(0, 30),
    aria: (b.getAttribute('aria-label') || '').slice(0, 40),
  })).filter((b) => b.text || b.aria)
  const hasNewSession = btns.some((b) => b.aria === '新建会话')
  const hasWorkspace = btns.some((b) => b.aria === '选择工作区')
  const bodyText = (document.body.textContent || '').slice(0, 300)
  return { hasNewSession, hasWorkspace, btnCount: btns.length, sample: btns.slice(0, 20), bodyText }
})
console.log(JSON.stringify(state, null, 2))
await browser.close()
