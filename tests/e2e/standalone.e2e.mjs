/**
 * Wispkit 独立 Web 真实浏览器 E2E：playwright-core + 系统 Edge（headless）。
 * 运行前需先 `node esbuild.mjs` 产出 out/wispkit.cjs。
 * 运行：node tests/e2e/standalone.e2e.mjs
 */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { chromium } from 'playwright-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const TOKEN = 'e2e-token';
const ARTIFACTS = path.resolve('tests/e2e/artifacts');

// 1x1 透明 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

function assert(cond, message) {
	if (!cond) {
		throw new Error(`断言失败：${message}`);
	}
}

async function makeDemo() {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-e2e-'));
	await fs.writeFile(path.join(dir, 'hello.md'), '# 验收标题\n\n这是一段**正文**。\n\n```mermaid\ngraph TD; A-->B;\n```\n', 'utf8');
	await fs.writeFile(path.join(dir, 'pic.png'), PNG);
	await fs.writeFile(path.join(dir, 'note.txt'), 'hello e2e', 'utf8');
	await fs.writeFile(path.join(dir, 'graph.mmd'), 'graph TD; A-->B; B-->C;', 'utf8');
	return dir;
}

function startServer(demoDir) {
	return new Promise((resolve, reject) => {
		const child = spawn('node', ['out/wispkit.cjs', 'web', '--root', demoDir, '--port', '0', '--token', TOKEN], {
			cwd: path.resolve('.'),
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		let url = '';
		let stderr = '';
		child.stdout.on('data', chunk => {
			url += String(chunk);
			if (!url.includes('http://')) {
				return;
			}
		});
		child.stderr.on('data', chunk => { stderr += String(chunk); });
		child.on('error', reject);
		// 等 stdout 出现 URL
		const timer = setInterval(() => {
			const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/.exec(url);
			if (match) {
				clearInterval(timer);
				resolve({ child, url: match[0] });
			}
		}, 100);
		setTimeout(() => {
			clearInterval(timer);
			if (!url.includes('http://')) {
				reject(new Error(`服务未启动，stderr: ${stderr}`));
			}
		}, 8000);
	});
}

// Chromium/Edge 会拒绝导航到一部分历史保留端口（例如 6665–6669）；OS 分配的临时端口可能落入其中。
const BLOCKED_PORTS = new Set([6000, 6665, 6666, 6667, 6668, 6669, 10080]);
async function startServerOnSafePort(demoDir) {
	for (let attempt = 0; attempt < 6; attempt++) {
		const started = await startServer(demoDir);
		const port = Number(new URL(started.url).port);
		if (!BLOCKED_PORTS.has(port)) {
			return started;
		}
		started.child.kill();
		await new Promise(resolve => setTimeout(resolve, 100));
	}
	throw new Error('连续 6 次分配到浏览器禁止访问的端口');
}

async function run() {
	await fs.mkdir(ARTIFACTS, { recursive: true });
	const demoDir = await makeDemo();
	const { child, url } = await startServerOnSafePort(demoDir);
	console.log('服务 URL:', url);

	const browser = await chromium.launch({ executablePath: EDGE, headless: true });
	const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	// 拦截 favicon 请求，避免浏览器内部 favicon 404（不产生 console error）
	await page.route('**/favicon.ico', route => route.fulfill({ status: 204, body: '' }));
	const consoleErrors = [];
	const notFoundUrls = new Set();
	page.on('console', msg => {
		if (msg.type() === 'error') {
			consoleErrors.push(msg.text());
		}
	});
	page.on('pageerror', err => consoleErrors.push(String(err)));
	page.on('response', res => {
		if (res.status() === 404) {
			notFoundUrls.add(res.url());
		}
	});

	const baseUrl = url.replace(/\/\?token=.*$/, '');
	const viewUrl = (file, view) => `${baseUrl}/view?path=${encodeURIComponent(file)}${view ? `&view=${view}` : ''}&token=${TOKEN}`;

	try {
		// 1. 新工作台外壳加载：多标签 + 默认 Wispkit 资源管理器（自定义资源管理 / 存储器）
		await page.goto(url, { waitUntil: 'networkidle' });
		await page.waitForSelector('#wk-app', { timeout: 8000 });
		await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 8000 });
		const title = await page.title();
		assert(title.includes('Wispkit'), 'shell 标题');
		const tabLabels = await page.locator('.wk-drawer-tab-label').allInnerTexts();
		assert(tabLabels.includes('Wispkit 资源管理器') && tabLabels.includes('文件') && tabLabels.includes('对比') && tabLabels.includes('设置'), `外壳标签：${tabLabels.join(' / ')}`);
		const rmTabs = (await page.locator('.rm-tab').allInnerTexts()).join('|');
		assert(rmTabs.includes('自定义资源管理') && rmTabs.includes('存储器'), `资源管理器子标签：${rmTabs}`);
		await page.screenshot({ path: path.join(ARTIFACTS, '1-shell.png') });

		// 2. 「文件」标签加载工作区列表（原文件树交互迁到独立标签，不再是资源管理器）
		await page.locator('.wk-drawer-tab-main[data-tab-id="files"]').click();
		await page.waitForSelector('#wk-panel-files.is-active .wk-file-row', { timeout: 8000 });
		const treeText = await page.textContent('#wk-files-list');
		assert(treeText.includes('hello.md'), '文件标签含 hello.md');
		assert(treeText.includes('pic.png'), '文件标签含 pic.png');
		await page.screenshot({ path: path.join(ARTIFACTS, '2-files.png') });

		// 3. Markdown 视图渲染正文 + TOC
		await page.goto(viewUrl(path.join(demoDir, 'hello.md')), { waitUntil: 'networkidle' });
		await page.waitForSelector('.wispkit-content', { timeout: 8000 });
		const mdBody = await page.textContent('.wispkit-content');
		assert(mdBody.includes('验收标题'), 'Markdown 渲染标题');
		assert(mdBody.includes('正文'), 'Markdown 渲染正文');
		const hasToolbar = await page.$('.wispkit-toolbar');
		assert(Boolean(hasToolbar), 'Markdown 工具栏存在');
		const sourceMapCount = await page.evaluate(() => document.querySelectorAll('.wispkit-content [data-line]').length);
		assert(sourceMapCount > 0, `Markdown 块应带 data-line 源映射，实际 ${sourceMapCount}`);
		await page.screenshot({ path: path.join(ARTIFACTS, '2-markdown.png') });

		// 4. 保存 Markdown：经 /api/message 保存，验证文件内容确实被修改
		const saveRes = await page.evaluate(async filePath => {
			const res = await fetch('/api/message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'wispkit.save', path: filePath, text: '# 验收标题\n\n已保存的正文\n', requestId: 'e2e-1' }) });
			return res.json();
		}, path.join(demoDir, 'hello.md'));
		assert(saveRes.ok === true, '保存返回 ok');
		const saved = await fs.readFile(path.join(demoDir, 'hello.md'), 'utf8');
		assert(saved.includes('已保存的正文'), '文件内容已修改');

		// 5. 图片视图：图片加载
		await page.goto(viewUrl(path.join(demoDir, 'pic.png')), { waitUntil: 'networkidle' });
		await page.waitForSelector('#wispkit-image', { timeout: 8000 });
		const imgLoaded = await page.evaluate(() => {
			const img = document.getElementById('wispkit-image');
			return img && img.naturalWidth > 0;
		});
		assert(imgLoaded, '图片 naturalWidth > 0');
		await page.screenshot({ path: path.join(ARTIFACTS, '3-image.png') });

		// 6. 只读文本视图
		await page.goto(viewUrl(path.join(demoDir, 'note.txt')), { waitUntil: 'networkidle' });
		await page.waitForSelector('.wispkit-readonly-text', { timeout: 8000 });
		const txtBody = await page.textContent('.wispkit-readonly-text');
		assert(txtBody.includes('hello e2e'), '只读文本内容');

		// 7. 3D 视图加载 canvas
		await page.goto(viewUrl(path.join(demoDir, 'hello.md'), 'graph3d'), { waitUntil: 'networkidle' });
		await page.waitForSelector('.wispkit-3d-app', { timeout: 8000 });
		await page.waitForTimeout(2500);
		const canvasCount = await page.evaluate(() => document.querySelectorAll('canvas').length);
		assert(canvasCount > 0, `3D 视图 canvas 数量=${canvasCount}`);
		await page.screenshot({ path: path.join(ARTIFACTS, '4-graph3d.png') });

		// 8. Mermaid 视图
		await page.goto(viewUrl(path.join(demoDir, 'graph.mmd')), { waitUntil: 'networkidle' });
		await page.waitForSelector('#wispkit-mmd-stage', { timeout: 8000 });
		const mermaidLoaded = await page.evaluate(() => typeof window.mermaid !== 'undefined');
		assert(mermaidLoaded, 'mermaid 库已加载');

		// 9. 子树视图有真实条目
		await page.goto(viewUrl(demoDir, 'subtree'), { waitUntil: 'networkidle' });
		await page.waitForSelector('.wispkit-subtree-shell', { timeout: 8000 });
		await page.waitForFunction(() => {
			const rows = document.querySelector('.wispkit-subtree-rows');
			return rows && rows.children.length > 0;
		}, { timeout: 8000 }).catch(() => {});
		const subtreeRows = await page.evaluate(() => document.querySelector('.wispkit-subtree-rows')?.children.length ?? 0);
		assert(subtreeRows > 0, `子树真实条目数=${subtreeRows}`);
		await page.screenshot({ path: path.join(ARTIFACTS, '5-subtree.png') });

		// 10. 资源树完整 CRUD + 导入导出
		await page.goto(viewUrl(demoDir, 'storage'), { waitUntil: 'networkidle' });
		await page.waitForSelector('#resource-tree', { state: 'attached', timeout: 8000 });
		const rtOk = await page.evaluate(async () => {
			const post = body => fetch('/api/resource-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
			await post({ action: 'addGroup', name: 'E2E组' });
			let res = await fetch('/api/resource-tree'); let data = await res.json();
			const g = (data.store.roots || []).find(n => n.name === 'E2E组');
			if (!g) return false;
			await post({ action: 'rename', id: g.id, name: 'E2E改名' });
			res = await fetch('/api/resource-tree'); data = await res.json();
			const renamed = (data.store.roots || []).find(n => n.name === 'E2E改名');
			if (!renamed) return false;
			const exported = await post({ action: 'export' });
			if (!exported.text || !exported.text.includes('E2E改名')) return false;
			await post({ action: 'import', text: JSON.stringify({ version: 1, roots: [{ type: 'group', id: 'g-imp', name: '导入组', children: [] }] }), mode: 'replace' });
			res = await fetch('/api/resource-tree'); data = await res.json();
			const imported = (data.store.roots || []).some(n => n.name === '导入组');
			await post({ action: 'remove', id: 'g-imp' });
			res = await fetch('/api/resource-tree'); data = await res.json();
			const removed = !(data.store.roots || []).some(n => n.name === '导入组');
			const exportedAfter = await post({ action: 'export' });
			return imported && removed && exportedAfter.text && !exportedAfter.text.includes('导入组');
		});
		assert(rtOk, '资源树 addGroup/rename/export/import/remove 生效');
		await page.screenshot({ path: path.join(ARTIFACTS, '6-storage.png') });

		// 10b. 新路由与消息桥：health / requestSource / renderXaml / wispkit-view / ensure
		await fs.mkdir(path.join(demoDir, '.WispkitView'), { recursive: true });
		await fs.writeFile(path.join(demoDir, '.WispkitView', 'Wispkit.json'), JSON.stringify({ title: 'E2E 展示', entry: '.WispkitView/index.html', openWith: 'wispkit.html' }), 'utf8');
		await fs.writeFile(path.join(demoDir, '.WispkitView', 'index.html'), '<!doctype html><p>E2E WispkitView</p>', 'utf8');
		const extra = await page.evaluate(async demo => {
			const postMessage = body => fetch('/api/message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
			const health = await fetch('/api/health').then(r => r.json());
			const source = await postMessage({ type: 'wispkit.requestSource', path: `${demo}/hello.md`.replaceAll('\\', '/') });
			const xaml = await postMessage({ type: 'wispkit.renderXaml', path: `${demo}/hello.md`.replaceAll('\\', '/'), text: '<Grid/>', requestId: 'e2e-xaml' });
			const ensure = await fetch('/api/resource-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ensure' }) }).then(r => r.json());
			const wv = await fetch('/api/wispkit-view?path=' + encodeURIComponent(demo)).then(r => r.json());
			return { health, source, xaml, ensure, wv };
		}, demoDir);
		assert(extra.health.ok === true && Array.isArray(extra.health.roots) && extra.health.roots.length === 1, 'health 返回允许根');
		assert(extra.source.type === 'wispkit.source' && extra.source.text.includes('已保存的正文'), 'requestSource 返回 Markdown 源码');
		assert(extra.xaml.type === 'wispkit.xamlRendered' && extra.xaml.requestId === 'e2e-xaml' && typeof extra.xaml.ok === 'boolean', 'renderXaml 返回 xamlRendered 结果');
		assert(String(extra.ensure.file).replaceAll('\\', '/').endsWith('/.WispkitView/resource-tree.json'), `ensure 返回共享资源树路径：${extra.ensure.file}`);
		assert(extra.wv.ok === true && extra.wv.openWith === 'wispkit.html' && extra.wv.entryPath.replaceAll('\\', '/').endsWith('/.WispkitView/index.html'), 'wispkit-view 解析 Wispkit.json');
		const treeOnDisk = JSON.parse(await fs.readFile(path.join(demoDir, '.WispkitView', 'resource-tree.json'), 'utf8'));
		assert(Array.isArray(treeOnDisk.roots), '资源树写入 .WispkitView/resource-tree.json');

		// 11. 主题切换（真实 prefers-color-scheme 响应）
		await page.goto(url, { waitUntil: 'networkidle' });
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.waitForTimeout(300);
		const theme = await page.evaluate(() => document.documentElement.dataset.theme);
		assert(theme === 'dark', `主题切换 theme=${theme}`);

		// 仅 favicon 404 允许；其它 404 或 console error 均视为失败
		console.log('404 URL 列表:', Array.from(notFoundUrls).join(' | ') || '(无)');
		const nonFaviconErrors = consoleErrors.filter(e => !e.includes('favicon'));
		console.log('控制台非 favicon 错误数:', nonFaviconErrors.length);
		nonFaviconErrors.slice(0, 5).forEach(e => console.log('  -', e));
		assert(nonFaviconErrors.length === 0, `存在非 favicon 控制台错误: ${nonFaviconErrors.join(' | ')}`);
		console.log('E2E 全部通过 ✓');
	} finally {
		await browser.close();
		child.kill('SIGTERM');
		await new Promise(r => setTimeout(r, 500));
	}
}

run().catch(error => {
	console.error('E2E 失败:', error.message);
	process.exit(1);
});
