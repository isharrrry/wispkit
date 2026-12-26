import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CDP_PORT = 9333;
const WEB_PORT = 8123;

const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
	const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
	const file = path.join(ROOT, url);
	if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
		res.writeHead(404).end('not found');
		return;
	}
	res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' });
	fs.createReadStream(file).pipe(res);
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitForCdp() {
	for (let i = 0; i < 100; i += 1) {
		try {
			const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
			const targets = await res.json();
			const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
			if (page) {
				return page.webSocketDebuggerUrl;
			}
		} catch {
			// 还没起来
		}
		await sleep(150);
	}
	throw new Error('CDP 没起来');
}

function connect(url) {
	const ws = new WebSocket(url);
	const pending = new Map();
	let nextId = 1;
	ws.addEventListener('message', event => {
		const message = JSON.parse(event.data);
		if (message.id && pending.has(message.id)) {
			const { resolve, reject } = pending.get(message.id);
			pending.delete(message.id);
			if (message.error) {
				reject(new Error(`${message.error.message} (${message.error.code})`));
			} else {
				resolve(message.result);
			}
		}
	});
	const ready = new Promise((resolve, reject) => {
		ws.addEventListener('open', resolve, { once: true });
		ws.addEventListener('error', reject, { once: true });
	});
	const send = (method, params = {}) => new Promise((resolve, reject) => {
		const id = nextId;
		nextId += 1;
		pending.set(id, { resolve, reject });
		ws.send(JSON.stringify({ id, method, params }));
	});
	return { ws, ready, send };
}

const results = [];
function check(name, ok, detail) {
	results.push({ name, ok, detail });
	console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wispkit-hover-'));
const edge = spawn(EDGE, [
	'--headless=new',
	`--remote-debugging-port=${CDP_PORT}`,
	`--user-data-dir=${profile}`,
	'--no-first-run',
	'--no-default-browser-check',
	'--disable-gpu',
	'--window-size=520,420',
	'about:blank',
], { stdio: 'ignore' });

let ws;
try {
	await new Promise(resolve => server.listen(WEB_PORT, '127.0.0.1', resolve));
	const wsUrl = await waitForCdp();
	const cdp = connect(wsUrl);
	ws = cdp.ws;
	await cdp.ready;
	const { send } = cdp;

	await send('Page.enable');
	await send('Runtime.enable');
	await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/tools/hover-probe/probe.html` });

	let ready = false;
	for (let i = 0; i < 100; i += 1) {
		const probe = await send('Runtime.evaluate', { expression: 'window.__probeReady === true', returnByValue: true });
		if (probe.result?.value === true) {
			ready = true;
			break;
		}
		await sleep(100);
	}
	if (!ready) {
		throw new Error('探针页面没加载出来');
	}

	const evaluate = async expression => {
		const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
		if (out.exceptionDetails) {
			throw new Error(out.exceptionDetails.text ?? 'evaluate 失败');
		}
		return out.result?.value;
	};

	const moveTo = async (x, y) => {
		await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
		await sleep(30);
	};

	/** 从 a 到 b 插值移动，模拟真实指针滑动（而不是瞬移）。 */
	const glide = async (a, b, steps = 8) => {
		for (let i = 1; i <= steps; i += 1) {
			await moveTo(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps);
		}
	};

	const parent = await evaluate('JSON.stringify(window.__probe.rectOf("系统终端打开"))');
	const parentRect = JSON.parse(parent);
	check('主菜单里有「系统终端打开」这一条', parentRect !== null, parentRect);

	await moveTo(5, 5);
	check('初始没有子菜单', (await evaluate('window.__probe.submenuLabels()')) === null);

	await glide({ x: 5, y: 5 }, parentRect, 10);
	const afterHover = await evaluate('window.__probe.submenuLabels()');
	check('指针滑到条目上时展开四个终端类型', Array.isArray(afterHover) && afterHover.length === 4, afterHover);

	const firstChild = JSON.parse(await evaluate('JSON.stringify(window.__probe.rectOf("命令提示符 (cmd)"))'));
	await glide(parentRect, firstChild, 12);
	const afterEnter = await evaluate('window.__probe.submenuLabels()');
	check('指针从条目滑进子菜单后子菜单仍在', Array.isArray(afterEnter) && afterEnter.length === 4, afterEnter);

	const adminChild = JSON.parse(await evaluate('JSON.stringify(window.__probe.rectOf("PowerShell (管理员)"))'));
	await glide(firstChild, adminChild, 10);
	const afterMoveInside = await evaluate('window.__probe.submenuLabels()');
	check('在子菜单内移动到管理员项仍在', Array.isArray(afterMoveInside) && afterMoveInside.length === 4, afterMoveInside);

	await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: adminChild.x, y: adminChild.y, button: 'left', buttons: 1, clickCount: 1 });
	await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: adminChild.x, y: adminChild.y, button: 'left', buttons: 0, clickCount: 1 });
	await sleep(120);
	const fired = await evaluate('window.__probe.fired');
	check('点管理员项真的执行了它的动作', Array.isArray(fired) && fired.includes('powershell-admin'), fired);
	check('点完菜单关闭', (await evaluate('window.__probe.open()')) === false);

	// 第二轮：验证离开后确实会关（不能永远挂着）
	await evaluate('location.reload()');
	await sleep(600);
	for (let i = 0; i < 60; i += 1) {
		const ok = await send('Runtime.evaluate', { expression: 'window.__probeReady === true', returnByValue: true });
		if (ok.result?.value === true) {
			break;
		}
		await sleep(100);
	}
	const p2 = JSON.parse(await evaluate('JSON.stringify(window.__probe.rectOf("系统终端打开"))'));
	await glide({ x: 5, y: 5 }, p2, 10);
	check('重新加载后仍能展开', (await evaluate('window.__probe.submenuLabels()'))?.length === 4);
	await evaluate('window.dispatchEvent(new Event("blur"))');
	await moveTo(400, 380);
	await sleep(420);
	const afterLeave = await evaluate('window.__probe.submenuLabels()');
	check('指针停在菜单外一段时间后子菜单关闭', afterLeave === null, afterLeave);

	// 截图留证：重新打开菜单并停在子项上
	await evaluate('window.__probe.reopen()');
	const p3 = JSON.parse(await evaluate('JSON.stringify(window.__probe.rectOf("系统终端打开"))'));
	await glide({ x: 5, y: 5 }, p3, 8);
	const c3 = JSON.parse(await evaluate('JSON.stringify(window.__probe.rectOf("命令提示符 (管理员)"))'));
	await glide(p3, c3, 8);
	const shot = await send('Page.captureScreenshot', { format: 'png' });
	fs.writeFileSync(path.join(HERE, 'hover-submenu.png'), Buffer.from(shot.data, 'base64'));
	console.log('截图: tools/hover-probe/hover-submenu.png');
} finally {
	try { ws?.close(); } catch { /* 忽略 */ }
	edge.kill();
	server.close();
	await sleep(200);
	try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
process.exit(failed.length === 0 ? 0 : 1);
