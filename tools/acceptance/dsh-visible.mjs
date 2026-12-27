#!/usr/bin/env node
/**
 * Real-DSH acceptance with a **visible** Edge window (default) + Windows UIA evidence.
 *
 * - Creates an isolated DSH_HOME and an isolated USERPROFILE under %TEMP% (the default
 *   workspace lands in <temp>/home/Documents/deepseek-harness/default-workspace; a copy of
 *   tests/dsh/fixtures/demo.md and demo.mmd is placed there for the Explorer right-click test).
 * - Installs dsh-ide-code from WISPKIT_IDE_CODE_DIR (defaults to the sibling
 *   ../dsh-research/dsh-ide-code checkout) and the staged Wispkit plugin (out/dsh-plugin)
 *   into the isolated web profile.
 * - Starts `dsh --profile web` on a free loopback port and drives system Edge with playwright-core.
 * - Checks: landing + plugin registration; real UI entry into IDE (workspace-row "..." menu →
 *   "IDE编程", with `G.enterIde()` only as a recorded fallback); real click on the Wispkit
 *   activity-bar entry → panel file list → demo.md → 3D tool canvas/selftest; real command
 *   palette (Ctrl+Shift+P → type "wispkit" → Enter); real Explorer right-click on demo.md →
 *   "用 Wispkit 打开 3D 图"; optional page reload + reopen; UIA window evidence.
 *
 * Usage: node tools/acceptance/dsh-visible.mjs [--headless]
 * Artifacts: tests/artifacts/acceptance/real-host/dsh-visible/
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const repoRoot = root
const outDir = join(repoRoot, 'tests', 'artifacts', 'acceptance', 'real-host', 'dsh-visible')
const headless = process.argv.includes('--headless') || process.env.HEADLESS === '1'
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const IDE_CODE_DIR = process.env.WISPKIT_IDE_CODE_DIR || resolve(repoRoot, '..', 'dsh-research', 'dsh-ide-code')
const DSH_BIN = process.env.DSH_BIN || ''

const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
const tempRoot = join(process.env.TEMP || process.env.TMP || tmpdir(), `dsh-wispkit-accept-${stamp}`)
const tempHome = join(tempRoot, 'home')
const wsRoot = join(tempHome, 'Documents', 'deepseek-harness', 'default-workspace')
const dshHome = join(tempRoot, 'dsh-home')

mkdirSync(outDir, { recursive: true })
mkdirSync(wsRoot, { recursive: true })
for (const name of ['demo.md', 'demo.mmd']) {
	copyFileSync(join(repoRoot, 'tests', 'dsh', 'fixtures', name), join(wsRoot, name))
}

const requireFromRoot = createRequire(join(repoRoot, 'package.json'))
const { chromium } = requireFromRoot('playwright-core')

const summary = { startedAt: new Date().toISOString(), headless, url: '', tempRoot, steps: [], consoleErrors: [], badResponses: [], screenshots: [] }
const step = (name, ok, detail = '', screenshot = '') => {
	summary.steps.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 600), screenshot })
	console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${detail ? ` — ${String(detail).slice(0, 220)}` : ''}`)
}
const shot = async (page, name) => {
	const file = `${name}.png`
	await page.screenshot({ path: join(outDir, file) }).catch(() => {})
	summary.screenshots.push(file)
	return file
}

function freePort() {
	return new Promise((resolvePort, reject) => {
		const srv = createServer()
		srv.once('error', reject)
		srv.listen(0, '127.0.0.1', () => {
			const port = srv.address().port
			srv.close(() => resolvePort(port))
		})
	})
}

function installPlugins(env) {
	const result = []
	for (const target of [IDE_CODE_DIR, join(repoRoot, 'out', 'dsh-plugin')]) {
		const r = spawnSync('dsh.cmd', ['plugin', '--profile', 'web', 'add', target], {
			cwd: repoRoot, shell: true, windowsHide: true, encoding: 'utf8', env, timeout: 120000,
		})
		result.push({ target, status: r.status, tail: String(`${r.stdout || ''}${r.stderr || ''}`).trim().split(/\r?\n/).slice(-3).join(' | ') })
	}
	return result
}

function startDsh(env, port) {
	const useNodeBin = existsSync(DSH_BIN)
	const args = ['--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open']
	const child = useNodeBin
		? spawn(process.execPath, [DSH_BIN, ...args], { cwd: repoRoot, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
		: spawn(process.platform === 'win32' ? 'dsh.cmd' : 'dsh', args, { cwd: repoRoot, shell: true, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
	let log = ''
	let resolveUrl
	let rejectUrl
	const urlPromise = new Promise((res, rej) => { resolveUrl = res; rejectUrl = rej })
	const timer = setTimeout(() => rejectUrl(new Error(`dsh web 未在 20s 内输出 URL；日志：${log.slice(-500)}`)), 20000)
	child.stdout.on('data', (chunk) => {
		log += String(chunk)
		const m = /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(log)
		if (m) { clearTimeout(timer); resolveUrl(m[0]) }
	})
	child.stderr.on('data', (chunk) => { log += String(chunk) })
	child.on('exit', (code) => {
		if (!/http:\/\//.test(log)) { clearTimeout(timer); rejectUrl(new Error(`dsh 退出 ${code}；日志：${log.slice(-500)}`)) }
	})
	return { child, urlPromise, getLog: () => log }
}

async function dismissBlockingDialogs(page, timeoutMs = 35000) {
	// A fresh browser profile shows the "预览版说明" notice, then the "开始使用" login dialog;
	// the app root is inert while either is open. Click their real buttons until quiet.
	const deadline = Date.now() + timeoutMs
	let quiet = 0
	while (Date.now() < deadline && quiet < 16) {
		const dialog = page.locator('[role="dialog"]').first()
		if (await dialog.count() > 0) {
			quiet = 0
			const text = (await dialog.textContent().catch(() => '')) || ''
			if (text.includes('预览版说明')) {
				await dialog.locator('button', { hasText: '继续' }).first().click({ timeout: 3000 }).catch(() => {})
			} else {
				const close = dialog.locator('button[aria-label="关闭"]').first()
				if (await close.count() > 0) await close.click({ timeout: 3000 }).catch(() => {})
				else await dialog.locator('button').last().click({ timeout: 2000 }).catch(() => {})
			}
			await page.waitForTimeout(1200)
			continue
		}
		const inert = await page.evaluate(() => Boolean(document.querySelector('#root[inert]'))).catch(() => false)
		if (inert) quiet = 0
		else quiet += 1
		await page.waitForTimeout(450)
	}
	return quiet >= 16
}

async function frameState(page) {
	const frame = page.frames().find((f) => f.url().includes('/wispkit/page'))
	if (!frame) return { found: false }
	let canvasCount = await frame.evaluate(() => document.querySelectorAll('canvas').length).catch(() => -1)
	for (let i = 0; i < 25 && canvasCount <= 0; i++) {
		await page.waitForTimeout(400)
		canvasCount = await frame.evaluate(() => document.querySelectorAll('canvas').length).catch(() => -1)
	}
	const selftest = await frame.evaluate(() => {
		const st = window.__wispkitGraph3dSelftest
		if (!st || typeof st.layouts !== 'function') return { available: false }
		const layouts = st.layouts()
		return {
			available: true,
			totalNodes: layouts.reduce((sum, layout) => sum + layout.nodes.length, 0),
			layouts: layouts.map((layout) => ({ side: layout.side, nodes: layout.nodes.length })),
		}
	}).catch((e) => ({ available: false, error: String(e) }))
	return { found: true, url: frame.url(), canvasCount, selftest }
}

async function toolState(page) {
	return page.evaluate(() => ({
		count: document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length,
		iframes: Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"] iframe')).map((f) => f.getAttribute('src') || ''),
	}))
}

async function uiaSnapshot(page) {
	// Windows UI Automation: enumerate top-level windows, keep Edge's, and sample some descendants.
	const ps1 = join(outDir, '_uia.ps1')
	const pageTitle = await page.title().catch(() => '')
	writeFileSync(ps1, `
$ErrorActionPreference = 'SilentlyContinue'
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$edgePids = @(Get-Process -Name msedge -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$root = [System.Windows.Automation.AutomationElement]::RootElement
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
$top = @()
$edgeEls = @()
$edge = @()
foreach ($w in $wins) {
  $r = $w.Current.BoundingRectangle
  $isEdge = ($w.Current.ClassName -eq 'Chrome_WidgetWin_1') -and ($edgePids -contains $w.Current.ProcessId)
  $rec = [pscustomobject]@{ name = $w.Current.Name; cls = $w.Current.ClassName; type = $w.Current.ControlType.ProgrammaticName; pid = $w.Current.ProcessId; isEdge = $isEdge; x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height }
  $top += $rec
  if ($isEdge) { $edgeEls += $w; $edge += $rec }
}
$desc = @()
foreach ($w in $edgeEls) {
  $all = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $n = 0
  foreach ($d in $all) {
    if ($n -ge 150) { break }
    $t = $d.Current.ControlType.ProgrammaticName
    $nm = $d.Current.Name
    if ($nm -and ($t -match 'Document|TabItem|MenuItem|Button|Text|Edit|Window|ListItem|TreeItem')) {
      $desc += [pscustomobject]@{ window = $w.Current.Name; type = $t; name = $nm.ToString().Substring(0, [Math]::Min(90, $nm.ToString().Length)) }
      $n++
    }
  }
}
[pscustomobject]@{ title = '${pageTitle.replaceAll("'", "''")}'; edgePids = $edgePids; topLevel = $top; edgeWindows = $edge; edgeDescendants = $desc } | ConvertTo-Json -Depth 6
`, 'utf8')
	const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { encoding: 'utf8', timeout: 45000, windowsHide: true })
	if (r.status !== 0 || !r.stdout) return { error: `powershell exit=${r.status}: ${String(r.stderr || '').slice(0, 200)}` }
	try { return JSON.parse(r.stdout) } catch (e) { return { parseError: String(e), raw: r.stdout.slice(0, 300) } }
}

let server = null
let browser = null
let cleaned = false
let serverStopped = null
const cleanup = async () => {
	if (cleaned) return
	cleaned = true
	try { await browser?.close() } catch { /* ignore */ }
	if (server?.child) {
		const pid = server.child.pid
		try {
			if (process.platform === 'win32' && pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8', timeout: 15000, windowsHide: true })
			else server.child.kill()
		} catch { /* ignore */ }
		for (let i = 0; i < 25; i++) {
			if (server.child.exitCode !== null) break
			let alive = true
			try { if (pid) process.kill(pid, 0) } catch { alive = false }
			if (!alive) break
			await new Promise((r) => setTimeout(r, 200))
		}
		let alive = true
		try { if (pid) process.kill(pid, 0) } catch { alive = false }
		serverStopped = server.child.exitCode !== null || !alive
	}
	try { writeFileSync(join(outDir, 'server.log'), server?.getLog?.() || '', 'utf8') } catch { /* ignore */ }
	// Remove temp home unless KEEP_TEMP=1 (also removes the isolated default workspace).
	if (process.env.KEEP_TEMP !== '1') {
		for (let i = 0; i < 5; i++) {
			try { rmSync(tempRoot, { recursive: true, force: true }); break } catch { await new Promise((r) => setTimeout(r, 400)) }
		}
	}
}

const pageFns = {}
try {
	console.log(`隔离环境：${tempRoot}（headless=${headless}）`)
	const env = {
		...process.env,
		DSH_HOME: dshHome,
		USERPROFILE: tempHome,
		HOME: tempHome,
		WISPKIT_ROOTS: wsRoot,
	}
	const installs = installPlugins(env)
	summary.install = installs
	step('隔离 profile 安装 dsh-ide-code + wispkit-dsh', installs.every((item) => item.status === 0), installs.map((item) => `${item.target.split(/[\\/]/).pop()}=${item.status}`).join(', '))
	if (!installs.every((item) => item.status === 0)) throw new Error(`插件安装失败：${JSON.stringify(installs)}`)
	const profilePkg = JSON.parse(readFileSync(join(dshHome, 'profiles', 'web', 'package.json'), 'utf8'))
	step('隔离 profile 声明两个 bundle', JSON.stringify(profilePkg.dsh?.profile?.bundles || []).includes('dsh-ide-code') && JSON.stringify(profilePkg.dsh?.profile?.bundles || []).includes('wispkit-dsh'), JSON.stringify(profilePkg.dsh?.profile?.bundles))

	const port = await freePort()
	server = startDsh(env, port)
	const url = await server.urlPromise
	summary.url = url.replace(/token=[^&]+/, 'token=***')
	step('dsh web 启动并输出带 token 的 URL', /^http:\/\/127\.0\.0\.1:\d+\/\?token=/.test(url), `port=${port}`)

	browser = await chromium.launch({
		headless,
		executablePath: EDGE_PATH,
		args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-renderer-accessibility', '--window-size=1460,940'],
	})
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
	const page = await context.newPage()
	pageFns.page = page
	page.on('console', (msg) => { if (msg.type() === 'error') summary.consoleErrors.push(msg.text().slice(0, 300)) })
	page.on('pageerror', (err) => summary.consoleErrors.push(String(err).slice(0, 300)))
	page.on('response', (res) => { if (res.status() >= 400) summary.badResponses.push(`${res.status()} ${res.url().slice(0, 180)}`) })

	await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
	await page.waitForTimeout(9000)
	const dismissed = await dismissBlockingDialogs(page)
	step('关闭首次运行提示/登录对话框（真实点击）', dismissed, dismissed ? '预览版说明→继续；开始使用→关闭' : '未能在 25s 内关闭全部对话框')
	await page.waitForTimeout(800)
	const landing = await page.evaluate(() => ({
		rootChildren: document.querySelectorAll('#root *').length,
		hasIdeKey: Boolean(window.__IDE_CODE__),
		hasWorkspaceRow: Boolean(document.querySelector('[data-row-key^="workspace:"]')),
		title: document.title,
	}))
	await shot(page, '01-landing')
	step('DSH 落地页加载且出现工作区行', landing.rootChildren > 50 && landing.hasWorkspaceRow, JSON.stringify(landing))

	// ① plugin registration (read-only public service inspection)
	const reg = await page.evaluate(() => {
		const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
		const svc = G && G.ideCodeExtensions && G.ideCodeExtensions.service
		if (!svc) return { ok: false }
		return {
			ok: true,
			ideVersion: window.__IDE_CODE__.version,
			apiVersion: svc.apiVersion,
			capabilities: svc.capabilities,
			tools: (svc.listTools?.() || []).map((t) => t.id),
			panels: (svc.listSidebarPanels?.() || []).map((p) => p.id),
			commands: (svc.listCommands?.() || []).map((c) => c.id),
			menus: (svc.listMenus?.() || []).map((m) => `${m.id}@${m.location}`),
		}
	})
	summary.registration = reg
	step('ideCode 服务可用且 apiVersion === 2', reg.ok && reg.apiVersion === 2, `apiVersion=${reg.apiVersion} ideVersion=${reg.ideVersion}`)
	const capValues = Object.values(reg.capabilities || {})
	step('ideCode capabilities 全为 true', reg.ok && capValues.length > 0 && capValues.every(Boolean), JSON.stringify(reg.capabilities))
	step('wispkit-dsh 已注册（工具/面板/命令/菜单）', reg.ok
		&& (reg.tools || []).includes('wispkit.graph3d')
		&& (reg.panels || []).includes('wispkit.panel')
		&& (reg.commands || []).includes('wispkit.openGraph3d')
		&& (reg.menus || []).some((m) => m.startsWith('wispkit.openGraph3d.menu@')),
	`tools=${JSON.stringify(reg.tools)} panels=${JSON.stringify(reg.panels)} commands=${JSON.stringify(reg.commands)} menus=${JSON.stringify(reg.menus)}`)

	// ② real UI entry into the IDE: workspace-row "..." menu → injected "IDE编程"
	let enterVia = 'none'
	let enterDetail = ''
	const wsRow = page.locator('[data-row-key^="workspace:"]').first()
	try {
		await wsRow.hover({ position: { x: 110, y: 12 }, timeout: 5000 })
		await page.waitForTimeout(450)
		const wsMenuBtn = page.locator('button[aria-label^="工作区"][aria-label$="的操作"]').first()
		await wsMenuBtn.click({ timeout: 5000 })
		await page.waitForTimeout(900)
		const menuTexts = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] button')).map((el) => (el.textContent || '').trim()).filter(Boolean))
		enterDetail = `菜单项=${JSON.stringify(menuTexts)}`
		const ideItem = page.locator('[role="menu"] [role="menuitem"], [role="menu"] button').filter({ hasText: 'IDE编程' }).first()
		const injected = page.locator('[data-ide-workspace-menu]').first()
		if (await ideItem.count() > 0) {
			await ideItem.click({ timeout: 5000 })
			enterVia = 'workspace-row-menu'
		} else if (await injected.count() > 0) {
			await injected.click({ timeout: 5000 })
			enterVia = 'workspace-row-menu'
		}
	} catch (e) {
		enterDetail = `工作区菜单入口失败：${String(e).split('\n')[0]}`
	}
	if (enterVia === 'none') {
		// Fallback: classic chat header entry if a conversation header exists
		const header = page.locator('.ide-header-entry').first()
		if (await header.count() > 0) {
			await header.click({ timeout: 4000 }).catch(() => {})
			enterVia = 'chat-header-entry'
		}
	}
	if (enterVia === 'none') {
		await page.evaluate(() => { const G = window.__IDE_CODE__ && window.__IDE_CODE__.G; if (G && typeof G.enterIde === 'function') G.enterIde() }).catch(() => {})
		enterVia = 'internal-enterIde-fallback'
	}
	let ideReady = false
	let projectRoot = ''
	for (let i = 0; i < 30; i++) {
		await page.waitForTimeout(700)
		const state = await page.evaluate(() => ({ overlay: document.querySelectorAll('.ide-overlay-root').length, root: window.__IDE_CODE__?.G?.projectRoot || '', mode: Boolean(window.__IDE_CODE__?.G?.mode?.get?.()) }))
		if (state.overlay > 0 && state.root) { ideReady = true; projectRoot = state.root; break }
	}
	summary.enterVia = enterVia
	step('通过真实 UI 进入 IDE（工作区“…”→“IDE编程”）', ideReady && enterVia === 'workspace-row-menu', `enterVia=${enterVia}; projectRoot=${projectRoot}; ${enterDetail}`)
	step('IDE 打开的项目根等于隔离默认工作区', resolve(projectRoot || '').toLowerCase() === resolve(wsRoot).toLowerCase(), `projectRoot=${projectRoot}`)
	// dismiss first-run helper cards in the editor area (real click)
	const firstRunClose = page.locator('.ide-firstrun-close').first()
	if (await firstRunClose.count() > 0) { await firstRunClose.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400) }
	await shot(page, '02-ide')

	// ③ real click on the Wispkit activity-bar entry → panel → file → 3D tool
	const wispActivity = page.locator('.ide-activity-btn[aria-label="Wispkit"]').first()
	step('活动栏存在 Wispkit 入口', await wispActivity.count() > 0, `count=${await wispActivity.count()}`)
	await wispActivity.click({ timeout: 5000 }).catch(() => {})
	await page.waitForTimeout(2000)
	const panel = await page.evaluate(() => {
		const el = document.querySelector('[data-panel-id="wispkit.panel"]')
		return { count: document.querySelectorAll('[data-panel-id="wispkit.panel"]').length, buttons: el ? Array.from(el.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean) : [], text: el ? (el.innerText || '').slice(0, 160) : '' }
	})
	const panelFiles = panel.buttons.filter((text) => /\.(md|mmd)$/i.test(text)).map((text) => text.split(/[\\/]/).pop()).sort()
	await shot(page, '03-wispkit-panel')
	step('真实点击 Wispkit 活动栏入口 → 面板列出 demo.md / demo.mmd', panel.count > 0 && JSON.stringify(panelFiles) === JSON.stringify(['demo.md', 'demo.mmd']), `buttons=${JSON.stringify(panel.buttons)}`)
	const demoBtn = page.locator('[data-panel-id="wispkit.panel"] button').filter({ hasText: /^demo\.md$/ }).first()
	let fromPanel = { count: 0, iframes: [] }
	if (await demoBtn.count() > 0) { await demoBtn.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(3500); fromPanel = await toolState(page) }
	const panelFrame = await frameState(page)
	const panelShot = await shot(page, '04-tool-from-panel')
	step('真实点击面板 demo.md → 打开 3D 工具标签', fromPanel.count > 0 && fromPanel.iframes.some((src) => decodeURIComponent(src).includes('demo.md')), JSON.stringify(fromPanel))
	step('面板打开的 3D 页：iframe canvas + __wispkitGraph3dSelftest', panelFrame.found && panelFrame.canvasCount > 0 && panelFrame.selftest.available === true && panelFrame.selftest.totalNodes === 6, `canvases=${panelFrame.canvasCount} selftest=${JSON.stringify(panelFrame.selftest)}`, panelShot)
	// close tool tab (real click on 关闭)
	const closeTool = page.locator('[data-tool-id="wispkit.graph3d"] button', { hasText: '关闭' }).first()
	if (await closeTool.count() > 0) { await closeTool.click().catch(() => {}); await page.waitForTimeout(1200) }
	step('工具标签关闭后无残留', (await toolState(page)).count === 0, `count=${(await toolState(page)).count}`)

	// ④ real command palette: Ctrl+Shift+P → type "wispkit" → Enter
	await page.keyboard.press('Control+Shift+P')
	await page.waitForTimeout(1000)
	const paletteOpen = await page.evaluate(() => ({
		dialog: Array.from(document.querySelectorAll('[role="dialog"]')).map((d) => d.getAttribute('aria-label') || ''),
		picker: document.querySelectorAll('#ide-picker-list').length,
		combobox: document.querySelectorAll('[role="dialog"] input.ide-input, [role="dialog"] [role="combobox"]').length,
	}))
	await shot(page, '05-palette-open')
	step('真实键盘 Ctrl+Shift+P 打开命令面板', paletteOpen.picker > 0 && paletteOpen.combobox > 0, JSON.stringify(paletteOpen))
	await page.keyboard.type('wispkit', { delay: 70 })
	await page.waitForTimeout(700)
	const paletteOptions = await page.evaluate(() => Array.from(document.querySelectorAll('#ide-picker-list [role="option"]')).map((o) => ({ text: (o.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60), active: o.getAttribute('data-active') === 'true' })))
	await shot(page, '06-palette-typed')
	const wispOption = paletteOptions.find((o) => o.text.includes('打开 Wispkit 3D 图'))
	step('命令面板列出 Wispkit 命令「打开 Wispkit 3D 图」', Boolean(wispOption), `options=${JSON.stringify(paletteOptions)}`)
	// move selection with the real keyboard (ArrowDown then ArrowUp -> same single row stays active) and press Enter
	if (wispOption) {
		await page.keyboard.press('ArrowDown')
		await page.waitForTimeout(200)
		await page.keyboard.press('ArrowUp')
		await page.waitForTimeout(200)
		await page.keyboard.press('Enter')
		await page.waitForTimeout(3000)
	}
	const afterPalette = await toolState(page)
	const paletteShot = await shot(page, '07-tool-from-palette')
	step('真实键盘在命令面板中选中并执行 → 打开 3D 工具标签', afterPalette.count > 0, JSON.stringify(afterPalette), paletteShot)
	const closeTool2 = page.locator('[data-tool-id="wispkit.graph3d"] button', { hasText: '关闭' }).first()
	if (await closeTool2.count() > 0) { await closeTool2.click().catch(() => {}); await page.waitForTimeout(1200) }

	// ⑤ real right-click on Explorer entry demo.md → "用 Wispkit 打开 3D 图"
	const explorerBtn = page.locator('.ide-activity-btn[aria-label="资源管理器"]').first()
	await explorerBtn.click({ timeout: 5000 }).catch(() => {})
	await page.waitForTimeout(1200)
	const row = page.locator('.ide-tree-row[data-edrv-path="demo.md"]').first()
	const rowVisible = await row.isVisible().catch(() => false)
	await shot(page, '08-explorer')
	step('资源管理器显示工作区条目 demo.md', rowVisible, `visible=${rowVisible}`)
	let menuItems = []
	let fromMenu = { count: 0, iframes: [] }
	let menuShot = ''
	if (rowVisible) {
		await row.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(800)
		menuItems = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"]')).map((el) => (el.textContent || '').trim()))
		menuShot = await shot(page, '09-explorer-context-menu')
		const wispItem = page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '用 Wispkit 打开 3D 图' }).first()
		step('资源管理器真实右键 demo.md → 出现「用 Wispkit 打开 3D 图」', await wispItem.count() > 0, `menuItems=${JSON.stringify(menuItems)}`, menuShot)
		if (await wispItem.count() > 0) {
			await wispItem.click({ timeout: 5000 }).catch(() => {})
			await page.waitForTimeout(3500)
			fromMenu = await toolState(page)
			const menuFrame = await frameState(page)
			const menuToolShot = await shot(page, '10-tool-from-menu')
			step('点击右键菜单项 → 打开带 demo.md 的 3D 工具并渲染 canvas', fromMenu.count > 0 && fromMenu.iframes.some((src) => decodeURIComponent(src).includes('demo.md')) && menuFrame.found && menuFrame.canvasCount > 0 && menuFrame.selftest.available === true && menuFrame.selftest.totalNodes === 6, `tool=${JSON.stringify(fromMenu)} frame=${JSON.stringify({ canvasCount: menuFrame.canvasCount, selftest: menuFrame.selftest })}`, menuToolShot)
		}
	} else {
		step('资源管理器真实右键 demo.md → 出现「用 Wispkit 打开 3D 图」', false, `行不可见；menuItems=${JSON.stringify(menuItems)}`)
	}

	// ⑥ page reload → re-dismiss dialogs → no stale tool tab; reopening still works
	await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {})
	await page.waitForTimeout(8000)
	await dismissBlockingDialogs(page, 30000)
	const afterReload = await page.evaluate(() => ({
		overlay: document.querySelectorAll('.ide-overlay-root').length,
		tools: document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length,
		service: Boolean(window.__IDE_CODE__?.G?.ideCodeExtensions?.service),
	}))
	step('刷新后无残留工具标签且 ideCode 服务仍在', afterReload.overlay > 0 && afterReload.tools === 0 && afterReload.service, JSON.stringify(afterReload))
	let reopen = { count: 0, iframes: [] }
	if (afterReload.overlay > 0 && afterReload.tools === 0) {
		const wispBtn2 = page.locator('.ide-activity-btn[aria-label="Wispkit"]').first()
		if (await wispBtn2.count() > 0) {
			if (await page.locator('[role="dialog"]').count() > 0) await dismissBlockingDialogs(page, 12000)
			await wispBtn2.click({ timeout: 4000 }).catch(() => {})
			await page.waitForTimeout(1800)
			if (await page.locator('[role="dialog"]').count() > 0) await dismissBlockingDialogs(page, 12000)
			const mmdBtn = page.locator('[data-panel-id="wispkit.panel"] button').filter({ hasText: /^demo\.mmd$/ }).first()
			if (await mmdBtn.count() > 0) { await mmdBtn.click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(3000); reopen = await toolState(page) }
		}
		const reopenFrame = await frameState(page)
		await shot(page, '11-after-reload-reopen')
		step('刷新后重新打开 demo.mmd → 3D 工具仍可用', reopen.count > 0 && reopenFrame.found && reopenFrame.canvasCount > 0, JSON.stringify({ reopen, canvas: reopenFrame.canvasCount }))
	}

	// ⑦ UIA evidence while the visible Edge window is up (headless has no top-level window)
	if (headless) {
		summary.uia = { skipped: true, reason: 'headless 模式没有可见窗口' }
		step('Windows UIA 能看到可见 Edge 窗口（headless 模式跳过）', false, 'headless 模式没有可见窗口；请以默认可见模式运行以采集 UIA')
	} else {
		const uia = await uiaSnapshot(page)
		summary.uia = uia
		writeFileSync(join(outDir, 'uia-window.json'), JSON.stringify(uia, null, 2), 'utf8')
		const edgeWin = Array.isArray(uia.edgeWindows) ? uia.edgeWindows : (uia.edgeWindows ? [uia.edgeWindows] : [])
		const edgeFound = edgeWin.length > 0
		const descendantCount = Array.isArray(uia.edgeDescendants) ? uia.edgeDescendants.length : 0
		step('Windows UIA 能看到可见 Edge 窗口', edgeFound, `window=${edgeFound ? JSON.stringify(edgeWin[0]).slice(0, 240) : '未找到'}; topLevel=${Array.isArray(uia.topLevel) ? uia.topLevel.length : 0}`)
		step('Windows UIA 读到 Edge 窗口后代节点', descendantCount > 0, `descendants=${descendantCount}; sample=${JSON.stringify((uia.edgeDescendants || []).slice(0, 4).map((x) => x.name))}`)
	}
} catch (error) {
	step('流程异常', false, error instanceof Error ? `${error.message}` : String(error))
	if (pageFns.page) await shot(pageFns.page, '99-error').catch(() => {})
} finally {
	await cleanup()
}

summary.finishedAt = new Date().toISOString()
summary.serverStopped = serverStopped
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8')
const lines = summary.steps.map((s) => `${s.ok ? 'ok  ' : 'FAIL'} ${s.name}${s.detail ? ` — ${s.detail.slice(0, 200)}` : ''}`)
const passed = summary.steps.filter((s) => s.ok).length
const failed = summary.steps.length - passed
lines.push('', `合计：${summary.steps.length} 步，${passed} 通过，${failed} 失败`, `consoleErrors=${summary.consoleErrors.length} badResponses=${summary.badResponses.length} serverStopped=${summary.serverStopped}`)
if (summary.consoleErrors.length) lines.push(`consoleErrors: ${JSON.stringify(summary.consoleErrors.slice(0, 5))}`)
if (summary.badResponses.length) lines.push(`badResponses: ${JSON.stringify(summary.badResponses.slice(0, 5))}`)
writeFileSync(join(outDir, 'summary.txt'), `${lines.join('\n')}\n`, 'utf8')
console.log(`\n合计：${summary.steps.length} 步，${passed} 通过，${failed} 失败；consoleErrors=${summary.consoleErrors.length} badResponses=${summary.badResponses.length} -> ${outDir}`)
process.exit(failed === 0 ? 0 : 1)
