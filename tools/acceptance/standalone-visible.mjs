#!/usr/bin/env node
/**
 * Visible (non-headless) Edge acceptance for the standalone local Web/CLI host.
 *
 * Covers the interactions that tests/e2e/standalone.e2e.mjs (headless, 11 stages) does not:
 *   video metadata + HTTP Range 206, HTML normal path, XAML render/fallback, .lnk form save + .exe page,
 *   subtree rows / file action / disabled custom tools, storage devices + resource-tree UI round-trip,
 *   compare dual panes + /api/diff, auth rejections, and a real Windows UIA window check.
 *
 * Usage: node tools/acceptance/standalone-visible.mjs
 * Output: tests/artifacts/acceptance/real-host/standalone-visible/{summary.json,summary.txt,*.png,uia-window.json}
 */
import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const TOKEN = 'visible-accept-token';
const OUT = path.join(ROOT, 'tests', 'artifacts', 'acceptance', 'real-host', 'standalone-visible');
const BROWSER_PROFILE = path.join(os.tmpdir(), `wispkit-visible-edge-${process.pid}`);

const summary = [];
let browser;
let serverChild;
let demoDir;

function record(name, ok, detail, screenshot) {
	const entry = { name, ok: Boolean(ok), detail: detail === undefined ? '' : String(detail), screenshot: screenshot || null };
	summary.push(entry);
	console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${entry.detail ? ` — ${entry.detail}` : ''}`);
	return Boolean(ok);
}

function assert(condition, message) {
	if (!condition) {
		throw new Error(message);
	}
}

function runPowerShell(script) {
	const file = path.join(OUT, '.uia-tmp.ps1');
	fsSync.writeFileSync(file, `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`, 'utf8');
	const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 30000 });
	fsSync.rmSync(file, { force: true });
	if (result.status !== 0) {
		throw new Error(`PowerShell 失败 (${result.status}): ${result.stderr || result.stdout}`);
	}
	return result.stdout.trim();
}

function edgeUserAgentArgs() {
	return ['--no-first-run', '--no-default-browser-check'];
}

// ── fixtures ────────────────────────────────────────────────────────────────
async function makeFixtures() {
	// Keep the demo workspace inside the repo's ignored tests/artifacts tree: in this environment the
	// .NET XAML renderer is denied writes under %TEMP% (UnauthorizedAccessException) but can write here.
	const dir = path.join(OUT, `workdir-${process.pid}`);
	await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
	await fs.mkdir(path.join(dir, 'subdir'), { recursive: true });
	await fs.writeFile(path.join(dir, 'hello.md'), '# 可见验收标题\n\n这是**正文**，带一张相对图片。\n\n```mermaid\ngraph TD; A-->B;\n```\n\n![pic](pic.png)\n', 'utf8');
	await fs.writeFile(path.join(dir, 'note.txt'), 'hello visible\nline two\n', 'utf8');
	await fs.writeFile(path.join(dir, 'left.txt'), 'line one\nleft only\ncommon\n', 'utf8');
	await fs.writeFile(path.join(dir, 'right.txt'), 'line one\nright only\ncommon\n', 'utf8');
	await fs.writeFile(path.join(dir, 'subdir', 'inside.md'), '# inside\n', 'utf8');
	await fs.writeFile(path.join(dir, 'sample.html'), '<!DOCTYPE html><html><head><meta charset="utf-8"><title>HTML 源标题</title><link rel="stylesheet" href="sample.css"></head><body><h1 id="html-title">HTML 验收标题</h1><img id="rel-img" src="pic.png" alt="rel"><div id="script-effect">未执行</div><script>document.getElementById(\'script-effect\').textContent = \'内联脚本已执行\';</script></body></html>\n', 'utf8');
	await fs.writeFile(path.join(dir, 'sample.css'), '#html-title { color: rgb(4, 5, 6); }\n', 'utf8');
	const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
	await fs.writeFile(path.join(dir, 'pic.png'), png);

	// tiny real mp4 (prefer an existing fixture; fall back to an explicit failure later)
	const videoCandidates = [
		path.join(ROOT, 'tests', 'e2e', 'fixtures', 'sample.mp4'),
		path.join(ROOT, 'tests', 'artifacts', 'e2e-media', 'ws', 'sample.mp4'),
		path.join(ROOT, 'tests', 'artifacts', 'e2e-assoc', 'ws', 'sample.mp4'),
	];
	let videoSource = null;
	for (const candidate of videoCandidates) {
		if (fsSync.existsSync(candidate)) {
			videoSource = candidate;
			break;
		}
	}
	if (videoSource) {
		await fs.copyFile(videoSource, path.join(dir, 'sample.mp4'));
	}

	// XAML fixture (the renderer looks up tools/xaml-render relative to cwd = repo root)
	const xamlSource = path.join(ROOT, 'demo', 'R12-xaml', '01-minimal.xaml');
	if (fsSync.existsSync(xamlSource)) {
		await fs.copyFile(xamlSource, path.join(dir, 'sample.xaml'));
	}

	// .exe fixture (small PE file)
	const exeSource = 'C:\\Windows\\System32\\where.exe';
	if (fsSync.existsSync(exeSource)) {
		await fs.copyFile(exeSource, path.join(dir, 'sample.exe'));
	}

	// .lnk fixture targeting notepad, created through WScript.Shell
	const lnkPath = path.join(dir, 'sample.lnk');
	const lnkScript = `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${lnkPath.replaceAll("'", "''")}'); $s.TargetPath = 'C:\\Windows\\System32\\notepad.exe'; $s.Save()`;
	const lnkResult = spawnSync('powershell', ['-NoProfile', '-Command', lnkScript], { encoding: 'utf8' });
	if (lnkResult.status !== 0) {
		console.warn('创建 .lnk 夹具失败:', lnkResult.stderr);
	}

	return { dir, videoSource, xamlSource, exeSource };
}

// ── server ──────────────────────────────────────────────────────────────────
function startServer(root, portsToAvoid = new Set()) {
	return new Promise((resolve, reject) => {
		const args = ['out/wispkit.cjs', 'web', '--root', root, '--port', '0', '--token', TOKEN];
		const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		let settled = false;
		child.stdout.on('data', chunk => { stdout += String(chunk); });
		child.stderr.on('data', chunk => { stderr += String(chunk); });
		child.on('error', reject);
		const timer = setInterval(() => {
			const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/.exec(stdout);
			if (match && !settled) {
				const port = Number(new URL(match[0]).port);
				if (portsToAvoid.has(port)) {
					settled = true;
					clearInterval(timer);
					child.kill();
					resolve({ retry: true });
					return;
				}
				settled = true;
				clearInterval(timer);
				resolve({ child, url: match[0] });
			}
		}, 100);
		setTimeout(() => {
			if (!settled) {
				settled = true;
				clearInterval(timer);
				child.kill();
				reject(new Error(`服务未启动，stderr: ${stderr}`));
			}
		}, 10000);
	});
}

const BLOCKED_PORTS = new Set([6000, 6665, 6666, 6667, 6668, 6669, 10080]);
async function startServerOnSafePort(root) {
	for (let attempt = 0; attempt < 8; attempt++) {
		const started = await startServer(root, BLOCKED_PORTS);
		if (started.retry) {
			await new Promise(resolve => setTimeout(resolve, 100));
			continue;
		}
		return started;
	}
	throw new Error('连续 8 次分配到浏览器禁止访问的端口');
}

// ── page helpers ────────────────────────────────────────────────────────────
async function viewFrame(page, ready, timeout = 25000) {
	const started = Date.now();
	let lastError;
	while (Date.now() - started < timeout) {
		const candidates = page.frames().filter(candidate => candidate !== page.mainFrame() && /\/view\?/.test(candidate.url()));
		for (const frame of candidates) {
			try {
				if (await ready(frame)) {
					return frame;
				}
			} catch (error) {
				lastError = error;
			}
		}
		await page.waitForTimeout(200);
	}
	throw lastError || new Error('等待视图 iframe 超时');
}

async function viewFrameFor(page, filePart, ready, timeout = 25000) {
	return viewFrame(page, async frame => {
		let url = frame.url();
		try { url = decodeURIComponent(url); } catch { /* keep raw */ }
		if (!url.includes(filePart)) return false;
		return ready(frame);
	}, timeout);
}

async function clickTreeNode(page, name) {
	if ((await page.locator('#wk-panel-files.is-active').count()) === 0) {
		await page.locator('.wk-drawer-tab-main[data-tab-id="files"]').click();
		await page.waitForSelector('#wk-panel-files.is-active .wk-file-row', { timeout: 10000 });
	}
	const nodes = page.locator('#wk-panel-files .wk-file-name');
	const count = await nodes.count();
	for (let i = 0; i < count; i++) {
		const text = ((await nodes.nth(i).textContent()) || '').trim();
		if (text === name) {
			await nodes.nth(i).click();
			return;
		}
	}
	throw new Error(`文件树中找不到节点：${name}`);
}

async function clickCapability(page, label) {
	const buttons = page.locator('.wk-view-chip');
	const count = await buttons.count();
	for (let i = 0; i < count; i++) {
		const text = ((await buttons.nth(i).textContent()) || '').trim();
		if (text === label) {
			await buttons.nth(i).click();
			return;
		}
	}
	throw new Error(`能力切换中找不到按钮：${label}`);
}

async function shot(page, name) {
	const file = path.join(OUT, name);
	await page.screenshot({ path: file }).catch(() => {});
	return name;
}

async function step(name, fn) {
	try {
		const result = await fn();
		const ok = result && typeof result === 'object' && 'ok' in result ? result.ok : true;
		record(name, ok, result && result.detail !== undefined ? result.detail : '', result && result.screenshot);
		return result;
	} catch (error) {
		record(name, false, error && error.message ? error.message : String(error));
		return { ok: false };
	}
}

// ── main ────────────────────────────────────────────────────────────────────
async function run() {
	await fs.mkdir(OUT, { recursive: true });
	const fixtures = await makeFixtures();
	demoDir = fixtures.dir;
	console.log('样例目录:', demoDir);
	if (!fixtures.videoSource) {
		// Fall back to creating a tiny valid mp4 through ffmpeg is not guaranteed; use a minimal moov-less file? Keep explicit failure.
		console.warn('未找到 sample.mp4 夹具');
	}
	if (!fixtures.xamlSource) console.warn('未找到 01-minimal.xaml 夹具');
	if (!fixtures.exeSource) console.warn('未找到 where.exe 夹具');

	const started = await startServerOnSafePort(demoDir);
	serverChild = started.child;
	const url = started.url;
	const baseUrl = url.replace(/\/\?token=.*$/, '');
	console.log('服务 URL:', url);

	browser = await chromium.launch({
		executablePath: EDGE,
		headless: false,
		args: edgeUserAgentArgs(),
	});
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
	const page = await context.newPage();
	await page.route('**/favicon.ico', route => route.fulfill({ status: 204, body: '' }));

	const consoleErrors = [];
	const notFoundUrls = new Set();
	const fileResponses = [];
	page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
	page.on('pageerror', err => consoleErrors.push(String(err)));
	page.on('response', res => {
		if (res.status() === 404) notFoundUrls.add(res.url());
		if (res.url().includes('/file?')) {
			fileResponses.push({ url: res.url(), status: res.status(), contentRange: res.headers()['content-range'] || '' });
		}
	});

	try {
		await page.goto(url, { waitUntil: 'networkidle' });
		await page.waitForSelector('#wk-app', { timeout: 10000 });
		await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 10000 });

		// 1. 新工作台外壳 + Wispkit 资源管理器（自定义资源树 / 存储器）+ 文件标签真实渲染
		await step('shell 加载 + Wispkit 资源管理器（自定义资源树/存储器）+ 文件标签', async () => {
			const title = await page.title();
			assert(title.includes('Wispkit'), `标题不含 Wispkit: ${title}`);
			const tabLabels = await page.locator('.wk-drawer-tab-label').allInnerTexts();
			assert(tabLabels.includes('Wispkit 资源管理器') && tabLabels.includes('文件') && tabLabels.includes('对比') && tabLabels.includes('设置'), `外壳标签：${tabLabels.join(' / ')}`);
			const rmTabs = (await page.locator('.rm-tab').allInnerTexts()).join('|');
			assert(rmTabs.includes('自定义资源管理') && rmTabs.includes('存储器'), `资源管理器子标签：${rmTabs}`);
			const caps = await page.locator('.wk-view-chip').allTextContents();
			assert(caps.length >= 12, `能力视图按钮数量=${caps.length}`);
			const screenshot = await shot(page, '01-shell.png');
			await page.locator('.wk-drawer-tab-main[data-tab-id="files"]').click();
			await page.waitForSelector('#wk-panel-files.is-active .wk-file-row', { timeout: 10000 });
			const treeText = await page.textContent('#wk-files-list');
			assert(treeText.includes('sample.mp4'), '文件树缺少 sample.mp4');
			assert(treeText.includes('sample.lnk'), '文件树缺少 sample.lnk');
			assert(treeText.includes('subdir'), '文件树缺少 subdir');
			return { ok: true, detail: `title=${title}; tabs=${tabLabels.join(' / ')}; rmTabs=${rmTabs}; tree rows=${await page.locator('#wk-files-list .wk-file-row').count()}; capabilities=${caps.length}`, screenshot };
		});

		// 2. UIA window evidence (visible Edge window must be enumerable by Windows UI Automation)
		await step('Windows UIA 识别可见 Edge 窗口', async () => {
			const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
$all = @()
$matched = $null
foreach ($w in $wins) {
  $n = $w.Current.Name
  if (-not $n) { continue }
  $item = [pscustomobject]@{ name = $n; class = $w.Current.ClassName; type = $w.Current.ControlType.ProgrammaticName; pid = $w.Current.ProcessId }
  $all += $item
  if (($n -match 'Wispkit') -or (($w.Current.ClassName -match 'Chrome_WidgetWin') -and ($n -match 'Edge|Microsoft'))) {
    if (-not $matched) { $matched = $w }
  }
}
$desc = @()
if ($matched) {
  $children = $matched.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $limit = [Math]::Min($children.Count, 120)
  for ($i = 0; $i -lt $limit; $i++) {
    $c = $children.Item($i)
    if ($c.Current.Name) {
      $desc += [pscustomobject]@{ type = $c.Current.ControlType.ProgrammaticName; name = $c.Current.Name; class = $c.Current.ClassName }
    }
  }
}
[pscustomobject]@{ windows = $all; matchedTitle = $(if ($matched) { $matched.Current.Name } else { $null }); descendants = $desc } | ConvertTo-Json -Depth 5
`;
			const output = runPowerShell(ps);
			const parsed = JSON.parse(output);
			fsSync.writeFileSync(path.join(OUT, 'uia-window.json'), JSON.stringify(parsed, null, 2), 'utf8');
			assert(parsed.matchedTitle, 'UIA 未找到 Wispkit/Edge 窗口');
			return { ok: true, detail: `matchedTitle=${parsed.matchedTitle}; topWindows=${parsed.windows.length}; descendantsSampled=${parsed.descendants.length}`, screenshot: null };
		});

		// 2b. Markdown view: full height, Chinese UI, built-in Mermaid rendering
		await step('markdown 视图：高度铺满、中文界面、Mermaid 渲染为 SVG', async () => {
			await clickTreeNode(page, 'hello.md');
			const frame = await viewFrameFor(page, 'hello.md', async f => (await f.locator('#wispkit-content').count()) > 0);
			await frame.waitForFunction(() => document.querySelectorAll('#wispkit-content .mermaid svg').length >= 1, null, { timeout: 10000 }).catch(() => {});
			const data = await frame.evaluate(() => {
				let locale = '';
				try { locale = JSON.parse(document.getElementById('wispkit-i18n')?.dataset?.wispkit || '{}').locale || ''; } catch { locale = ''; }
				const shell = document.querySelector('.wispkit-shell');
				const r = shell ? shell.getBoundingClientRect() : null;
				return {
					lang: document.documentElement.lang,
					locale,
					mermaid: document.querySelectorAll('#wispkit-content .mermaid svg').length,
					height: r ? Math.round(r.height) : 0,
					toolbar: (document.querySelector('.wispkit-toolbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
				};
			});
			assert(data.lang === 'zh-cn' && data.locale === 'zh-cn', `语言异常 lang=${data.lang} locale=${data.locale}`);
			assert(data.toolbar.includes('编辑'), `工具栏未本地化: ${data.toolbar}`);
			assert(data.height > 500, `markdown 高度=${data.height}`);
			assert(data.mermaid >= 1, 'Mermaid 围栏未渲染为 SVG');
			const screenshot = await shot(page, '02c-markdown.png');
			return { ok: true, detail: `lang=${data.lang}; locale=${data.locale}; height=${data.height}; mermaidSvg=${data.mermaid}; toolbar=${data.toolbar}`, screenshot };
		});

		// 3. Video view: real metadata + Range 206
		await step('video 视图：loadedmetadata + Range 206', async () => {
			assert(fixtures.videoSource, '缺少 sample.mp4 夹具');
			await clickTreeNode(page, 'sample.mp4');
			const frame = await viewFrameFor(page, 'sample.mp4', async f => (await f.locator('#wispkit-video').count()) > 0);
			const info = await frame.evaluate(() => new Promise(resolve => {
				const v = document.getElementById('wispkit-video');
				const done = () => resolve({ readyState: v.readyState, videoWidth: v.videoWidth, videoHeight: v.videoHeight, duration: v.duration, currentSrc: v.currentSrc, error: v.error ? v.error.code : null });
				if (v.readyState >= 1 || v.error) return done();
				v.addEventListener('loadedmetadata', done, { once: true });
				v.addEventListener('error', done, { once: true });
				setTimeout(done, 9000);
			}));
			assert(info.error === null, `video.error=${info.error}`);
			assert(info.readyState >= 1, `readyState=${info.readyState}`);
			assert(info.videoWidth > 0, `videoWidth=${info.videoWidth}`);
			let rangeEvidence = fileResponses.find(r => r.url.toLowerCase().includes('sample.mp4') && r.status === 206);
			let rangeSource = 'response-listener';
			if (!rangeEvidence) {
				const explicit = await frame.evaluate(async () => {
					const src = document.getElementById('wispkit-video')?.getAttribute('src') || '';
					const res = await fetch(src, { headers: { Range: 'bytes=0-99' } });
					return { status: res.status, contentRange: res.headers.get('content-range') || '', length: (await res.arrayBuffer()).byteLength };
				});
				assert(explicit.status === 206, `显式 Range 请求状态=${explicit.status}`);
				rangeEvidence = { url: 'explicit', status: explicit.status, contentRange: explicit.contentRange };
				rangeSource = 'explicit-fetch';
			}
			const screenshot = await shot(page, '02-video.png');
			return {
				ok: true,
				detail: `readyState=${info.readyState}; ${info.videoWidth}x${info.videoHeight}; duration=${Number(info.duration).toFixed(2)}s; Range=${rangeEvidence.status} ${rangeEvidence.contentRange} (${rangeSource})`,
				screenshot,
			};
		});

		await step('video 视图：静音播放推进 currentTime', async () => {
			const frame = await viewFrameFor(page, 'sample.mp4', async f => (await f.locator('#wispkit-video').count()) > 0);
			const play = await frame.evaluate(async () => {
				const v = document.getElementById('wispkit-video');
				v.muted = true;
				try { await v.play(); } catch (error) { return { played: false, error: String(error) }; }
				await new Promise(resolve => setTimeout(resolve, 800));
				const out = { played: true, currentTime: v.currentTime, paused: v.paused, ended: v.ended };
				v.pause();
				return out;
			});
			assert(play.played, play.error || 'play() 被拒绝');
			assert(play.currentTime > 0 || play.ended, `currentTime=${play.currentTime}`);
			const screenshot = await shot(page, '02b-video-playing.png');
			return { ok: true, detail: `currentTime=${Number(play.currentTime).toFixed(2)}s paused=${play.paused} ended=${play.ended}`, screenshot };
		});

		// 4. HTML normal path (inline script + relative CSS/image must work)
		await step('html 视图：正文 + 内联脚本 + 相对资源真实执行', async () => {
			await clickTreeNode(page, 'sample.html');
			const frame = await viewFrameFor(page, 'sample.html', async f => (await f.locator('#html-title').count()) > 0);
			await frame.waitForFunction(() => {
				const img = document.getElementById('rel-img');
				const color = getComputedStyle(document.getElementById('html-title')).color;
				return img && img.complete && img.naturalWidth > 0 && color === 'rgb(4, 5, 6)';
			}, null, { timeout: 8000 }).catch(() => {});
			const data = await frame.evaluate(() => ({
				title: document.getElementById('html-title')?.textContent,
				effect: document.getElementById('script-effect')?.textContent,
				color: getComputedStyle(document.getElementById('html-title')).color,
				relImg: Boolean(document.getElementById('rel-img')?.naturalWidth > 0),
				base: document.querySelector('base')?.getAttribute('href') || '',
			}));
			assert(data.title === 'HTML 验收标题', `标题=${data.title}`);
			assert(data.effect === '内联脚本已执行', `脚本效果=${data.effect}`);
			assert(data.color === 'rgb(4, 5, 6)', `相对 CSS 未生效 color=${data.color} base=${data.base}`);
			assert(data.relImg, `相对图片未加载 base=${data.base}`);
			const screenshot = await shot(page, '03-html.png');
			return { ok: true, detail: `title=${data.title}; script-effect=${data.effect}; color=${data.color}; relImg=${data.relImg}; base=${data.base}`, screenshot };
		});

		// 5. XAML view: rendered PNG or documented source fallback
		await step('xaml 视图：PNG 渲染或源码降级', async () => {
			assert(fixtures.xamlSource, '缺少 XAML 夹具');
			await clickTreeNode(page, 'sample.xaml');
			const frame = await viewFrameFor(page, 'sample.xaml', async f => (await f.locator('.wispkit-xaml-shell').count()) > 0);
			let state = null;
			const startedAt = Date.now();
			while (Date.now() - startedAt < 45000) {
				state = await frame.evaluate(() => {
					const img = document.getElementById('wispkit-xaml-image');
					const error = document.getElementById('wispkit-xaml-error');
					const status = document.getElementById('wispkit-xaml-status')?.textContent || '';
					return {
						hasImage: Boolean(img),
						imageWidth: img ? img.naturalWidth : 0,
						imageSrc: img ? img.getAttribute('src') || '' : '',
						errorHidden: error ? error.hidden : true,
						errorText: error ? (error.textContent || '').trim().slice(0, 160) : '',
						status,
					};
				});
				if (state.hasImage && state.imageWidth > 0) break;
				if (!state.errorHidden && state.status.includes('渲染失败')) break;
				if (!state.hasImage && state.status) break;
				await page.waitForTimeout(500);
			}
			const rendered = state && state.hasImage && state.imageWidth > 0;
			const fallback = state && state.errorHidden === false;
			assert(rendered || fallback, `既无渲染 PNG 也无源码降级: ${JSON.stringify(state)}`);
			const screenshot = await shot(page, '04-xaml.png');
			return {
				ok: true,
				detail: rendered
					? `rendered PNG ${state.imageWidth}px; status=${state.status}`
					: `source fallback: status=${state.status}; error=${state.errorText}`,
				screenshot,
			};
		});

		// 6. .lnk binary property page: render form, save through the real form, verify on disk
		await step('.lnk 属性页：表单渲染', async () => {
			assert(fsSync.existsSync(path.join(demoDir, 'sample.lnk')), '缺少 sample.lnk 夹具');
			await clickTreeNode(page, 'sample.lnk');
			const frame = await viewFrameFor(page, 'sample.lnk', async f => (await f.locator('#wispkit-binary-form').count()) > 0);
			const data = await frame.evaluate(() => {
				const target = document.querySelector('#wispkit-binary-field-targetPath');
				return {
					kind: document.body.dataset.kind,
					subtitle: document.querySelector('.wispkit-binary-subtitle')?.textContent || '',
					fields: Array.from(document.querySelectorAll('#wispkit-binary-form input, #wispkit-binary-form textarea')).map(el => el.getAttribute('name')),
					targetValue: target ? target.value : '',
					hasSave: Boolean(document.getElementById('wispkit-binary-save')),
				};
			});
			assert(data.kind === 'lnk', `data-kind=${data.kind}`);
			assert(data.hasSave, '缺少保存按钮');
			assert(data.targetValue.toLowerCase().includes('notepad'), `targetPath=${data.targetValue}`);
			const screenshot = await shot(page, '05-lnk.png');
			return { ok: true, detail: `kind=lnk; target=${data.targetValue}; fields=${data.fields.join(',')}`, screenshot };
		});

		await step('.lnk 属性页：表单保存并落盘验证', async () => {
			const frame = await viewFrameFor(page, 'sample.lnk', async f => (await f.locator('#wispkit-binary-form').count()) > 0);
			let postCount = 0;
			const onRequest = req => { if (req.method() === 'POST' && req.url().includes('/api/message')) postCount++; };
			page.on('request', onRequest);
			await frame.fill('#wispkit-binary-field-targetPath', 'C:\\Windows\\System32\\calc.exe');
			await frame.click('#wispkit-binary-save');
			await frame.waitForFunction(() => (document.getElementById('wispkit-binary-status')?.textContent || '').includes('已保存'), null, { timeout: 5000 }).catch(() => {});
			page.off('request', onRequest);
			const status = await frame.evaluate(() => ({
				text: document.getElementById('wispkit-binary-status')?.textContent || '',
				level: document.getElementById('wispkit-binary-status')?.dataset.level || '',
			}));
			const screenshot = await shot(page, '06-lnk-saved.png');
			if (!status.text.includes('已保存')) {
				const html = await frame.content();
				const scriptAt = html.indexOf('/assets/binary.js');
				const bridgeAt = html.indexOf('window.acquireVsCodeApi');
				throw new Error(`表单点击保存后状态="${status.text}" (${status.level})，/api/message POST 次数=${postCount}；页面脚本顺序 /assets/binary.js@${scriptAt} vs bridge@${bridgeAt}（经典脚本先于注入桥执行，binary.js 内 vscode=undefined → 保存按钮无效）`);
			}
			const readBack = spawnSync('powershell', ['-NoProfile', '-Command', `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${path.join(demoDir, 'sample.lnk').replaceAll("'", "''")}'); $s.TargetPath`], { encoding: 'utf8' });
			const targetOnDisk = (readBack.stdout || '').trim();
			assert(readBack.status === 0, `读回 .lnk 失败: ${readBack.stderr}`);
			assert(targetOnDisk.toLowerCase().includes('calc'), `磁盘目标=${targetOnDisk}`);
			return { ok: true, detail: `status="${status.text}" (${status.level}); disk TargetPath=${targetOnDisk}`, screenshot };
		});

		await step('.lnk 保存后端 API（绕过前端桥）', async () => {
			const lnkPath = path.join(demoDir, 'sample.lnk');
			const res = await fetch(`${baseUrl}/api/message`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'x-wispkit-token': TOKEN },
				body: JSON.stringify({ type: 'wispkit.binary.save', path: lnkPath, fields: { targetPath: 'C:\\Windows\\System32\\notepad.exe', arguments: '', workingDirectory: '', description: '' } }),
			});
			const reply = await res.json();
			const readBack = spawnSync('powershell', ['-NoProfile', '-Command', `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${lnkPath.replaceAll("'", "''")}'); $s.TargetPath`], { encoding: 'utf8' });
			const targetOnDisk = (readBack.stdout || '').trim();
			assert(reply.type === 'wispkit.binary.status' && String(reply.text).includes('已保存'), `API 回复=${JSON.stringify(reply)}`);
			assert(targetOnDisk.toLowerCase().includes('notepad'), `磁盘目标=${targetOnDisk}`);
			return { ok: true, detail: `直接 POST /api/message 返回 "${reply.text}" (${reply.level})；磁盘 TargetPath=${targetOnDisk}` };
		});

		// 7. .exe property page
		await step('.exe 属性页：只读信息渲染', async () => {
			assert(fsSync.existsSync(path.join(demoDir, 'sample.exe')), '缺少 sample.exe 夹具');
			await clickTreeNode(page, 'sample.exe');
			const frame = await viewFrameFor(page, 'sample.exe', async f => (await f.locator('.wispkit-binary').count()) > 0);
			const data = await frame.evaluate(() => ({
				kind: document.body.dataset.kind,
				subtitle: document.querySelector('.wispkit-binary-subtitle')?.textContent || '',
				sections: document.querySelectorAll('.wispkit-binary-section').length,
				hasError: Boolean(document.getElementById('wispkit-binary-error')),
				hasEditForm: Boolean(document.getElementById('wispkit-binary-form')),
				textSample: (document.querySelector('.wispkit-binary-body')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140),
			}));
			assert(data.kind === 'pe', `data-kind=${data.kind}`);
			assert(!data.hasError, '页面出现解析错误');
			assert(!data.hasEditForm, 'exe 不应出现编辑表单');
			assert(data.sections > 0, `sections=${data.sections}`);
			const screenshot = await shot(page, '07-exe.png');
			return { ok: true, detail: `kind=pe; sections=${data.sections}; subtitle=${data.subtitle}; text=${data.textSample}`, screenshot };
		});

		// 8. Subtree view: real rows, selection, file action, disabled custom tools
		await step('子树视图：真实行 + 中文完整文件命令 + 无自定义工具入口', async () => {
			await clickCapability(page, '子树');
			const frame = await viewFrame(page, async f => {
				if ((await f.locator('.wispkit-subtree-shell').count()) === 0) return false;
				const n = await f.locator('#wispkit-subtree-rows .wispkit-subtree-row').count();
				return n > 0;
			});
			const data = await frame.evaluate(() => ({
				rows: Array.from(document.querySelectorAll('#wispkit-subtree-rows .wispkit-subtree-row')).map(row => (row.textContent || '').replace(/\s+/g, ' ').trim()),
				toolsHtml: document.getElementById('wispkit-subtree-tools')?.innerHTML || '',
				toolsChildren: document.getElementById('wispkit-subtree-tools')?.children.length ?? -1,
				commandsChildren: document.getElementById('wispkit-subtree-commands')?.children.length ?? -1,
				commandLabels: Array.from(document.querySelectorAll('#wispkit-subtree-commands button')).map(b => (b.textContent || '').trim()),
				toolButtons: Array.from(document.querySelectorAll('#wispkit-subtree-tools button')).length,
			}));
			assert(data.rows.length > 0, '子树行数为 0');
			assert(data.rows.some(row => row.includes('hello.md')), '子树行缺少 hello.md');
			assert(data.toolsChildren === 0 && data.toolButtons === 0, `工具区应有 0 个工具，实际 children=${data.toolsChildren} buttons=${data.toolButtons}`);
			assert(data.commandsChildren >= 1, `文件操作区应有文件命令，实际组=${data.commandsChildren}`);
			assert(data.commandLabels.includes('在 Wispkit 中打开') && data.commandLabels.includes('重命名') && data.commandLabels.includes('新建文件'), `文件命令缺失: ${JSON.stringify(data.commandLabels)}`);
			// real UI click on first row → selection highlight
			await frame.locator('#wispkit-subtree-rows .wispkit-subtree-row').first().click();
			await page.waitForTimeout(200);
			const selected = await frame.locator('#wispkit-subtree-rows .wispkit-subtree-row.is-selected').count();
			assert(selected >= 1, `点击行后无选中态 selected=${selected}`);
			const screenshot = await shot(page, '08-subtree.png');
			return { ok: true, detail: `rows=${data.rows.length}; selected=${selected}; tools=0; commandGroups=${data.commandsChildren}; commandButtons=${data.commandLabels.length}; first=${data.rows[0].slice(0, 60)}`, screenshot };
		});

		await step('子树视图：文件操作后真实 UI 刷新可见', async () => {
			const frame = await viewFrame(page, async f => (await f.locator('.wispkit-subtree-shell').count()) > 0);
			const before = await frame.locator('#wispkit-subtree-rows .wispkit-subtree-row').count();
			const created = await frame.evaluate(async root => {
				const res = await fetch('/api/message', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: [root], name: 'subtree-created.txt' }),
				});
				return res.json();
			}, demoDir);
			assert(created && created.message === '已新建文件', `newFile 返回=${JSON.stringify(created)}`);
			assert(fsSync.existsSync(path.join(demoDir, 'subtree-created.txt')), '磁盘未出现 subtree-created.txt');
			const renamed = await frame.evaluate(async root => {
				const res = await fetch('/api/message', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.rename', paths: [root + '\\\\subtree-created.txt'], name: 'subtree-renamed.txt' }),
				});
				return res.json();
			}, demoDir);
			assert(renamed && renamed.message === '已重命名', `rename 返回=${JSON.stringify(renamed)}`);
			assert(fsSync.existsSync(path.join(demoDir, 'subtree-renamed.txt')) && !fsSync.existsSync(path.join(demoDir, 'subtree-created.txt')), '磁盘重命名结果不符');
			// real UI click: toolbar refresh button
			await frame.click('#wispkit-subtree-refresh');
			await frame.waitForFunction(() => (document.getElementById('wispkit-subtree-rows')?.textContent || '').includes('subtree-renamed.txt'), null, { timeout: 10000 });
			const after = await frame.locator('#wispkit-subtree-rows .wispkit-subtree-row').count();
			const text = await frame.locator('#wispkit-subtree-rows').textContent();
			assert(after === before + 1, `刷新后行数应 ${before + 1}，实际 ${after}`);
			assert(text.includes('subtree-renamed.txt'), '刷新后的行文本不含 subtree-renamed.txt');
			const screenshot = await shot(page, '08b-subtree-refreshed.png');
			return { ok: true, detail: `newFile→rename 经 /api/message（独立端子树 UI 无文件操作按钮），点击刷新后 rows ${before}→${after} 且包含新文件` , screenshot };
		});

		await step('子树视图：自定义工具执行被拒绝', async () => {
			const frame = await viewFrame(page, async f => (await f.locator('.wispkit-subtree-shell').count()) > 0);
			const reply = await frame.evaluate(root => new Promise(resolve => {
				const onMessage = event => {
					if (event.data && event.data.type === 'wispkit.subtree.status') {
						window.removeEventListener('message', onMessage);
						resolve(event.data);
					}
				};
				window.addEventListener('message', onMessage);
				try {
					acquireVsCodeApi().postMessage({ type: 'wispkit.subtree.tool', index: 0, paths: [root] });
				} catch (error) {
					resolve({ message: `bridge error: ${String(error)}` });
				}
				setTimeout(() => resolve({ message: 'timeout' }), 6000);
			}), demoDir);
			await page.waitForTimeout(300);
			const statusText = await frame.evaluate(() => document.getElementById('wispkit-subtree-status')?.textContent || '');
			assert((reply.message || '').includes('独立 Web 不支持执行自定义工具'), `回复=${JSON.stringify(reply)}`);
			assert(statusText.includes('独立 Web 不支持执行自定义工具'), `状态栏=${statusText}`);
			return { ok: true, detail: `bridge 回复="${reply.message}"；状态栏同步显示="${statusText}"` };
		});

		// 9. Wispkit 资源管理器（存储器 + 自定义资源树）真实 UI
		await step('存储器标签：真实设备列表非空', async () => {
			await clickCapability(page, '存储器');
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-tab[data-rm-tab="storage"]', { timeout: 10000 });
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-storage-device', { timeout: 20000 });
			const data = await page.evaluate(() => ({
				devices: Array.from(document.querySelectorAll('#wk-panel-explorer .rm-storage-device .rm-device-name')).map(d => (d.textContent || '').trim()),
				devicesText: (document.querySelector('#wk-panel-explorer')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300),
				selected: document.querySelector('#wk-panel-explorer .rm-tab[aria-selected="true"]')?.getAttribute('data-rm-tab'),
			}));
			assert(data.selected === 'storage', `激活子标签=${data.selected}`);
			assert(data.devices.length > 0, `设备数为 0；text=${data.devicesText}`);
			const screenshot = await shot(page, '09-storage.png');
			return { ok: true, detail: `devices=${data.devices.length} [${data.devices.join(' | ')}]; devicesText=${data.devicesText}`, screenshot };
		});

		await step('存储器标签：挂载点/信息子行与根外禁用说明', async () => {
			const data = await page.evaluate(() => ({
				devices: document.querySelectorAll('#wk-panel-explorer .rm-storage-device').length,
				mounts: document.querySelectorAll('#wk-panel-explorer .rm-storage-mount').length,
				infos: document.querySelectorAll('#wk-panel-explorer .rm-storage-info').length,
				disabled: document.querySelectorAll('#wk-panel-explorer .rm-mount-btn:disabled').length,
			}));
			if (!(data.mounts + data.infos > 0)) {
				throw new Error(`设备 ${data.devices} 个，但挂载/信息子行 mounts=${data.mounts} infos=${data.infos}`);
			}
			assert(data.disabled > 0, '允许根外挂载点按钮未禁用');
			return { ok: true, detail: `mounts=${data.mounts}; infos=${data.infos}; disabled=${data.disabled}` };
		});

		await step('资源树 UI：新建虚拟组再删除（真实按钮点击）', async () => {
			await page.locator('#wk-panel-explorer .rm-tab[data-rm-tab="resources"]').click();
			await page.waitForSelector('#wk-panel-explorer [data-rm-action="new-group"]', { timeout: 8000 });
			await page.locator('#wk-panel-explorer [data-rm-action="new-group"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal input[name="name"]').fill('验收组');
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('#wk-panel-explorer .rm-node-name')).some(el => el.textContent === '验收组'), null, { timeout: 8000 });
			const added = await page.locator('#wk-panel-explorer .rm-node-row').count();
			const node = page.locator('#wk-panel-explorer .rm-node-row', { hasText: '验收组' }).first();
			await node.locator('.rm-node-more').click();
			await page.waitForSelector('.rm-menu', { timeout: 5000 });
			await page.locator('.rm-menu-item[data-rm-menu-action="delete"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => !Array.from(document.querySelectorAll('#wk-panel-explorer .rm-node-name')).some(el => el.textContent === '验收组'), null, { timeout: 8000 });
			const after = await page.locator('#wk-panel-explorer .rm-node-row').count();
			const screenshot = await shot(page, '09b-storage-after-tree.png');
			assert(after === added - 1, `删除后节点数应 ${added - 1}，实际 ${after}`);
			return { ok: true, detail: `点击新建后 nodes=${added}，点击删除后 nodes=${after}（验收组已从 UI 移除）`, screenshot };
		});

		// 10. Compare view: dual panes + go navigation + /api/diff
		await step('对比视图：双栏真实渲染', async () => {
			await clickCapability(page, '对比');
			const frame = await viewFrame(page, async f => {
				if ((await f.locator('#wispkit-compare-main').count()) === 0) return false;
				return (await f.locator('#wispkit-compare-rows-left .wispkit-subtree-row').count()) > 0;
			}, 25000);
			const data = await frame.evaluate(() => ({
				panes: document.querySelectorAll('.wispkit-compare-pane').length,
				leftRows: document.querySelectorAll('#wispkit-compare-rows-left .wispkit-subtree-row').length,
				rightRows: document.querySelectorAll('#wispkit-compare-rows-right .wispkit-subtree-row').length,
				leftText: (document.getElementById('wispkit-compare-rows-left')?.textContent || '').slice(0, 120),
				rightInput: document.getElementById('wispkit-compare-input-right')?.value || '',
			}));
			assert(data.panes === 2, `pane 数=${data.panes}`);
			assert(data.leftRows > 0 && data.leftText.includes('hello.md'), `左栏行=${data.leftRows} text=${data.leftText}`);
			assert(data.rightRows > 0, `右栏行=${data.rightRows}（右栏根应为允许根 realRoot）`);
			assert(path.resolve(data.rightInput).toLowerCase() === path.resolve(demoDir).toLowerCase(), `右栏根=${data.rightInput}，期望允许根=${demoDir}`);
			const screenshot = await shot(page, '10-compare.png');
			return { ok: true, detail: `panes=${data.panes}; leftRows=${data.leftRows}; rightRows=${data.rightRows}; rightInput=${data.rightInput}`, screenshot };
		});

		await step('对比视图：输入路径点击跳转', async () => {
			const frame = await viewFrame(page, async f => (await f.locator('#wispkit-compare-main').count()) > 0);
			const responsePromise = page.waitForResponse(res => res.url().includes('/api/message') && res.request().method() === 'POST', { timeout: 6000 }).catch(() => null);
			await frame.fill('#wispkit-compare-input-left', path.join(demoDir, 'subdir'));
			await frame.click('#wispkit-compare-go-left');
			const response = await responsePromise;
			const reply = response ? await response.json().catch(() => null) : null;
			await frame.waitForFunction(() => (document.getElementById('wispkit-compare-rows-left')?.textContent || '').includes('inside.md'), null, { timeout: 4000 }).catch(() => {});
			const after = await frame.evaluate(() => ({
				text: (document.getElementById('wispkit-compare-rows-left')?.textContent || '').slice(0, 160),
				status: document.getElementById('wispkit-compare-status-left')?.textContent || '',
				input: document.getElementById('wispkit-compare-input-left')?.value || '',
			}));
			const screenshot = await shot(page, '10b-compare-navigated.png');
			if (!after.text.includes('inside.md')) {
				throw new Error(`点击跳转未生效：/api/message 回复=${JSON.stringify(reply)}；左栏文本="${after.text}"；状态="${after.status}"；输入框="${after.input}"`);
			}
			return { ok: true, detail: '点击跳转后左栏显示 subdir/inside.md', screenshot };
		});

		await step('对比 API：/api/diff 返回 unified diff', async () => {
			const frame = await viewFrame(page, async f => (await f.locator('#wispkit-compare-main').count()) > 0);
			const diff = await frame.evaluate(async ({ left, right }) => {
				const res = await fetch('/api/diff?left=' + encodeURIComponent(left) + '&right=' + encodeURIComponent(right));
				return { status: res.status, json: await res.json() };
			}, { left: path.join(demoDir, 'left.txt'), right: path.join(demoDir, 'right.txt') });
			assert(diff.status === 200, `status=${diff.status}`);
			const patch = diff.json.diff || '';
			assert(patch.includes('---') && patch.includes('+++'), 'diff 缺少头');
			assert(patch.includes('-left only') && patch.includes('+right only'), `diff 内容不含预期差异: ${patch.slice(0, 200)}`);
			fsSync.writeFileSync(path.join(OUT, 'api-diff.json'), JSON.stringify(diff.json, null, 2), 'utf8');
			return { ok: true, detail: `HTTP 200；包含 -left only / +right only；长度=${patch.length}` };
		});

		// 11. Auth rejections (Node fetch, no browser cookie)
		await step('鉴权：无 token 被拒', async () => {
			const shellRes = await fetch(`${baseUrl}/`);
			const treeRes = await fetch(`${baseUrl}/api/tree?path=${encodeURIComponent(demoDir)}`);
			const badToken = await fetch(`${baseUrl}/?token=wrong-token`);
			const body = await shellRes.text();
			assert([401, 403].includes(shellRes.status), `无 token shell status=${shellRes.status}`);
			assert([401, 403].includes(treeRes.status), `无 token tree status=${treeRes.status}`);
			assert([401, 403].includes(badToken.status), `错 token status=${badToken.status}`);
			return { ok: true, detail: `shell=${shellRes.status}; /api/tree=${treeRes.status}; wrong token=${badToken.status}; body=${body.slice(0, 80)}` };
		});

		await step('鉴权：跨 Origin POST 被拒', async () => {
			const res = await fetch(`${baseUrl}/api/message`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'x-wispkit-token': TOKEN, Origin: 'http://evil.example' },
				body: JSON.stringify({ type: 'wispkit.noop' }),
			});
			const body = await res.text();
			assert([401, 403].includes(res.status), `status=${res.status}`);
			assert(body.includes('Origin') || body.includes('跨站') || body.includes('token'), `body=${body}`);
			const crossSite = await fetch(`${baseUrl}/api/message`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'x-wispkit-token': TOKEN, 'Sec-Fetch-Site': 'cross-site' },
				body: JSON.stringify({ type: 'wispkit.noop' }),
			});
			assert([401, 403].includes(crossSite.status), `cross-site status=${crossSite.status}`);
			return { ok: true, detail: `Origin=evil.example → ${res.status} (${body.slice(0, 80)}); Sec-Fetch-Site: cross-site → ${crossSite.status}` };
		});

		// 12. Console / 404 hygiene
		await step('控制台与 404 卫生', async () => {
			const nonFavicon = consoleErrors.filter(error => !error.includes('favicon'));
			const urls = Array.from(notFoundUrls);
			assert(nonFavicon.length === 0, `控制台错误: ${nonFavicon.slice(0, 3).join(' | ')}`);
			assert(urls.length === 0, `404 URLs: ${urls.join(' | ')}`);
			return { ok: true, detail: `nonFaviconConsoleErrors=0; 404=0` };
		});
	} finally {
		if (browser) {
			await browser.close().catch(() => {});
		}
		if (serverChild) {
			serverChild.kill('SIGTERM');
			await new Promise(resolve => setTimeout(resolve, 500));
		}
		await fs.rm(demoDir, { recursive: true, force: true }).catch(() => {});
		await fs.rm(BROWSER_PROFILE, { recursive: true, force: true }).catch(() => {});
	}
}

run()
	.catch(error => {
		record('fatal', false, error && error.stack ? error.stack : String(error));
	})
	.finally(async () => {
		const passed = summary.filter(item => item.ok).length;
		const failed = summary.length - passed;
		await fs.mkdir(OUT, { recursive: true }).catch(() => {});
		await fs.writeFile(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8').catch(() => {});
		const text = [
			`standalone visible Edge acceptance — ${passed} passed, ${failed} failed`,
			...summary.map(item => `${item.ok ? 'ok  ' : 'FAIL'} ${item.name}${item.detail ? ` — ${item.detail}` : ''}${item.screenshot ? ` [${item.screenshot}]` : ''}`),
		].join('\n');
		await fs.writeFile(path.join(OUT, 'summary.txt'), `${text}\n`, 'utf8').catch(() => {});
		console.log(`\n${passed} passed, ${failed} failed → ${OUT}`);
		process.exit(failed === 0 ? 0 : 1);
	});
