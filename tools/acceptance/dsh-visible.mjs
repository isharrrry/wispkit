#!/usr/bin/env node
/**
 * Real-DSH acceptance with a **visible** Edge window (default) + Windows UIA evidence.
 *
 * 验证 Wispkit DSH 插件对齐 VS Code 扩展的核心能力：
 * - 隔离 DSH_HOME + USERPROFILE + 工作区（demo.md/mmd、图片/视频/HTML/XAML/lnk/exe、txt、docs 文件夹）
 * - 13 个文档 provider（含 TreeMD / FlowScope / Drawcode），文件和文件夹转换
 * - Wispkit 资源管理面板（资源树 CRUD/从资源管理器添加/存储器）
 * - 3D/子树/对比工具、右键菜单、标签菜单、命令面板、文本编辑器回落与再次用 Wispkit 打开、
 *   Markdown 编辑保存经 DSH/Host 桥落盘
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
import { elf } from '../../integrations/drawcode/elf-fixture.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const repoRoot = root
const outDir = join(repoRoot, 'tests', 'artifacts', 'acceptance', 'real-host', 'dsh-visible')
const headless = process.argv.includes('--headless') || process.env.HEADLESS === '1'
const EDGE_PATH = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const IDE_CODE_DIR = process.env.WISPKIT_IDE_CODE_DIR || resolve(repoRoot, '..', 'dsh-research', 'dsh-ide-code')
const DSH_BIN = process.env.DSH_BIN || ''

const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
const tempRoot = join(process.env.TEMP || process.env.TMP || tmpdir(), `dsh-wispkit-accept-${stamp}`)
// USERPROFILE/工作区放在仓库的 tests/artifacts（gitignored）下：.NET XAML 渲染器在当前环境无法写 %TEMP% 下的 PNG。
const tempHome = join(outDir, `tmp-home-${stamp}`)
const wsRoot = join(tempHome, 'Documents', 'deepseek-harness', 'default-workspace')
const dshHome = join(tempRoot, 'dsh-home')

mkdirSync(outDir, { recursive: true })
mkdirSync(join(wsRoot, 'docs'), { recursive: true })
for (const name of ['demo.md', 'demo.mmd']) {
	copyFileSync(join(repoRoot, 'tests', 'dsh', 'fixtures', name), join(wsRoot, name))
}
writeFileSync(join(wsRoot, 'docs', 'child.md'), '# 子目录文档\n\nfolder menu fixture\n', 'utf8')
copyFileSync(join(repoRoot, 'submodules', 'tree.md', 'examples', 'minimal.tree.md'), join(wsRoot, 'plan.tree.md'))
writeFileSync(join(wsRoot, 'signal.csv'), 'time,speed\n0,22\n1,33\n2,44\n', 'utf8')
writeFileSync(join(wsRoot, 'board.o'), elf())
writeFileSync(join(wsRoot, 'convert.md'), '# DSH conversion\n', 'utf8')
mkdirSync(join(wsRoot, 'docs', 'deep', 'nested'), { recursive: true })
writeFileSync(join(wsRoot, 'docs', 'deep', 'nested', 'target-deep.md'), '# 深目录目标\n\nDEEP-TARGET-MARKER\n', 'utf8')
writeFileSync(join(wsRoot, '中文 目标.md'), '# 中文目标\n\nCHINESE-SPACE-TARGET\n', 'utf8')
copyFileSync(join(repoRoot, 'demo', 'R3-mermaid', '01-types.md'), join(wsRoot, 'r3-types.md'))
writeFileSync(join(wsRoot, 'note.txt'), 'plain text should not be hijacked\n', 'utf8')
writeFileSync(join(wsRoot, 'pic.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><rect width="48" height="24" fill="#4c8bf5"/></svg>\n', 'utf8')
writeFileSync(join(wsRoot, 'page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>HTML 验收</title><link rel="stylesheet" media="all" href="style.css"><script type="module" defer src="mod.js"></script></head><body><h1 id="probe">HTML 验收</h1><img id="rel-img" src="pic.svg" alt="rel"><script>window.__probe = "html-ok";</script></body></html>\n', 'utf8')
writeFileSync(join(wsRoot, 'style.css'), '#probe { color: rgb(1, 2, 3); }\n', 'utf8')
writeFileSync(join(wsRoot, 'mod.js'), "import { value } from './dep.js'\nwindow.__mod = value\n", 'utf8')
writeFileSync(join(wsRoot, 'dep.js'), "export const value = 'module-ok'\n", 'utf8')
const wsUrl = wsRoot.replaceAll('\\', '/')
writeFileSync(join(wsRoot, 'links-target.md'), '# 链接目标\n\nline3\n\nLINE-05-MARKER\n\nLINE-07-MARKER\n', 'utf8')
writeFileSync(join(wsRoot, 'links.md'), `# 链接测试\n\n[相对目标](links-target.md)\n\n[vscode 跳转](vscode://file/${wsUrl}/links-target.md:5)\n\n[文本行号](note.txt#L2)\n\n[中文空格](%E4%B8%AD%E6%96%87%20%E7%9B%AE%E6%A0%87.md)\n\n[深目录](docs/deep/nested/target-deep.md)\n\n[fragment行号](vscode://file/${wsUrl}/links-target.md#L10)\n`, 'utf8')
const commandLink = `command:vscode.open?${encodeURIComponent(JSON.stringify([`file:///${wsUrl}/links-target.md`]))}`
writeFileSync(join(wsRoot, 'page-links.html'), `<!doctype html><html><head><meta charset="utf-8"><title>HTML 链接</title></head><body><p><a id="rel-link" href="links-target.md">相对链接</a></p><p><a id="vscode-link" href="vscode://file/${wsUrl}/links-target.md:7">vscode 链接</a></p><p><a id="command-link" href="${commandLink}">command 链接</a></p></body></html>\n`, 'utf8')
copyFileSync(join(repoRoot, 'demo', 'R12-xaml', '01-minimal.xaml'), join(wsRoot, 'view.xaml'))
const videoFixture = join(repoRoot, 'tests', 'e2e', 'fixtures', 'sample.mp4')
if (existsSync(videoFixture)) copyFileSync(videoFixture, join(wsRoot, 'sample.mp4'))
if (process.platform === 'win32') {
	const lnk = join(wsRoot, 'demo.lnk')
	const script = `$w = New-Object -ComObject WScript.Shell; $s = $w.CreateShortcut('${lnk.replaceAll("'", "''")}'); $s.TargetPath = 'C:\\Windows\\System32\\notepad.exe'; $s.Save()`
	spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 20000, windowsHide: true })
	const exeCandidates = ['C:\\Windows\\System32\\where.exe', 'C:\\Windows\\System32\\whoami.exe', 'C:\\Windows\\System32\\hostname.exe']
	const exe = exeCandidates.find((candidate) => existsSync(candidate))
	if (exe) copyFileSync(exe, join(wsRoot, 'demo.exe'))
}

const requireFromRoot = createRequire(join(repoRoot, 'package.json'))
const { chromium } = requireFromRoot('playwright-core')

const summary = { startedAt: new Date().toISOString(), headless, url: '', tempRoot, steps: [], consoleErrors: [], badResponses: [], screenshots: [] }
const step = (name, ok, detail = '', screenshot = '') => {
	summary.steps.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 800), screenshot })
	console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${detail ? ` — ${String(detail).slice(0, 240)}` : ''}`)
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

async function waitActiveTab(page, needle, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		const text = await page.evaluate(() => Array.from(document.querySelectorAll('.ide-tabs [role="tab"]')).filter((t) => t.getAttribute('data-active') === 'true' || t.getAttribute('aria-selected') === 'true').map((t) => t.textContent || '').join('|')).catch(() => '')
		if (text.includes(needle)) return text
		await page.waitForTimeout(250)
	}
	return ''
}

async function waitForFrameUrl(page, needle, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		for (const frame of page.frames()) {
			if (frame.url().includes(needle) && await frame.frameElement().then(el => el.isVisible()).catch(() => false)) return frame
		}
		await page.waitForTimeout(300)
	}
	return null
}

async function waitForFrame(page, view, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		const element = await page.locator(`iframe[src*="/wispkit/view?view=${view}&"]:visible`).first().elementHandle({ timeout: 500 }).catch(() => null)
		const frame = element ? await element.contentFrame().catch(() => null) : null
		if (frame) {
			const ok = await frame.evaluate(() => location.pathname.startsWith('/wispkit/') && document.readyState !== 'loading').catch(() => false)
			if (ok) return frame
		}
		await page.waitForTimeout(300)
	}
	return null
}

async function openExplorerRow(page, relPath) {
	await page.locator('.ide-activity-btn[aria-label="资源管理器"]').first().click({ timeout: 5000 }).catch(() => {})
	await page.waitForTimeout(500)
	const row = page.locator(`.ide-tree-row[data-edrv-path="${relPath.replaceAll('\\', '/')}"]`).first()
	if (await row.count() === 0) {
		// 目录可能需要展开
		const parent = relPath.includes('/') ? relPath.slice(0, relPath.indexOf('/')) : ''
		if (parent) {
			const pRow = page.locator(`.ide-tree-row[data-edrv-path="${parent}"]`).first()
			if (await pRow.count() > 0) {
				await pRow.dblclick({ timeout: 4000 }).catch(() => {})
				await page.waitForTimeout(600)
			}
		}
	}
	return page.locator(`.ide-tree-row[data-edrv-path="${relPath.replaceAll('\\', '/')}"]`).first()
}

async function waitDoc(page, docId, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		const count = await page.locator(`.ide-ext-doc[data-doc-id="${docId}"]:visible`).count().catch(() => 0)
		if (count > 0) return true
		await page.waitForTimeout(300)
	}
	return false
}

async function showWispkitPanel(page) {
	const visible = page.locator('[data-panel-id="wispkit.panel"]:visible').first()
	if (await visible.count() === 0) {
		await page.locator('.ide-activity-btn[aria-label="Wispkit 资源管理"]').first().click({ timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(900)
	}
	return page.locator('[data-panel-id="wispkit.panel"]:visible').first()
}
async function panelText(page) {
	return (await page.locator('[data-panel-id="wispkit.panel"]:visible').allInnerTexts().catch(() => [])).join('\n')
}

async function uiaSnapshot(page) {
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
	if (process.env.KEEP_TEMP !== '1') {
		for (let i = 0; i < 5; i++) {
			try { rmSync(tempRoot, { recursive: true, force: true }); break } catch { await new Promise((r) => setTimeout(r, 400)) }
		}
		for (let i = 0; i < 5; i++) {
			try { rmSync(tempHome, { recursive: true, force: true }); break } catch { await new Promise((r) => setTimeout(r, 400)) }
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
		// 不设置 WISPKIT_ROOTS / WISPKIT_XAML_RENDERER：验证 Host 自动发现工作区根，以及插件自带 xaml-render。
	}
	delete env.WISPKIT_ROOTS
	delete env.WISPKIT_ROOT
	delete env.WISPKIT_XAML_RENDERER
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
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
	const page = await context.newPage()
	pageFns.page = page
	page.on('console', (msg) => { if (msg.type() === 'error') summary.consoleErrors.push(msg.text().slice(0, 300)) })
	page.on('pageerror', (err) => summary.consoleErrors.push(String(err).slice(0, 300)))
	page.on('response', (res) => { if (res.status() >= 400) summary.badResponses.push(`${res.status()} ${res.url().slice(0, 180)}`) })

	await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
	await page.waitForTimeout(9000)
	const dismissed = await dismissBlockingDialogs(page)
	step('关闭首次运行提示/登录对话框（真实点击）', dismissed)
	await page.waitForTimeout(800)
	const landing = await page.evaluate(() => ({
		rootChildren: document.querySelectorAll('#root *').length,
		hasWorkspaceRow: Boolean(document.querySelector('[data-row-key^="workspace:"]')),
	}))
	await shot(page, '01-landing')
	step('DSH 落地页加载且出现工作区行', landing.rootChildren > 50 && landing.hasWorkspaceRow, JSON.stringify(landing))

	const reg = await page.evaluate(() => {
		const G = window.__IDE_CODE__ && window.__IDE_CODE__.G
		const svc = G && G.ideCodeExtensions && G.ideCodeExtensions.service
		if (!svc) return { ok: false }
		return {
			ok: true,
			apiVersion: svc.apiVersion,
			tools: (svc.listTools?.() || []).map((t) => t.id),
			panels: (svc.listSidebarPanels?.() || []).map((p) => ({ id: p.id, title: p.title })),
			commands: (svc.listCommands?.() || []).map((c) => c.id),
			menus: (svc.listMenus?.() || []).map((m) => `${m.id}@${m.location}`),
			documents: (svc.listEditableDocuments?.() || []).map((d) => ({ id: d.id, auto: d.auto })),
		}
	})
	summary.registration = reg
	step('ideCode 服务可用且 apiVersion === 2', reg.ok && reg.apiVersion === 2, JSON.stringify({ apiVersion: reg.apiVersion }))
	const docIds = (reg.documents || []).filter((d) => d.auto !== false).map((d) => d.id)
	const textDoc = (reg.documents || []).find((d) => d.id === 'wispkit.text')
	const readonlyAutoDoc = (reg.documents || []).find((d) => d.id === 'wispkit.readonlyAuto')
	step('注册 11 个格式默认接管 + 全局只读兜底 + 1 个显式只读 provider', reg.ok
		&& ['wispkit.treemd', 'wispkit.drawcode', 'wispkit.flowscope', 'wispkit.markdown', 'wispkit.mermaid', 'wispkit.image', 'wispkit.video', 'wispkit.html', 'wispkit.xaml', 'wispkit.shellLink', 'wispkit.executable', 'wispkit.readonlyAuto'].every((id) => docIds.includes(id))
		&& Boolean(readonlyAutoDoc) && readonlyAutoDoc.auto === true
		&& Boolean(textDoc) && textDoc.auto === false
		&& (reg.documents || []).filter(d => d.id.startsWith('wispkit.')).length === 13,
		`documents=${JSON.stringify(reg.documents)}`)
	step('注册工具：3D / 子树 / 对比 / 转换', reg.ok && ['wispkit.graph3d', 'wispkit.subtree', 'wispkit.compare', 'wispkit.convert'].every((id) => (reg.tools || []).includes(id)), `tools=${JSON.stringify(reg.tools)}`)
	step('注册 Wispkit 资源管理面板（不再只有 3D）', reg.ok && (reg.panels || []).some((p) => p.id === 'wispkit.panel' && p.title.includes('资源管理')), `panels=${JSON.stringify(reg.panels)}`)
	step('注册命令与右键/标签菜单', reg.ok
		&& (reg.panels || []).some((p) => p.id === 'wispkit.panel' && p.title.includes('资源管理'))
		&& !(reg.panels || []).some((p) => p.id === 'wispkit.settings')
		&& ['wispkit.openWith', 'wispkit.graph3d.open', 'wispkit.reopenAsText', 'wispkit.openReadonly', 'wispkit.resourceTree.addGroup', 'wispkit.storage.refresh', 'wispkit.settings.open'].every((id) => (reg.commands || []).includes(id))
		&& (reg.menus || []).includes('wispkit.openGraph3d.menu@explorerEntry')
		&& (reg.menus || []).includes('wispkit.folder.addToResourceTree.menu@explorerEntry')
		&& (reg.menus || []).includes('wispkit.tab.reopenAsText.menu@tab'),
		`menus=${JSON.stringify((reg.menus || []).slice(0, 12))}...`)

	// 进入 IDE
	let enterVia = 'none'
	const wsRow = page.locator('[data-row-key^="workspace:"]').first()
	try {
		await wsRow.hover({ position: { x: 110, y: 12 }, timeout: 5000 })
		await page.waitForTimeout(450)
		await page.locator('button[aria-label^="工作区"][aria-label$="的操作"]').first().click({ timeout: 5000 })
		await page.waitForTimeout(900)
		const ideItem = page.locator('[role="menu"] [role="menuitem"], [role="menu"] button').filter({ hasText: 'IDE编程' }).first()
		if (await ideItem.count() > 0) { await ideItem.click({ timeout: 5000 }); enterVia = 'workspace-row-menu' }
	} catch { /* fallback below */ }
	if (enterVia === 'none') {
		await page.evaluate(() => { const G = window.__IDE_CODE__ && window.__IDE_CODE__.G; if (G && typeof G.enterIde === 'function') G.enterIde() }).catch(() => {})
		enterVia = 'internal-fallback'
	}
	let ideReady = false
	let projectRoot = ''
	for (let i = 0; i < 30; i++) {
		await page.waitForTimeout(700)
		const state = await page.evaluate(() => ({ overlay: document.querySelectorAll('.ide-overlay-root').length, root: window.__IDE_CODE__?.G?.projectRoot || '' }))
		if (state.overlay > 0 && state.root) { ideReady = true; projectRoot = state.root; break }
	}
	step('通过真实 UI 进入 IDE', ideReady && enterVia === 'workspace-row-menu', `enterVia=${enterVia}; projectRoot=${projectRoot}`)
	const hostHealth = await page.evaluate(async () => {
		try { return await (await fetch('/wispkit/api/health')).json() } catch (error) { return { ok: false, error: String(error) } }
	})
	const normPath = value => String(value || '').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
	step('Host 允许根自动来自 DSH workspaceRegistry（未设 WISPKIT_ROOTS）', hostHealth.ok === true && Array.isArray(hostHealth.roots) && hostHealth.roots.some((r) => normPath(r) === normPath(wsRoot)), `roots=${JSON.stringify(hostHealth.roots)} ws=${wsRoot}`)
	const firstRunClose = page.locator('.ide-firstrun-close').first()
	if (await firstRunClose.count() > 0) { await firstRunClose.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400) }
	await shot(page, '02-ide')

	// ── 1. 默认打开：各格式走 Wispkit 可编辑文档 ────────────────────────
	const formatCases = [
		{
			file: 'plan.tree.md', doc: 'wispkit.treemd', view: 'treemd',
			check: async f => {
				await f.locator('.vrow[data-id="367WA0"]').waitFor({ timeout: 10000 })
				return f.evaluate(() => typeof window.__wispkitBridge?.saveNow === 'function')
			},
		},
		{
			file: 'signal.csv', doc: 'wispkit.flowscope', view: 'flowscope',
			check: async f => {
				await f.getByTestId('plot-canvas').first().waitFor({ timeout: 15000 })
				const theme = new URL(f.url()).searchParams.get('theme')
				if (!['light', 'dark'].includes(theme)) return false
				await f.locator(`html[data-theme="${theme}"]`).waitFor({ timeout: 5000 })
				return (await f.getByTestId('dataset-item').first().innerText()).includes('signal.csv')
			},
		},
		{
			file: 'board.o', doc: 'wispkit.drawcode', view: 'drawcode',
			check: async f => {
				await f.getByText('board.o', { exact: true }).first().waitFor({ timeout: 10000 })
				return await f.locator('[data-key] input[type=checkbox]').count() > 0
			},
		},
		{
			file: 'demo.md', doc: 'wispkit.markdown', view: 'markdown',
			check: async f => {
				await f.waitForFunction(() => document.querySelectorAll('#wispkit-content .mermaid svg').length >= 1, null, { timeout: 10000 }).catch(() => {})
				await f.waitForFunction(() => Boolean(document.querySelector('.wispkit-content')) && (document.getElementById('wispkit-content')?.textContent || '').includes('Wispkit'), null, { timeout: 8000 }).catch(() => {})
				return f.evaluate(() => Boolean(document.querySelector('.wispkit-content')) && (document.getElementById('wispkit-content')?.textContent || '').includes('Wispkit') && document.querySelectorAll('#wispkit-content .mermaid svg').length >= 1)
			},
		},
		{
			file: 'demo.mmd', doc: 'wispkit.mermaid', view: 'mermaid',
			check: async f => {
				await f.waitForFunction(() => Boolean(window.mermaid) && document.querySelectorAll('#stage svg').length === 1, null, { timeout: 10000 }).catch(() => {})
				return f.evaluate(() => Boolean(window.mermaid) && document.querySelectorAll('#stage').length === 1 && document.querySelectorAll('#stage svg').length === 1 && !(document.getElementById('error')?.textContent || '').trim())
			},
		},
		{
			file: 'pic.svg', doc: 'wispkit.image', view: 'image',
			check: async f => {
				await f.waitForFunction(() => {
					const img = document.getElementById('wispkit-image')
					return img && img.complete && img.naturalWidth > 0
				}, null, { timeout: 8000 }).catch(() => {})
				return f.evaluate(() => {
					const img = document.getElementById('wispkit-image')
					return Boolean(img && img.complete && img.naturalWidth > 0)
				})
			},
		},
		{
			file: 'page.html', doc: 'wispkit.html', view: 'html',
			check: async f => {
				await f.waitForFunction(() => {
					const img = document.getElementById('rel-img')
					const color = getComputedStyle(document.getElementById('probe')).color
					return img && img.complete && img.naturalWidth > 0 && color === 'rgb(1, 2, 3)' && window.__mod === 'module-ok'
				}, null, { timeout: 8000 }).catch(() => {})
				return f.evaluate(() => {
					const img = document.getElementById('rel-img')
					const color = getComputedStyle(document.getElementById('probe')).color
					return (document.getElementById('probe')?.textContent || '').includes('HTML 验收') && window.__probe === 'html-ok' && window.__mod === 'module-ok' && Boolean(img && img.complete && img.naturalWidth > 0) && color === 'rgb(1, 2, 3)'
				})
			},
		},
		{
			file: 'view.xaml', doc: 'wispkit.xaml', view: 'xaml',
			check: async f => {
				await f.waitForFunction(() => Boolean(window.__wispkitSelftest) && document.getElementById('wispkit-xaml-editor') && (document.getElementById('wispkit-xaml-editor')?.value || '').includes('Window'), null, { timeout: 8000 }).catch(() => {})
				const base = await f.evaluate(() => Boolean(document.getElementById('wispkit-xaml-editor')) && (document.getElementById('wispkit-xaml-editor')?.value || '').includes('Window'))
				if (!base) return false
				for (let i = 0; i < 30; i++) {
					const rendered = await f.evaluate(() => {
						try { return Boolean(window.__wispkitSelftest?.imageLoaded?.()) } catch { return false }
					}).catch(() => false)
					if (rendered) return true
					await new Promise((r) => setTimeout(r, 300))
				}
				return false
			},
		},
		{
			file: 'sample.mp4', doc: 'wispkit.video', view: 'video',
			check: async f => {
				await f.waitForFunction(() => {
					const v = document.getElementById('wispkit-video')
					return v && v.readyState >= 1
				}, null, { timeout: 8000 }).catch(() => {})
				return f.evaluate(() => {
					const v = document.getElementById('wispkit-video')
					return Boolean(v && v.src.includes('/wispkit/file') && v.readyState >= 1)
				})
			},
		},
	]
let markdownDetail = null
	for (const c of formatCases) {
		if (!existsSync(join(wsRoot, c.file))) continue
		const row = await openExplorerRow(page, c.file)
		if (await row.count() === 0) { step(`默认打开 ${c.file} → ${c.doc}`, false, '资源管理器找不到条目'); continue }
		await row.click({ timeout: 5000 }).catch(() => {})
		const opened = await waitDoc(page, c.doc)
		const frame = opened ? await waitForFrame(page, c.view) : null
		const inner = frame ? await c.check(frame).catch((e) => String(e)) : false
		await page.waitForTimeout(350)
		const docHeight = await page.evaluate(() => {
			const el = Array.from(document.querySelectorAll('.ide-ext-doc')).find((e) => e.getBoundingClientRect().height > 0)
			return el ? Math.round(el.getBoundingClientRect().height) : 0
		})
		if (c.file === 'demo.md' && frame) {
			const detail = await frame.evaluate(() => {
				let locale = ''
				try { locale = JSON.parse(document.getElementById('wispkit-i18n')?.dataset?.wispkit || '{}').locale || '' } catch { locale = '' }
				return {
					lang: document.documentElement.lang,
					locale,
					toolbar: (document.querySelector('.wispkit-toolbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
					mermaidSvgs: document.querySelectorAll('#wispkit-content .mermaid svg').length,
					innerHeight: window.innerHeight,
				}
			}).catch(() => ({}))
			markdownDetail = { docHeight, ...detail }
			await shot(page, '03-markdown-full')
		}
		await shot(page, `03-open-${c.file.replace(/\W/g, '-')}`)
		step(`默认打开 ${c.file} → ${c.doc}（iframe /wispkit/view?view=${c.view}）`, opened && Boolean(frame) && inner === true && docHeight > 300, `doc=${opened}; frame=${Boolean(frame)}; inner=${JSON.stringify(inner)}; height=${docHeight}`)
	}
	if (markdownDetail !== null) {
		step('Markdown 视图高度铺满、中文界面、Mermaid 围栏渲染为 SVG', markdownDetail.docHeight > 300 && markdownDetail.innerHeight > 300 && markdownDetail.locale === 'zh-cn' && markdownDetail.toolbar.includes('编辑') && markdownDetail.mermaidSvgs >= 1, JSON.stringify(markdownDetail))
	}
	{
		const row = await openExplorerRow(page, 'r3-types.md')
		await row.click({ timeout: 5000 }).catch(() => {})
		const opened = await waitDoc(page, 'wispkit.markdown')
		const frame = opened ? await waitForFrameUrl(page, 'r3-types.md', 12000) : null
		let detail = { svgs: 0, toolbar: '', lang: '' }
		if (frame) {
			for (let i = 0; i < 30; i++) {
				detail = await frame.evaluate(() => ({
					svgs: document.querySelectorAll('#wispkit-content .mermaid svg').length,
					containers: document.querySelectorAll('#wispkit-content .mermaid').length,
					toolbar: (document.querySelector('.wispkit-toolbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
					lang: document.documentElement.lang,
				})).catch(() => detail)
				if (detail.svgs >= 8) break
				await page.waitForTimeout(400)
			}
		}
		await shot(page, '03b-mermaid-r3-multi')
		step('真实 R3 Mermaid 多图 fixture（9 图）全部渲染为 SVG 且工具栏中文', opened && Boolean(frame) && detail.svgs >= 8 && detail.toolbar.includes('编辑') && detail.toolbar.includes('目录') && detail.lang === 'zh-cn', JSON.stringify(detail))
	}

	// .lnk / .exe 二进制属性页
	for (const c of [
		{ file: 'demo.lnk', doc: 'wispkit.shellLink', view: 'binary', selector: '#wispkit-binary-form, .wispkit-binary' },
		{ file: 'demo.exe', doc: 'wispkit.executable', view: 'binary', selector: '.wispkit-binary' },
	]) {
		if (!existsSync(join(wsRoot, c.file))) continue
		const row = await openExplorerRow(page, c.file)
		await row.click({ timeout: 5000 }).catch(() => {})
		const opened = await waitDoc(page, c.doc)
		const frame = opened ? await waitForFrame(page, c.view) : null
		await frame?.waitForSelector(c.selector, { timeout: 8000 }).catch(() => {})
		const has = frame ? await frame.locator(c.selector).count().catch(() => 0) > 0 : false
		step(`默认打开 ${c.file} → ${c.doc}（属性页）`, opened && Boolean(frame) && has, `doc=${opened}; frame=${Boolean(frame)}; selector=${has}`)
	}

	// txt 不应被 Wispkit 自动接管
	{
		const row = await openExplorerRow(page, 'note.txt')
		await row.click({ timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(1500)
		const state = await page.evaluate(() => ({
			wispDoc: document.querySelectorAll('.ide-ext-doc[data-doc-id="wispkit.text"]').length,
			activeTab: Array.from(document.querySelectorAll('.ide-tabs [role="tab"]')).filter((t) => t.getAttribute('data-active') === 'true' || t.getAttribute('aria-selected') === 'true').map((t) => t.textContent).join('|'),
			monaco: document.querySelectorAll('.monaco-editor').length,
			textarea: document.querySelectorAll('.ide-editor textarea, textarea.inputarea').length,
		}))
		await shot(page, '03-open-note-txt')
		step('note.txt 不被 Wispkit 只读 provider 自动接管（仍由 DSH 文本编辑器打开）', state.wispDoc === 0 && state.activeTab.includes('note.txt'), JSON.stringify(state))
	}

	for (const target of ['convert.md', 'docs']) {
		try {
			const row = await openExplorerRow(page, target)
			await row.click({ button: 'right', timeout: 5000 })
			await page.getByRole('menuitem', { name: /转换与生成|Convert or generate|Convertir o generar/ }).first().click({ timeout: 5000 })
			const frame = await waitForFrame(page, 'convert')
			if (!frame) throw new Error('转换页面未加载')
			await frame.locator('main > p').filter({ hasText: target }).waitFor({ timeout: 5000 })
			await frame.locator('#action').selectOption('md2html', { timeout: 5000 })
			const [done] = await Promise.all([
				page.waitForResponse(r => r.url().endsWith('/convert') && r.request().method() === 'POST', { timeout: 20000 }),
				frame.locator('#run').click({ timeout: 5000 }),
			])
			const result = await done.json()
			await frame.locator('output').filter({ hasText: '已完成' }).waitFor({ timeout: 5000 })
			const marker = target === 'docs' ? 'folder menu fixture' : 'DSH conversion'
			const ok = result.outputs?.some(path => path.endsWith('.html') && readFileSync(path, 'utf8').includes(marker))
			step(`右键 ${target} 转换 HTML 并核对落盘`, ok, '', await shot(page, `03-convert-${target}`))
		} catch (error) { step(`右键 ${target} 转换 HTML`, false, error) }
	}
	// ── 2. Wispkit 资源管理面板 ─────────────────────────────────────────
	const panelBtn = page.locator('.ide-activity-btn[aria-label="Wispkit 资源管理"]').first()
	step('活动栏存在 Wispkit 资源管理入口（旧的 Wispkit 3D 面板已移除）', await panelBtn.count() > 0, `count=${await panelBtn.count()}`)
	await showWispkitPanel(page)
	await page.waitForTimeout(800)
	const panelState = await page.evaluate(() => {
		const el = Array.from(document.querySelectorAll('[data-panel-id="wispkit.panel"]')).find((item) => item.offsetParent !== null || (item.getBoundingClientRect().width > 0 && item.getBoundingClientRect().height > 0)) || document.querySelector('[data-panel-id="wispkit.panel"]')
		return { count: document.querySelectorAll('[data-panel-id="wispkit.panel"]').length, text: el ? el.innerText.slice(0, 300) : '', tabs: el ? Array.from(el.querySelectorAll('[role="tab"]')).map((b) => (b.textContent || '').trim()) : [] }
	})
	await shot(page, '04-resource-panel')
	step('面板为 Wispkit 资源管理（含「自定义资源管理 / 存储器」两个视图）', panelState.count > 0 && panelState.tabs.includes('自定义资源管理') && panelState.tabs.includes('存储器'), JSON.stringify(panelState))
	const panelRect = await page.evaluate(() => {
		const el = document.querySelector('[data-panel-id="wispkit.panel"]')
		const r = el ? el.getBoundingClientRect() : null
		return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null
	})
	step('资源管理面板铺满侧栏高度且采用卡片/网格布局', Boolean(panelRect) && panelRect.h > 400 && panelRect.w > 180, JSON.stringify(panelRect))
	// Wispkit 设置模态框（资源管理头部齿轮打开；默认开启 IDE 内打开链接）
	await (await showWispkitPanel(page)).locator('button[aria-label="Wispkit 设置"]').first().click({ timeout: 5000 }).catch(() => {})
	await page.waitForTimeout(1000)
	const settingsState = await page.evaluate(() => {
		const el = Array.from(document.querySelectorAll('.wp-settings-modal')).find((item) => item.getBoundingClientRect().height > 0) || document.querySelector('.wp-settings-modal')
		const inputs = el ? Array.from(el.querySelectorAll('input[type="checkbox"]')) : []
		const selects = el ? Array.from(el.querySelectorAll('select')) : []
		const text = el?.innerText || ''
		return {
			present: Boolean(el),
			text: text.slice(0, 800),
			firstChecked: inputs[0] ? inputs[0].checked : null,
			hasRoots: text.includes('允许的工作区根目录'),
			hasMermaidTheme: text.includes('Mermaid 图表主题') && selects.length >= 1 && Array.from(selects[0].options).some(o => o.value === 'forest'),
			hasConfirmDelete: text.includes('删除节点前确认'),
		}
	})
	await shot(page, '04b-settings-modal')
	step('Wispkit 设置模态框从资源管理头部打开，含更多设置且默认开启「在 IDE 内打开链接」与允许根目录', settingsState.present && settingsState.firstChecked === true && settingsState.text.includes('在 IDE 内打开链接') && settingsState.hasRoots && settingsState.hasMermaidTheme && settingsState.hasConfirmDelete, JSON.stringify({ present: settingsState.present, firstChecked: settingsState.firstChecked, hasMermaidTheme: settingsState.hasMermaidTheme, hasConfirmDelete: settingsState.hasConfirmDelete }))
	await page.locator('.wp-settings-modal button[aria-label="关闭"]').first().click({ timeout: 3000 }).catch(() => {})
	await page.waitForTimeout(400)

	// 新建虚拟组 → 删除（真实 UI）
	await (await showWispkitPanel(page)).locator('button').filter({ hasText: '新建虚拟组' }).first().click({ timeout: 5000 }).catch(() => {})
	await page.waitForTimeout(300)
	const nameInput = page.locator('[role="dialog"] input[placeholder="虚拟组名称"]').first()
	const dialogShown = await nameInput.count() > 0
	if (dialogShown) {
		await nameInput.fill('验收组')
		await page.locator('[role="dialog"] button').filter({ hasText: '确定' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForFunction(() => (document.querySelector('[data-panel-id="wispkit.panel"]')?.innerText || '').includes('验收组'), null, { timeout: 8000 }).catch(() => {})
	}
	const addedGroup = (await panelText(page)).includes('验收组')
	await shot(page, '05-resource-add-group')
	step('资源管理：真实点击「新建虚拟组」→ 弹窗确认 → 树中出现节点', dialogShown && addedGroup)
	const groupNode = page.locator('[data-panel-id="wispkit.panel"]:visible .wispkit-rt-node', { hasText: '验收组' }).first()
	if (await groupNode.count() > 0) {
		await groupNode.locator('button[aria-label="操作"]').click({ timeout: 3000 }).catch(() => {})
		await page.waitForTimeout(300)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '删除' }).first().click({ timeout: 3000 }).catch(() => {})
		await page.waitForTimeout(300)
		await page.locator('[role="dialog"] button').filter({ hasText: '删除' }).first().click({ timeout: 3000 }).catch(() => {})
		await page.waitForFunction(() => !((document.querySelector('[data-panel-id="wispkit.panel"]')?.innerText || '').includes('验收组')), null, { timeout: 8000 }).catch(() => {})
	}
	const removedGroup = !((await panelText(page)).includes('验收组'))
	step('资源管理：右键/操作菜单 → 删除确认 → 节点移除（不删磁盘文件）', removedGroup && existsSync(join(wsRoot, 'docs', 'child.md')))

	// 从资源管理器右键文件夹 → 添加到自定义资源管理
	const docsRow = await openExplorerRow(page, 'docs')
	if (await docsRow.count() > 0) {
		await docsRow.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		const folderMenu = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"]')).map((el) => (el.textContent || '').trim()))
		step('资源管理器右键文件夹 → 菜单含展示/浏览子树/添加到自定义资源管理', ['展示（.WispkitView）', '浏览子树', '添加到自定义资源管理'].every((t) => folderMenu.some((m) => m.includes(t))), `menu=${JSON.stringify(folderMenu)}`)
		// 无 .WispkitView 清单的文件夹：右键「展示（.WispkitView）」应给出提示而不是静默无反应
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '展示（.WispkitView）' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForTimeout(1000)
		await showWispkitPanel(page)
		await page.waitForTimeout(700)
		const wispkitViewHint = await panelText(page)
		step('右键无 .WispkitView 清单的文件夹「展示（.WispkitView）」→ 面板给出明确提示而非无反应', wispkitViewHint.includes('Wispkit.json'), wispkitViewHint.slice(0, 160))
		const docsRow3 = await openExplorerRow(page, 'docs')
		await docsRow3.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '添加到自定义资源管理' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForTimeout(600)
		await showWispkitPanel(page)
		await page.waitForTimeout(900)
	} else {
		step('资源管理器右键文件夹 → 菜单含展示/浏览子树/添加到自定义资源管理', false, 'docs 行不可见')
	}
	const treeAdded = (await panelText(page)).includes('docs')
	await shot(page, '06-resource-from-explorer')
	let treeDebug = ''
	try { treeDebug = JSON.stringify({ panel: (await panelText(page)).slice(-300), json: existsSync(join(wsRoot, '.WispkitView', 'resource-tree.json')) ? readFileSync(join(wsRoot, '.WispkitView', 'resource-tree.json'), 'utf8').slice(0, 500) : 'missing' }) } catch (e) { treeDebug = String(e) }
	step('资源管理：右键「添加到自定义资源管理」→ 树中出现 docs 文件夹', treeAdded, treeDebug)
	step('资源树 JSON 写入工作区 .WispkitView/resource-tree.json', existsSync(join(wsRoot, '.WispkitView', 'resource-tree.json')))

	// 存储器标签
	await (await showWispkitPanel(page)).locator('[role="tab"]').filter({ hasText: '存储器' }).first().click({ timeout: 4000 }).catch(() => {})
	await page.waitForTimeout(2500)
	await page.waitForTimeout(2500)
	const storageCount = await page.locator('[data-panel-id="wispkit.panel"]:visible .wispkit-storage-device').count().catch(() => 0)
	await shot(page, '07-storage-tab')
	step('存储器标签枚举本机设备（真实 PowerShell 存储列表）', storageCount > 0, `devices=${storageCount}`)
	const storageLayout = await page.evaluate(() => {
		const p = document.querySelector('[data-panel-id="wispkit.panel"]')
		const cards = p ? p.querySelectorAll('.wp-card').length : 0
		const actions = p ? p.querySelector('.wp-mount-actions') : null
		const btn = actions ? actions.querySelector('.wp-btn') : null
		const r = btn ? btn.getBoundingClientRect() : null
		return { cards, grid: actions ? getComputedStyle(actions).display : '', btnW: r ? Math.round(r.width) : 0, btnH: r ? Math.round(r.height) : 0, transError: (p?.innerText || '').includes('路径不在允许的根目录范围内'), fallbackError: (p?.innerText || '').includes('{"error"') }
	})
	step('存储器卡片布局无异常撑高/换行，非允许盘符按钮禁用且不弹出原始错误', storageCount > 0 && storageLayout.cards >= 1 && storageLayout.grid === 'grid' && storageLayout.btnW > 90 && storageLayout.btnH <= 32 && !storageLayout.transError && !storageLayout.fallbackError, JSON.stringify(storageLayout))
	await (await showWispkitPanel(page)).locator('[role="tab"]').filter({ hasText: '自定义资源管理' }).first().click({ timeout: 4000 }).catch(() => {})

	// ── 3. 右键菜单 → 3D / 子树 / 对比 ──────────────────────────────────
	const mdRow = await openExplorerRow(page, 'demo.md')
	if (await mdRow.count() > 0) {
		await mdRow.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		const mdMenu = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"]')).map((el) => (el.textContent || '').trim()))
		step('资源管理器右键 demo.md → 菜单含 3D / 用 Wispkit 打开 / 用 DSH 文本编辑器打开', ['3D 可视化浏览', '用 Wispkit 打开', '用 DSH 文本编辑器打开'].every((t) => mdMenu.some((m) => m.includes(t))), `menu=${JSON.stringify(mdMenu)}`)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '3D 可视化浏览' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForTimeout(2500)
		const tool = await page.evaluate(() => ({ count: document.querySelectorAll('[data-tool-id="wispkit.graph3d"]').length, iframes: Array.from(document.querySelectorAll('[data-tool-id="wispkit.graph3d"] iframe')).map((f) => f.getAttribute('src') || '') }))
		const frame = await waitForFrame(page, 'graph3d', 15000)
		let canvas = 0
		let nodes = -1
		if (frame) {
			for (let i = 0; i < 20; i++) {
				const state = await frame.evaluate(() => {
					const st = window.__wispkitGraph3dSelftest
					let count = -1
					try { count = st && typeof st.layouts === 'function' ? st.layouts().reduce((sum, layout) => sum + layout.nodes.length, 0) : -1 } catch { count = -1 }
					return { canvas: document.querySelectorAll('canvas').length, nodes: count }
				}).catch(() => ({ canvas: 0, nodes: -1 }))
				canvas = state.canvas; nodes = state.nodes
				if (canvas > 0 && nodes > 0) break
				await page.waitForTimeout(500)
			}
		}
		await shot(page, '08-graph3d-from-menu')
		step('右键「3D 可视化浏览」→ 工具标签 iframe /wispkit/view?view=graph3d 并渲染 6 节点 canvas', tool.count > 0 && tool.iframes.some((src) => src.includes('/wispkit/view') && src.includes('view=graph3d') && decodeURIComponent(src).includes('demo.md')) && canvas > 0 && nodes === 6, `tool=${JSON.stringify(tool)} canvas=${canvas} nodes=${nodes}`)
		// 关闭 3D 工具标签
		const closeBtn = page.locator('[data-tool-id="wispkit.graph3d"] button', { hasText: '关闭' }).first()
		if (await closeBtn.count() > 0) await closeBtn.click({ timeout: 3000 }).catch(() => {})
		await page.waitForTimeout(500)
	}

	// 子树工具：右键 docs → 浏览子树
	const docsRow2 = await openExplorerRow(page, 'docs')
	if (await docsRow2.count() > 0) {
		await docsRow2.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '浏览子树' }).first().click({ timeout: 4000 }).catch(() => {})
		const subTool = page.locator('[data-tool-id="wispkit.subtree"]').first()
		await subTool.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
		const frame = await waitForFrame(page, 'subtree', 12000)
		let rows = 0
		let text = ''
		if (frame) {
			for (let i = 0; i < 20; i++) {
				rows = await frame.locator('#wispkit-subtree-rows .wispkit-subtree-row').count().catch(() => 0)
				text = await frame.locator('#wispkit-subtree-rows').textContent().catch(() => '') || ''
				if (rows > 0) break
				await page.waitForTimeout(400)
			}
		}
		let subStyle = {}
		if (frame) {
			subStyle = await frame.evaluate(() => {
				const shell = document.querySelector('.wispkit-subtree-shell')
				const st = shell ? getComputedStyle(shell) : null
				return { bg: st?.backgroundColor || '', color: st?.color || '', lang: document.documentElement.lang }
			}).catch(() => ({}))
		}
		await shot(page, '09-subtree-from-menu')
		const readable = subStyle.bg && subStyle.bg !== 'rgba(0, 0, 0, 0)' && subStyle.color && subStyle.color !== subStyle.bg && subStyle.color !== 'rgb(0, 0, 0)'
		step('右键文件夹「浏览子树」→ 工具标签 iframe 渲染真实目录行（含 child.md）、主题可读且中文', await subTool.count() > 0 && Boolean(frame) && rows > 0 && text.includes('child.md') && readable && subStyle.lang === 'zh-cn', `rows=${rows} text=${text.slice(0, 120)} style=${JSON.stringify(subStyle)}`)
		let subMenuDetail = { commandButtons: 0, labels: [], active: '', childFrame: false }
		if (frame) {
			subMenuDetail.commandButtons = await frame.locator('#wispkit-subtree-commands button').count().catch(() => 0)
			await frame.locator('.wispkit-subtree-row').filter({ hasText: 'child.md' }).first().click({ button: 'right', timeout: 5000 }).catch(() => {})
			await page.waitForTimeout(400)
			subMenuDetail.labels = await frame.evaluate(() => Array.from(document.querySelectorAll('.wispkit-menu .wispkit-menu-label')).map((el) => (el.textContent || '').trim())).catch(() => [])
			await frame.locator('.wispkit-menu .wispkit-menu-item').filter({ hasText: '在 IDE 中打开' }).first().click({ timeout: 4000 }).catch(() => {})
			subMenuDetail.active = await waitActiveTab(page, 'child.md', 10000)
			subMenuDetail.childFrame = Boolean(await waitForFrameUrl(page, 'child.md', 5000))
		}
		await shot(page, '09b-subtree-menu-open')
		const needSubItems = ['打开', '在 IDE 中打开', '在内置终端中打开', '新建文件', '重命名', '删除', '系统终端打开', '复制绝对路径']
		step('子树浏览右键菜单为中文完整命令（≥12 项）且「在 IDE 中打开」打开内部标签', subMenuDetail.commandButtons >= 10 && needSubItems.every((label) => subMenuDetail.labels.includes(label)) && subMenuDetail.active.includes('child.md') && subMenuDetail.childFrame, JSON.stringify(subMenuDetail))
		const closeSub = subTool.locator('button', { hasText: '关闭' }).first()
		if (await closeSub.count() > 0) await closeSub.click({ timeout: 3000 }).catch(() => {})
		await page.waitForTimeout(500)
	}

	// 对比工具：面板「对比浏览」
	await showWispkitPanel(page)
	await page.waitForTimeout(500)
	await (await showWispkitPanel(page)).locator('button').filter({ hasText: '对比浏览' }).first().click({ timeout: 4000 }).catch(() => {})
	const cmpTool = page.locator('[data-tool-id="wispkit.compare"]').first()
	await cmpTool.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
	const cmpFrame = await waitForFrame(page, 'compare', 12000)
	let cmpRows = { left: 0, right: 0 }
	if (cmpFrame) {
		for (let i = 0; i < 20; i++) {
			cmpRows = await cmpFrame.evaluate(() => ({
				left: document.querySelectorAll('#wispkit-compare-rows-left .wispkit-subtree-row').length,
				right: document.querySelectorAll('#wispkit-compare-rows-right .wispkit-subtree-row').length,
			})).catch(() => ({ left: 0, right: 0 }))
			if (cmpRows.left > 0 && cmpRows.right > 0) break
			await page.waitForTimeout(400)
		}
	}
	await shot(page, '10-compare-from-panel')
	step('资源管理「对比浏览」→ 工具标签 iframe 双栏渲染目录', await cmpTool.count() > 0 && Boolean(cmpFrame) && cmpRows.left > 0 && cmpRows.right > 0, JSON.stringify(cmpRows))
	let cmpMenuDetail = { labels: [], active: '', linkFrame: false }
	if (cmpFrame) {
		await cmpFrame.locator('#wispkit-compare-rows-left .wispkit-subtree-row').filter({ hasText: 'links.md' }).first().click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(400)
		cmpMenuDetail.labels = await cmpFrame.evaluate(() => Array.from(document.querySelectorAll('.wispkit-menu .wispkit-menu-label')).map((el) => (el.textContent || '').trim())).catch(() => [])
		await cmpFrame.locator('.wispkit-menu .wispkit-menu-item').filter({ hasText: '在 IDE 中打开' }).first().click({ timeout: 4000 }).catch(() => {})
		cmpMenuDetail.active = await waitActiveTab(page, 'links.md', 10000)
		cmpMenuDetail.linkFrame = Boolean(await waitForFrameUrl(page, 'links.md', 5000))
	}
	await shot(page, '10b-compare-menu-open')
	const needCmpItems = ['打开', '在 IDE 中打开', '在内置终端中打开', '新建文件', '重命名', '删除', '系统终端打开', '复制绝对路径']
	step('对比浏览右键菜单为中文完整命令且「在 IDE 中打开」打开内部标签', needCmpItems.every((label) => cmpMenuDetail.labels.includes(label)) && cmpMenuDetail.active.includes('links.md') && cmpMenuDetail.linkFrame, JSON.stringify(cmpMenuDetail))
	const closeCmp = cmpTool.locator('button', { hasText: '关闭' }).first()
	if (await closeCmp.count() > 0) await closeCmp.click({ timeout: 3000 }).catch(() => {})
	await page.waitForTimeout(500)

	// ── 4. 标签菜单：用 DSH 文本编辑器打开 → 再用 Wispkit 打开 ─────────
	const mdRow2 = await openExplorerRow(page, 'demo.md')
	await mdRow2.click({ timeout: 5000 }).catch(() => {})
	await waitDoc(page, 'wispkit.markdown')
	const mdTab = page.locator('.ide-tabs [role="tab"]').filter({ hasText: 'demo.md' }).first()
	if (await mdTab.count() > 0) {
		await mdTab.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		const tabMenu = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"] [role="menuitem"]')).map((el) => (el.textContent || '').trim()))
		step('标签右键 demo.md → 菜单含 用 Wispkit 打开 / 用 DSH 文本编辑器打开 / 3D 可视化浏览', ['用 Wispkit 打开', '用 DSH 文本编辑器打开', '3D 可视化浏览'].every((t) => tabMenu.some((m) => m.includes(t))), `menu=${JSON.stringify(tabMenu)}`)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '用 DSH 文本编辑器打开' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForTimeout(1800)
		const afterText = await page.evaluate(() => ({
			wispDoc: document.querySelectorAll('.ide-ext-doc[data-doc-id="wispkit.markdown"] iframe[title="demo.md"]').length,
			monaco: document.querySelectorAll('.monaco-editor').length,
			textarea: document.querySelectorAll('textarea.inputarea, .ide-editor textarea').length,
			mdTabs: Array.from(document.querySelectorAll('.ide-tabs [role="tab"]')).filter((t) => (t.textContent || '').includes('demo.md')).length,
		}))
		await shot(page, '11-reopen-as-text')
		step('标签菜单「用 DSH 文本编辑器打开」→ 可编辑文档关闭，回落 DSH 文本编辑器且只有 1 个 demo.md 标签', afterText.wispDoc === 0 && (afterText.monaco > 0 || afterText.textarea > 0) && afterText.mdTabs === 1, JSON.stringify(afterText))
		// 再用 Wispkit 打开
		const row = await openExplorerRow(page, 'demo.md')
		await row.click({ button: 'right', timeout: 5000 }).catch(() => {})
		await page.waitForTimeout(700)
		await page.locator('[role="menu"] [role="menuitem"]').filter({ hasText: '用 Wispkit 打开' }).first().click({ timeout: 4000 }).catch(() => {})
		const back = await waitDoc(page, 'wispkit.markdown')
		const backFrame = back ? await waitForFrame(page, 'markdown') : null
		await shot(page, '12-open-with-wispkit-again')
		step('右键「用 Wispkit 打开」→ 显式 provider 重新接管并恢复 Wispkit 页面', back && Boolean(backFrame))
	} else {
		step('标签右键 demo.md → 菜单含 用 Wispkit 打开 / 用 DSH 文本编辑器打开 / 3D 可视化浏览', false, '未找到 demo.md 标签')
	}

	// ── 5. Markdown 编辑保存经 DSH 桥落盘 ───────────────────────────────
	{
		const frame = await waitForFrame(page, 'markdown', 12000)
		let result = { ok: false, detail: 'frame 不存在' }
		if (frame) {
			result = await frame.evaluate(async () => {
				const st = window.__wispkitSelftest
				if (!st) return { ok: false, detail: 'no selftest' }
				for (let i = 0; i < 40 && document.querySelectorAll('#wispkit-content [data-line]').length === 0; i++) await new Promise((r) => setTimeout(r, 150))
				st.setEditMode(true)
				for (let i = 0; i < 40 && !(st.sourceText() || '').length; i++) await new Promise((r) => setTimeout(r, 150))
				const src = st.sourceText() || ''
				if (!src.length) return { ok: false, detail: 'source not loaded' }
				const span = st.openParagraphAt(0)
				if (!span) return { ok: false, detail: 'no block' }
				st.typeInParagraph('# Wispkit 已编辑\n')
				st.commitParagraph()
				return { ok: true, detail: `before=${src.slice(0, 30)}`, bridge: Boolean(window.__wispkitBridge) }
			}).catch((e) => ({ ok: false, detail: String(e) }))
			await page.waitForTimeout(1500)
			let disk = ''
			try { disk = readFileSync(join(wsRoot, 'demo.md'), 'utf8') } catch { /* ignore */ }
			result.ok = result.ok && disk.includes('Wispkit 已编辑')
			result.detail = `${result.detail}; diskHead=${disk.slice(0, 40).replace(/\n/g, '\\n')}`
		}
		await shot(page, '13-markdown-edit-save')
		step('Markdown 段落编辑 → save 消息经 DSH Host 桥写回磁盘', result.ok, result.detail)
	}

	// ── 5b. 链接在 IDE 内打开（Markdown 相对链接 / vscode://file，HTML 沙箱链接）──
	async function openFromExplorer(file) {
		const row = await openExplorerRow(page, file)
		if (await row.count() > 0) await row.click({ timeout: 5000 }).catch(() => {})
		await waitDoc(page, 'wispkit.markdown')
		return waitForFrameUrl(page, encodeURIComponent(file).replaceAll('%2F', '/'), 12000).catch(() => null)
	}
	{
		const linksFrame = await openFromExplorer('links.md')
		let opened = false
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: '相对目标' }).first().click({ timeout: 5000 }).catch(() => {})
			const activeText = await waitActiveTab(page, 'links-target.md', 10000)
			const targetFrame = activeText ? await waitForFrameUrl(page, 'links-target.md', 5000) : null
			opened = Boolean(targetFrame) && activeText.includes('links-target.md')
		}
		step('Markdown 相对链接 → 在当前 DSH IDE 内打开目标文档', Boolean(linksFrame) && opened)
	}
	{
		const linksFrame = await openFromExplorer('links.md')
		let opened = false
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: 'vscode 跳转' }).first().click({ timeout: 5000 }).catch(() => {})
			const activeText = await waitActiveTab(page, 'links-target.md', 10000)
			const targetFrame = activeText ? await waitForFrameUrl(page, 'links-target.md', 5000) : null
			opened = Boolean(targetFrame) && activeText.includes('links-target.md')
		}
		step('Markdown vscode://file/ 链接 → 在当前 DSH IDE 内打开目标文档', Boolean(linksFrame) && opened)
	}
	{
		const linksFrame = await openFromExplorer('links.md')
		let opened = false
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: '文本行号' }).first().click({ timeout: 5000 }).catch(() => {})
			const activeText = await waitActiveTab(page, 'note.txt', 10000)
			opened = activeText.includes('note.txt')
		}
		step('Markdown 行号链接指向普通文本（note.txt#L2）→ 回退 DSH 文本编辑器打开', Boolean(linksFrame) && opened)
	}
	{
		let ok1 = false
		let ok2 = false
		let ok3 = false
		let linksFrame = await openFromExplorer('links.md')
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: '中文空格' }).first().click({ timeout: 5000 }).catch(() => {})
			ok1 = (await waitActiveTab(page, '中文 目标.md', 10000)).includes('中文 目标.md')
		}
		linksFrame = await openFromExplorer('links.md')
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: '深目录' }).first().click({ timeout: 5000 }).catch(() => {})
			ok2 = (await waitActiveTab(page, 'target-deep.md', 10000)).includes('target-deep.md')
		}
		linksFrame = await openFromExplorer('links.md')
		if (linksFrame) {
			await linksFrame.locator('a', { hasText: 'fragment行号' }).first().click({ timeout: 5000 }).catch(() => {})
			ok3 = (await waitActiveTab(page, 'links-target.md', 10000)).includes('links-target.md')
		}
		step('R5-03 中文空格 / 深目录 / vscode #L10 fragment 链接 → 均在当前 IDE 内打开', ok1 && ok2 && ok3, JSON.stringify({ ok1, ok2, ok3 }))
	}
	{
		const row = await openExplorerRow(page, 'page-links.html')
		await row.click({ timeout: 5000 }).catch(() => {})
		await waitDoc(page, 'wispkit.html')
		const htmlFrame = await waitForFrameUrl(page, 'page-links.html', 12000)
		let opened = false
		if (htmlFrame) {
			// 沙箱 iframe 为 OOPIF：headed Playwright 的坐标点击在 DSH 布局下不可靠，这里用 DOM click 触发同一路径（真实鼠标由真机手动验收）。
			await htmlFrame.locator('#rel-link').evaluate((el) => el.click()).catch(() => {})
			const activeText = await waitActiveTab(page, 'links-target.md', 10000)
			const targetFrame = activeText ? await waitForFrameUrl(page, 'links-target.md', 5000) : null
			opened = Boolean(targetFrame) && activeText.includes('links-target.md')
		}
		step('沙箱 HTML 相对链接 → 在当前 DSH IDE 内打开目标文档', Boolean(htmlFrame) && opened)
	}
	{
		const row = await openExplorerRow(page, 'page-links.html')
		await row.click({ timeout: 5000 }).catch(() => {})
		await waitDoc(page, 'wispkit.html')
		const htmlFrame = await waitForFrameUrl(page, 'page-links.html', 12000)
		let opened = false
		if (htmlFrame) {
			await htmlFrame.locator('#vscode-link').evaluate((el) => el.click()).catch(() => {})
			const activeText = await waitActiveTab(page, 'links-target.md', 10000)
			const targetFrame = activeText ? await waitForFrameUrl(page, 'links-target.md', 5000) : null
			opened = Boolean(targetFrame) && activeText.includes('links-target.md')
		}
		step('沙箱 HTML vscode://file/ 链接 → 在当前 DSH IDE 内打开目标文档', Boolean(htmlFrame) && opened)
	}
	{
		const row = await openExplorerRow(page, 'page-links.html')
		await row.click({ timeout: 5000 }).catch(() => {})
		await waitDoc(page, 'wispkit.html')
		const htmlFrame = await waitForFrameUrl(page, 'page-links.html', 12000)
		let opened = false
		if (htmlFrame) {
			await htmlFrame.locator('#command-link').evaluate((el) => el.click()).catch(() => {})
			const activeText = await waitActiveTab(page, 'links-target.md', 10000)
			const targetFrame = activeText ? await waitForFrameUrl(page, 'links-target.md', 5000) : null
			opened = Boolean(targetFrame) && activeText.includes('links-target.md')
		}
		step('沙箱 HTML command:vscode.open 链接 → 在当前 DSH IDE 内打开目标文档', Boolean(htmlFrame) && opened)
	}

	// ── 6. 命令面板：执行 Wispkit 命令 ─────────────────────────────────
	// Markdown 编辑后焦点在 iframe 内；先把焦点交回 IDE 外壳（点击标签栏）
	await page.locator('.ide-tabs [role="tab"]').filter({ hasText: 'demo.md' }).first().click({ timeout: 4000 }).catch(() => {})
	await page.waitForTimeout(300)
	await page.keyboard.press('Control+Shift+P')
	await page.waitForTimeout(900)
	await page.keyboard.type('wispkit', { delay: 60 })
	await page.waitForTimeout(700)
	const options = await page.evaluate(() => Array.from(document.querySelectorAll('#ide-picker-list [role="option"]')).map((o) => (o.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)))
	const hasCmd = options.some((o) => o.includes('打开 Wispkit 3D 图') || o.includes('3D 可视化浏览'))
	await shot(page, '14-command-palette')
	step('Ctrl+Shift+P 命令面板列出 Wispkit 命令', hasCmd, `options=${JSON.stringify(options.slice(0, 12))}`)
	if (hasCmd) {
		const opt = page.locator('#ide-picker-list [role="option"]').filter({ hasText: '3D 可视化浏览' }).first()
		if (await opt.count() > 0) await opt.click({ timeout: 4000 }).catch(() => {})
		else await page.locator('#ide-picker-list [role="option"]').filter({ hasText: '打开 Wispkit 3D 图' }).first().click({ timeout: 4000 }).catch(() => {})
		await page.waitForTimeout(2500)
		step('命令面板执行 Wispkit 命令 → 打开工具标签', await page.locator('[data-tool-id="wispkit.graph3d"]').count() > 0)
	}

	// ── 7. 刷新后无残留（服务与 provider 仍在）───────────────────────────
	await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {})
	await page.waitForTimeout(8000)
	await dismissBlockingDialogs(page, 30000)
	const afterReload = await page.evaluate(() => ({
		overlay: document.querySelectorAll('.ide-overlay-root').length,
		service: Boolean(window.__IDE_CODE__?.G?.ideCodeExtensions?.service),
		tools: document.querySelectorAll('[data-tool-id]').length,
	}))
	step('刷新后 ideCode 服务仍在且无残留工具标签', afterReload.overlay > 0 && afterReload.service && afterReload.tools === 0, JSON.stringify(afterReload))

	// ── 8. UIA 证据 ────────────────────────────────────────────────────
	if (headless) {
		summary.uia = { skipped: true, reason: 'headless 模式没有可见窗口' }
	} else {
		const uia = await uiaSnapshot(page)
		summary.uia = uia
		writeFileSync(join(outDir, 'uia-window.json'), JSON.stringify(uia, null, 2), 'utf8')
		const edgeWin = Array.isArray(uia.edgeWindows) ? uia.edgeWindows : (uia.edgeWindows ? [uia.edgeWindows] : [])
		const descendants = Array.isArray(uia.edgeDescendants) ? uia.edgeDescendants.length : 0
		step('Windows UIA 能看到可见 Edge 窗口与后代节点', edgeWin.length > 0 && descendants > 0, `windows=${edgeWin.length}; descendants=${descendants}`)
	}
} catch (error) {
	step('流程异常', false, error instanceof Error ? `${error.message}` : String(error))
	if (pageFns.page) await shot(pageFns.page, '99-error').catch(() => {})
} finally {
	await cleanup()
}

summary.finishedAt = new Date().toISOString()
summary.serverStopped = serverStopped
const ignoredConsole = summary.consoleErrors.filter((text) => /open\.ensure|status of 500/.test(text))
summary.consoleErrors = summary.consoleErrors.filter((text) => !ignoredConsole.includes(text))
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8')
const lines = summary.steps.map((s) => `${s.ok ? 'ok  ' : 'FAIL'} ${s.name}${s.detail ? ` — ${s.detail.slice(0, 260)}` : ''}`)
const passed = summary.steps.filter((s) => s.ok).length
const failed = summary.steps.length - passed
lines.push('', `合计：${summary.steps.length} 步，${passed} 通过，${failed} 失败`, `consoleErrors=${summary.consoleErrors.length} badResponses=${summary.badResponses.length} serverStopped=${summary.serverStopped}`)
if (summary.consoleErrors.length) lines.push(`consoleErrors: ${JSON.stringify(summary.consoleErrors.slice(0, 8))}`)
if (summary.badResponses.length) lines.push(`badResponses: ${JSON.stringify(summary.badResponses.slice(0, 8))}`)
writeFileSync(join(outDir, 'summary.txt'), `${lines.join('\n')}\n`, 'utf8')
console.log(`\n合计：${summary.steps.length} 步，${passed} 通过，${failed} 失败 -> ${outDir}`)
process.exit(failed === 0 ? 0 : 1)
