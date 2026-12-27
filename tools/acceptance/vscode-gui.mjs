#!/usr/bin/env node
/**
 * Real VS Code GUI acceptance runner (Windows):
 *   - installs dist/wispkit-0.2.20.vsix + a tiny driver extension into an isolated
 *     --user-data-dir / --extensions-dir;
 *   - launches the real VS Code GUI with a Chromium debugging endpoint and
 *     --force-renderer-accessibility;
 *   - captures screenshots + DOM/frame state over CDP at each step reported by the
 *     driver extension (views, 9 custom editors, subtree, readonly);
 *   - captures Windows UI Automation tree snapshots while the window is visible;
 *   - relaunches the same isolated profile for phase 2: a native vscode.open of a
 *     *.txt must be intercepted by wispkit.text after the readonly toggle reload.
 *
 * Usage: node tools/acceptance/vscode-gui.mjs [--edition 151|137|171|all]
 * Artifacts: tests/artifacts/acceptance/real-host/vscode-<edition>/
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const vsixPath = join(root, 'dist', 'wispkit-0.2.20.vsix');
const probeDir = join(root, 'tools', 'acceptance', 'vscode-probe');
const vsceCli = join(root, 'node_modules', '@vscode', 'vsce', 'vsce');

function edition(label, envName, defaultCode = '') {
	const code = process.env[envName] || defaultCode;
	return { label, code, cli: code ? join(dirname(code), 'bin', 'code.cmd') : '' };
}
const EDITIONS = {
	151: edition('1.151.1', 'WISPKIT_VSCODE_151', 'C:/Program Files/Microsoft VS Code/Code.exe'),
	137: edition('1.137.0', 'WISPKIT_VSCODE_137'),
	171: edition('1.71.2', 'WISPKIT_VSCODE_171'),
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const argValue = (flag, fallback) => {
	const index = process.argv.indexOf(flag);
	return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};

function freePort() {
	return new Promise((resolvePort, reject) => {
		const server = net.createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			server.close(() => resolvePort(port));
		});
	});
}

function prepareWorkspace(ws) {
	mkdirSync(ws, { recursive: true });
	writeFileSync(join(ws, 'sample.md'), '# Wispkit 验收\n\n这是一段**正文**。\n\n```mermaid\ngraph TD; A-->B;\n```\n\n![pic](sample.png)\n', 'utf8');
	cpSync(join(root, 'demo', 'assets', 'images', 'checker-64x64.png'), join(ws, 'sample.png'));
	writeFileSync(join(ws, 'sample.mmd'), 'graph TD; A-->B; B-->C;', 'utf8');
	writeFileSync(join(ws, 'sample.html'), '<!doctype html><html><body><h1 id="h">Wispkit HTML 验收</h1><p>hello html</p></body></html>', 'utf8');
	const xaml = [join(root, 'tools', 'xaml-render', 'samples', 'minimal-window.xaml'), join(root, 'demo', 'R12-xaml', '01-minimal.xaml')].find(p => existsSync(p));
	if (xaml) cpSync(xaml, join(ws, 'sample.xaml'));
	writeFileSync(join(ws, 'sample.txt'), 'hello readonly\nsecond line\n', 'utf8');
	const mp4 = [join(root, 'tests', 'e2e', 'fixtures', 'sample.mp4'), join(root, 'tests', 'artifacts', 'e2e-media', 'ws', 'sample.mp4')].find(p => existsSync(p));
	if (mp4) cpSync(mp4, join(ws, 'sample.mp4'));
	if (existsSync('C:/Windows/System32/where.exe')) cpSync('C:/Windows/System32/where.exe', join(ws, 'sample.exe'));
	const lnk = join(ws, 'sample.lnk');
	const ps = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replaceAll("'", "''")}');$s.TargetPath='C:\\Windows\\System32\\notepad.exe';$s.Description='Wispkit acceptance';$s.Save()`;
	spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 20000, windowsHide: true });
}

function runUia(titleLike, outFile) {
	if (existsSync(outFile)) rmSync(outFile, { force: true });
	const script = join(root, 'tools', 'acceptance', 'uia-windows.ps1');
	const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-TitleLike', titleLike, '-Out', outFile], { encoding: 'utf8', timeout: 60000, windowsHide: true });
	const data = readJson(outFile);
	const list = Array.isArray(data) ? data : data ? [data] : [];
	return {
		exit: result.status,
		windows: list.map(w => ({
			name: w.name, className: w.className, pid: w.pid, rect: w.rect, totalDescendants: w.totalDescendants,
			elements: (w.elements || []).filter(e => ['Tab', 'TabItem', 'TreeItem', 'ListItem', 'Text', 'Button', 'Edit', 'MenuItem'].includes(e.type)).slice(0, 60),
		})),
	};
}

function summarizeFrame(result) {
	if (!result) return null;
	const m = result.markers || {};
	const active = [];
	if (m.image?.found) active.push(`image(naturalWidth=${m.image.naturalWidth})`);
	if (m.canvases) active.push(`canvas=${m.canvases}`);
	if (m.graph3d) active.push('graph3d');
	if (m.readonly) active.push('readonly');
	if (m.subtree) active.push('subtree');
	if (m.video?.found) active.push(`video(readyState=${m.video.readyState},w=${m.video.width})`);
	if (m.selftest?.available) active.push(`selftest(nodes=${m.selftest.totalNodes})`);
	return active.join(',');
}

function mainDom() {
	const txt = el => (el?.innerText || el?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 200);
	return {
		title: document.title,
		activeTab: txt(document.querySelector('.tab.active')),
		tabs: Array.from(document.querySelectorAll('.tab')).map(txt).filter(Boolean).slice(0, 20),
		activityBar: Array.from(document.querySelectorAll('.activitybar .action-item')).map(a => a.getAttribute('aria-label') || a.getAttribute('title') || '').filter(Boolean),
		rows: Array.from(document.querySelectorAll('.monaco-list-row')).map(txt).filter(Boolean).slice(0, 40),
		notifications: Array.from(document.querySelectorAll('.notification-toast, .notifications-toasts .notification-list-item')).map(txt).slice(0, 5),
	};
}

// Minimal raw CDP client for older Electron builds whose CDP cannot be driven by
// Playwright connectOverCDP (VS Code 1.71 / Electron 17 rejects setDownloadBehavior).
function rawConnect(wsUrl) {
	return new Promise((resolveConnect, rejectConnect) => {
		const socket = new WebSocket(wsUrl);
		let nextId = 0;
		const pending = new Map();
		socket.addEventListener('message', event => {
			const message = JSON.parse(String(event.data));
			if (message.id && pending.has(message.id)) {
				const { resolve, reject } = pending.get(message.id);
				pending.delete(message.id);
				if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)));
				else resolve(message.result);
			}
		});
		socket.addEventListener('open', () => resolveConnect({
			send(method, params = {}) {
				return new Promise((resolve, reject) => {
					const id = ++nextId;
					pending.set(id, { resolve, reject });
					socket.send(JSON.stringify({ id, method, params }));
				});
			},
			close() { try { socket.close(); } catch { /* ignore */ } },
		}));
		socket.addEventListener('error', () => rejectConnect(new Error('raw CDP websocket error')));
	});
}

async function inspect(page) {
	const main = await page.evaluate(mainDom).catch(e => ({ error: String(e) }));

	const frames = [];
	for (const frame of page.frames()) {
		if (frame === page.mainFrame()) continue;
		const result = await frame.evaluate(() => {
			const q = s => document.querySelector(s);
			const video = q('video');
			const img = q('#wispkit-image');
			const selftest = window.__wispkitGraph3dSelftest;
			return {
				title: document.title,
				bodyText: (document.body?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 160),
				markers: {
					image: img ? { found: true, naturalWidth: img.naturalWidth, complete: img.complete } : null,
					canvases: document.querySelectorAll('canvas').length,
					graph3d: Boolean(q('.wispkit-3d-app')),
					readonly: Boolean(q('.wispkit-readonly-text')),
					subtree: Boolean(q('.wispkit-subtree-shell')),
					video: video ? { found: true, readyState: video.readyState, width: video.videoWidth } : null,
					selftest: selftest ? { available: selftest.available, totalNodes: selftest.totalNodes } : null,
				},
			};
		}).catch(e => ({ error: String(e).slice(0, 120) }));
		frames.push({ url: frame.url().slice(0, 90), summary: summarizeFrame(result), bodyText: result.bodyText, error: result.error });
	}
	return { main, frames };
}

async function launchInstance(ctx, phase, shotSeq) {
	const { edition, key, ws, udDir, extDir, outDir } = ctx;
	const port = await freePort();
	const stdoutLog = join(outDir, `code-${phase}-stdout.log`);
	const stderrLog = join(outDir, `code-${phase}-stderr.log`);
	const probeOut = join(outDir, phase === 2 ? 'probe-result-phase2.json' : 'probe-result.json');
	const probeProgress = join(outDir, phase === 2 ? 'probe-progress-phase2.json' : 'probe-progress.json');
	for (const f of [probeOut, probeProgress]) if (existsSync(f)) rmSync(f, { force: true });
	const args = [
		ws,
		'--user-data-dir', udDir,
		'--extensions-dir', extDir,
		'--remote-debugging-port', String(port),
		'--force-renderer-accessibility',
		'--disable-workspace-trust',
		'--skip-welcome',
		'--skip-release-notes',
		'--new-window',
	];
	const child = spawn(edition.code, args, {
		env: {
			...process.env,
			WISPKIT_PROBE_OUT: probeOut,
			WISPKIT_PROBE_PROGRESS: probeProgress,
			WISPKIT_PROBE_WS: ws,
			WISPKIT_PROBE_PHASE: String(phase),
			WISPKIT_PROBE_DWELL: '3000',
		},
		stdio: ['ignore', openSync(stdoutLog, 'w'), openSync(stderrLog, 'w')],
		windowsHide: false,
	});
	const collected = { phase, pid: child.pid, timeline: [], uia: {}, probe: null, error: null };
	let browser = null;
	let raw = null;
	try {
		let cdpEndpoint = null;
		for (let i = 0; i < 200; i++) {
			if (child.exitCode !== null) break;
			const errText = existsSync(stderrLog) ? readFileSync(stderrLog, 'utf8') : '';
			const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(errText);
			if (match) { cdpEndpoint = match[1]; break; }
			await sleep(500);
		}
		if (!cdpEndpoint) throw new Error(`CDP 端点未就绪（exit=${child.exitCode}）`);
		collected.cdp = cdpEndpoint.replace(/\/devtools\/browser\/.*$/, '');
		let page = null;
		try {
			browser = await chromium.connectOverCDP(cdpEndpoint);
			for (let i = 0; i < 80 && !page; i++) {
				const pages = browser.contexts().flatMap(c => c.pages());
				page = pages.find(p => /workbench/.test(p.url())) || pages[0] || null;
				if (!page) await sleep(500);
			}
			if (!page) throw new Error('CDP 未找到 workbench 页面');
			collected.pageUrl = page.url().slice(0, 140);
		} catch (connectError) {
			// Older Electron/CDP (VS Code 1.71): fall back to a minimal raw CDP client.
			console.log(`  raw CDP mode: ${String(connectError.message).split('\n')[0]}`);
			if (browser) await browser.close().catch(() => {});
			browser = null;
			const port = new URL(cdpEndpoint.replace(/^ws:/, 'http:')).port;
			let target = null;
			for (let i = 0; i < 120 && !target; i++) {
				try {
					const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
					target = list.find(t => /workbench/.test(t.url || '')) || list.find(t => t.type === 'page') || null;
				} catch { /* not ready */ }
				if (!target) await sleep(500);
			}
			if (!target) throw new Error('raw CDP 未找到 workbench 页面');
			collected.pageUrl = String(target.url || '').slice(0, 140);
			raw = await rawConnect(target.webSocketDebuggerUrl);
			try { await raw.send('Runtime.enable'); } catch { /* ignore */ }
			collected.rawCdp = true;
		}

		let lastKey = '';
		const started = Date.now();
		while (Date.now() - started < 300000) {
			const prog = readJson(probeProgress);
			if (prog) {
				const stepKey = `${prog.state}|${prog.viewType || ''}|${prog.file || ''}`;
				const wanted = prog.state === 'views-ready' || prog.state === 'opened';
				if (wanted && stepKey !== lastKey) {
					lastKey = stepKey;
					await sleep(1200);
					shotSeq.n++;
					const slug = `p${phase}-${String(shotSeq.n).padStart(2, '0')}-${prog.state}-${(prog.viewType || 'views').replace(/[^a-z0-9.]+/gi, '_')}`;
					let dom = { main: {}, frames: [] };
					let shotOk = false;
					const png = join(outDir, `${slug}.png`);
					if (raw) {
						const shot = await raw.send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
						if (shot?.data) {
							writeFileSync(png, Buffer.from(shot.data, 'base64'));
							shotOk = existsSync(png);
						}
						const evaluated = await raw.send('Runtime.evaluate', { expression: `(${mainDom.toString()})()`, returnByValue: true }).catch(e => ({ error: String(e) }));
						dom = { main: evaluated?.result?.value || {}, frames: [] };
					} else {
						await page.screenshot({ path: png, timeout: 15000 }).then(() => { shotOk = existsSync(png); }).catch(() => {});
						dom = await inspect(page).catch(e => ({ error: String(e) }));
					}
					collected.timeline.push({ step: shotSeq.n, state: prog.state, viewType: prog.viewType || null, file: prog.file || null, reportedTab: prog.tab || null, screenshot: shotOk ? `${slug}.png` : null, screenshotOk: shotOk, dom });
					console.log(`  shot ${shotSeq.n}: [p${phase}] ${prog.state} ${prog.viewType || ''} → ${shotOk ? `${slug}.png` : 'SCREENSHOT FAILED'} | active="${dom.main?.activeTab || ''}" frames=${(dom.frames || []).map(f => `${f.summary || f.bodyText}`).filter(Boolean).join(' ; ').slice(0, 120)}`);
					if (phase === 1 && prog.state === 'views-ready' && !collected.uia.views) {
						collected.uia.views = runUia(`wispkit-accept-ws-${key}`, join(outDir, 'uia-views.json'));
						console.log(`  UIA(views): windows=${collected.uia.views.windows.length} elements=${collected.uia.views.windows.map(w => w.elements.length).join(',')}`);
					}
					if (phase === 1 && prog.state === 'opened' && prog.viewType === 'wispkit.markdown' && !collected.uia.markdown) {
						collected.uia.markdown = runUia(`wispkit-accept-ws-${key}`, join(outDir, 'uia-markdown.json'));
						console.log(`  UIA(markdown): windows=${collected.uia.markdown.windows.length}`);
					}
					if (phase === 2 && prog.state === 'opened' && !collected.uia.readonly) {
						collected.uia.readonly = runUia(`wispkit-accept-ws-${key}`, join(outDir, 'uia-readonly-intercept.json'));
						console.log(`  UIA(readonly): windows=${collected.uia.readonly.windows.length}`);
					}
				}
				if (prog.state === 'done') { await sleep(1000); break; }
			}
			if (child.exitCode !== null) break;
			await sleep(250);
		}
		await sleep(1200);
		collected.probe = readJson(probeOut);
		if (!collected.probe) collected.error = `probe-result 未生成（exit=${child.exitCode}）`;
	} catch (error) {
		collected.error = String(error && error.stack || error);
		console.log(`  ERROR p${phase}: ${collected.error.split('\n')[0]}`);
	} finally {
		if (raw) raw.close();
		if (browser) await browser.close().catch(() => {});
		try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8', timeout: 20000, windowsHide: true }); } catch { /* ignore */ }
		await sleep(800);
	}
	return collected;
}

async function runEdition(key) {
	const edition = EDITIONS[key];
	if (!edition || !existsSync(edition.code)) {
		console.log(`SKIP ${key}: ${edition ? edition.code : 'unknown edition'} 不存在`);
		return { key, skipped: true };
	}
	const tag = `${key}-${edition.label}`;
	const outDir = join(root, 'tests', 'artifacts', 'acceptance', 'real-host', `vscode-${tag}`);
	mkdirSync(outDir, { recursive: true });
	// Evidence directories are rebuilt on each run so stale screenshots/UIA dumps never linger.
	for (const name of readdirSync(outDir)) rmSync(join(outDir, name), { recursive: true, force: true });
	const tmpDir = join(os.tmpdir(), `wispkit-vscode-${key}-${Date.now()}`);
	const ws = join(tmpDir, `wispkit-accept-ws-${key}`);
	const udDir = join(tmpDir, 'user-data');
	const extDir = join(tmpDir, 'extensions');
	mkdirSync(extDir, { recursive: true });
	prepareWorkspace(ws);
	console.log(`\n=== VS Code ${edition.label} → ${outDir}`);
	const report = { edition: edition.label, key, steps: [], timeline: [], uia: {}, instances: [], note: '', error: null };
	const ctx = { edition, key, ws, udDir, extDir, outDir };
	const shotSeq = { n: 0 };
	try {
		const probeVsix = join(tmpDir, 'wispkit-probe.vsix');
		const pack = spawnSync(process.execPath, [vsceCli, 'package', '--no-dependencies', '--out', probeVsix], { cwd: probeDir, encoding: 'utf8', timeout: 60000 });
		if (pack.status !== 0) throw new Error(`probe package failed: ${pack.stdout}\n${pack.stderr}`);
		const quote = value => (/\s/.test(value) ? `"${value}"` : value);
		for (const [name, file] of [['wispkit', vsixPath], ['probe', probeVsix]]) {
			const command = [edition.cli, '--install-extension', file, '--extensions-dir', extDir, '--user-data-dir', udDir, '--force'].map(quote).join(' ');
			const install = spawnSync(command, { encoding: 'utf8', timeout: 180000, shell: true, windowsHide: true });
			const output = `${install.stdout || ''}${install.stderr || ''}`;
			report.steps.push({ name: `install:${name}`, ok: install.status === 0 && /successfully installed|已成功安装/i.test(output), detail: output.trim().slice(-200) });
		}

		for (const phase of [1, 2]) {
			const inst = await launchInstance(ctx, phase, shotSeq);
			report.instances.push({ phase, pid: inst.pid, cdp: inst.cdp, error: inst.error });
			report.timeline.push(...inst.timeline);
			Object.assign(report.uia, inst.uia);
			if (inst.probe) {
				for (const step of inst.probe.steps || []) {
					report.steps.push({ name: `p${phase}:${step.name}`, ok: Boolean(step.ok), detail: typeof step.detail === 'string' ? step.detail.slice(0, 220) : step.detail });
				}
			} else if (inst.error) {
				report.steps.push({ name: `p${phase}:probe`, ok: false, detail: inst.error.split('\n')[0] });
			}
			if (phase === 1) {
				const associations = (inst.probe?.steps || []).find(s => s.name === 'readonly.associations');
				if (!associations?.ok) {
					report.note = 'phase 1 未写入只读关联，跳过 phase 2 重载验证';
					break;
				}
			}
		}
	} catch (error) {
		report.error = String(error && error.stack || error);
		console.log(`  ERROR: ${report.error.split('\n')[0]}`);
	} finally {
		try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
	}

	const failed = report.steps.filter(s => !s.ok);
	const shotCount = report.timeline.filter(t => t.screenshotOk).length;
	const lines = [`VS Code ${edition.label}`, `steps: ${report.steps.filter(s => s.ok).length} ok / ${failed.length} failed`, `screenshots: ${shotCount}`];
	for (const step of report.steps) {
		const detailText = step.detail === undefined ? '' : (typeof step.detail === 'string' ? step.detail : JSON.stringify(step.detail));
		lines.push(`${step.ok ? 'ok  ' : 'FAIL'} ${step.name}${step.ok ? '' : ` — ${detailText.slice(0, 200)}`}`);
	}
	if (report.note) lines.push(`note: ${report.note}`);
	if (report.error) lines.push(`error: ${report.error.split('\n')[0]}`);
	writeFileSync(join(outDir, 'summary.txt'), `${lines.join('\n')}\n`, 'utf8');
	writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
	console.log(lines.join('\n'));
	return { key, outDir, ok: failed.length === 0 && !report.error && report.steps.length > 0, report };
}

const selection = argValue('--edition', 'all');
const keys = selection === 'all' ? ['151', '137', '171'] : [selection];
const results = [];
for (const key of keys) results.push(await runEdition(key));
console.log('\n==== VS Code GUI acceptance summary ====');
for (const item of results) {
	if (item.skipped) continue;
	const okSteps = item.report.steps.filter(s => s.ok).length;
	console.log(`${item.report.edition}: ${item.ok ? 'PASS' : 'FAIL'} (${okSteps}/${item.report.steps.length} steps, shots=${item.report.timeline.filter(t => t.screenshotOk).length})`);
}
process.exit(results.filter(r => !r.skipped && !r.ok).length === 0 ? 0 : 1);
