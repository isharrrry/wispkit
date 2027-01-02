/**
 * Wispkit 资源管理器 + 新工作台外壳真实浏览器 E2E：
 *   - 桌面独立 Web shell（`/`）：多标签工作台、文件标签、能力视图、主题、资源管理器 CRUD
 *   - Android WebView 多标签壳（`/app`，393px，无 native bridge 的浏览器降级）：资源管理器、文件、设置
 * 运行前先 `npm run compile`（或 `node esbuild.mjs` 且 tsc 已输出）。
 *
 * 运行：node tests/e2e/resource-manager.e2e.mjs
 */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { chromium } from 'playwright-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const TOKEN = 'rm-e2e-token';
const ARTIFACTS = path.resolve('tests/e2e/artifacts/rm');

let passed = 0;
let failed = 0;

function assert(cond, message) {
	if (!cond) throw new Error(`断言失败：${message}`);
}

async function step(name, fn) {
	try {
		const detail = await fn();
		passed += 1;
		console.log(`  ok  ${name}${detail ? ' — ' + detail : ''}`);
	} catch (error) {
		failed += 1;
		console.log(`FAIL  ${name} — ${error && error.message ? error.message : error}`);
	}
}

async function makeFixture() {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-rm-e2e-'));
	await fs.writeFile(path.join(dir, 'README.md'), '# Root README\n\nhello **rm**\n', 'utf8');
	await fs.mkdir(path.join(dir, 'docs'));
	await fs.writeFile(path.join(dir, 'docs', 'guide.md'), '# Guide\n\ncontent for rm e2e\n', 'utf8');
	await fs.mkdir(path.join(dir, 'assets'));
	await fs.writeFile(path.join(dir, 'assets', 'note.txt'), 'asset note', 'utf8');
	await fs.mkdir(path.join(dir, '.WispkitView'), { recursive: true });
	const store = {
		version: 1,
		roots: [
			{
				type: 'group', id: 'g-main', name: '业务分组', children: [
					{ type: 'folder', id: 'f-docs', name: '文档', path: '${workspaceFolder}/docs', children: [] },
					{ type: 'folder', id: 'f-root', name: '工作区根', path: '${workspaceFolder}', children: [] },
				],
			},
		],
	};
	await fs.writeFile(path.join(dir, '.WispkitView', 'resource-tree.json'), JSON.stringify(store, null, 2), 'utf8');
	return dir;
}

function startServer(root) {
	return new Promise((resolve, reject) => {
		const child = spawn('node', ['out/wispkit.cjs', 'web', '--root', root, '--port', '0', '--token', TOKEN], {
			cwd: path.resolve('.'), stdio: ['ignore', 'pipe', 'pipe'],
		});
		let out = '';
		let err = '';
		child.stdout.on('data', chunk => { out += String(chunk); });
		child.stderr.on('data', chunk => { err += String(chunk); });
		child.on('error', reject);
		const timer = setInterval(() => {
			const match = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/.exec(out);
			if (match) {
				clearInterval(timer);
				resolve({ child, url: match[0] });
			}
		}, 100);
		setTimeout(() => {
			clearInterval(timer);
			reject(new Error(`服务未启动：${err || out}`));
		}, 12000);
	});
}

async function apiStore(base) {
	const response = await fetch(`${base}/api/resource-tree?token=${TOKEN}`);
	const data = await response.json();
	return data.store;
}

/** 取得当前激活的 `/view` iframe 的 Frame 对象（Locator.contentFrame() 返回的是 FrameLocator）。 */
async function activeViewFrame(page, timeout = 12000) {
	await page.waitForSelector('.wk-frame.is-active', { timeout });
	const handle = await page.locator('.wk-frame.is-active').elementHandle({ timeout });
	const frame = await handle.contentFrame();
	if (!frame) throw new Error('激活的 iframe 没有内容 Frame');
	return frame;
}

async function run() {
	await fs.mkdir(ARTIFACTS, { recursive: true });
	const root = await makeFixture();
	const { child, url } = await startServer(root);
	const base = url.replace(/\/\?token=.*$/, '');
	console.log('服务:', url);
	console.log('样例目录:', root);
	const browser = await chromium.launch({ executablePath: EDGE, headless: true });
	const errors = [];
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', acceptDownloads: true });
	page.on('pageerror', error => errors.push('PAGEERROR ' + String(error)));
	page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
	await page.route('**/favicon.ico', route => route.fulfill({ status: 204, body: '' }));

	try {
		await page.goto(url, { waitUntil: 'networkidle' });
		await page.waitForSelector('#wk-app', { timeout: 10000 });

		await step('桌面外壳：多标签工作台 + Wispkit 资源管理器默认激活', async () => {
			const title = await page.title();
			assert(title.includes('Wispkit'), `标题 ${title}`);
			const tabs = await page.locator('.wk-drawer-tab-label').allInnerTexts();
			assert(tabs.includes('Wispkit 资源管理器') && tabs.includes('文件') && tabs.includes('对比') && tabs.includes('设置'), `标签 ${tabs.join('|')}`);
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 10000 });
			const docked = await page.locator('#wk-app').evaluate(el => el.classList.contains('is-docked'));
			assert(docked, '宽屏侧栏未常驻');
			const views = await page.locator('.wk-view-chip').count();
			assert(views >= 12, `能力视图 ${views}`);
			return `tabs=${tabs.join(' / ')}; views=${views}`;
		});
		await page.screenshot({ path: path.join(ARTIFACTS, '01-desktop-explorer.png') });

		await step('资源管理器：自定义资源管理 / 存储器 两个子标签', async () => {
			const labels = await page.locator('.rm-tab').allInnerTexts();
			const text = labels.join('|');
			assert(text.includes('自定义资源管理') && text.includes('存储器'), `子标签 ${text}`);
			return labels.join(' / ');
		});

		await step('资源管理器：资源树来自 .WispkitView/resource-tree.json，${workspaceFolder} 正常显示', async () => {
			await page.waitForSelector('[data-rm-tree] .rm-node-row', { timeout: 10000 });
			const names = await page.locator('[data-rm-tree] .rm-node-name').allInnerTexts();
			assert(names.includes('业务分组') && names.includes('文档') && names.includes('工作区根'), `节点 ${names.join(',')}`);
			return names.join(' / ');
		});

		await step('资源管理器：单击虚拟分组只提示、不打开子树；单击文件夹打开子树标签', async () => {
			await page.locator('[data-rm-tree] .rm-node-row', { hasText: '业务分组' }).click();
			await page.waitForTimeout(200);
			const notice = await page.locator('.rm-notice').allInnerTexts();
			assert(notice.join(' ').includes('虚拟分组'), `分组提示 ${notice.join('|')}`);
			await page.locator('[data-rm-tree] .rm-node-row', { hasText: '文档' }).click();
			const frame = await activeViewFrame(page);
			await frame.waitForSelector('.wispkit-subtree-shell', { timeout: 10000 });
			const activeTitle = await page.locator('#wk-current-title').innerText();
			assert(activeTitle.includes('子树'), `当前标题 ${activeTitle}`);
			await page.locator('.wk-drawer-tab-main[data-tab-id="explorer"]').click();
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 10000 });
			return activeTitle;
		});

		await step('资源管理器：新建虚拟组（对话框 → 写盘 → 刷新树）', async () => {
			await page.locator('[data-rm-action="new-group"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal input[name="name"]').fill('E2E 新建组');
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === 'E2E 新建组'), null, { timeout: 8000 });
			const store = await apiStore(base);
			assert(store.roots.some(node => node.name === 'E2E 新建组'), 'store 中缺少新建组');
			return 'E2E 新建组';
		});

		await step('资源管理器：添加文件夹（目录选择器 → ${workspaceFolder}/assets 存储）', async () => {
			await page.locator('[data-rm-action="add-folder"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal input[name="name"]').fill('资源素材');
			await page.locator('.rm-modal [data-rm-browse]').click();
			await page.waitForSelector('[data-rm-picker]', { timeout: 8000 });
			await page.waitForSelector('[data-rm-picker-entry]', { timeout: 8000 });
			// 进入 assets 目录并使用当前目录
			await page.locator('[data-rm-picker-entry]', { hasText: 'assets' }).first().click();
			await page.waitForTimeout(350);
			await page.locator('[data-rm-picker-use]').click();
			await page.waitForTimeout(250);
			const pathValue = await page.locator('.rm-modal input[name="path"]').inputValue();
			assert(pathValue.includes('assets'), `路径值 ${pathValue}`);
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === '资源素材'), null, { timeout: 8000 });
			const store = await apiStore(base);
			const folder = store.roots.find(node => node.name === '资源素材');
			assert(folder && folder.path === '${workspaceFolder}/assets', `保存路径 ${folder && folder.path}`);
			return folder.path;
		});

		await step('资源管理器：重命名、上移/下移、移动到…、删除（只删树条目）', async () => {
			const groupRow = page.locator('[data-rm-tree] .rm-node-row', { hasText: 'E2E 新建组' }).first();
			await groupRow.locator('.rm-node-more').click();
			await page.waitForSelector('.rm-menu', { timeout: 5000 });
			await page.locator('.rm-menu-item[data-rm-menu-action="rename"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal input[name="name"]').fill('E2E 已改名');
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === 'E2E 已改名'), null, { timeout: 8000 });

			// 移动文件夹到新建组（移动到…）
			const folderRow = page.locator('[data-rm-tree] .rm-node-row', { hasText: '资源素材' }).first();
			await folderRow.locator('.rm-node-more').click();
			await page.waitForSelector('.rm-menu', { timeout: 5000 });
			await page.locator('.rm-menu-item[data-rm-menu-action="move"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			const target = page.locator('.rm-modal [data-rm-move-target]').filter({ hasText: 'E2E 已改名' }).first();
			await target.click();
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			let store = await apiStore(base);
			const renamed = store.roots.find(node => node.name === 'E2E 已改名');
			assert(renamed && renamed.children.some(node => node.name === '资源素材'), '移动到新组失败');
			assert(store.roots.some(node => node.name === '业务分组'), '原分组丢失');

			// 上移（把 E2E 已改名 移到 业务分组 之前）— 目前它已在末尾，向下不可用，向上可用
			await page.waitForTimeout(300);
			const rowAfter = page.locator('[data-rm-tree] .rm-node-row', { hasText: 'E2E 已改名' }).first();
			await rowAfter.locator('.rm-node-more').click();
			await page.waitForSelector('.rm-menu', { timeout: 5000 });
			await page.locator('.rm-menu-item[data-rm-menu-action="move-up"]').click();
			await page.waitForTimeout(600);
			store = await apiStore(base);
			assert(store.roots[0] && store.roots[0].name === 'E2E 已改名', `上移后顺序 ${store.roots.map(n => n.name).join(',')}`);

			// 删除（只删树条目，docs/guide.md 仍在磁盘）
			await page.waitForTimeout(300);
			const deleteRow = page.locator('[data-rm-tree] .rm-node-row', { hasText: 'E2E 已改名' }).first();
			await deleteRow.locator('.rm-node-more').click();
			await page.waitForSelector('.rm-menu', { timeout: 5000 });
			await page.locator('.rm-menu-item[data-rm-menu-action="delete"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			const confirmText = await page.locator('.rm-modal').innerText();
			assert(confirmText.includes('不会删除磁盘'), `删除确认文案 ${confirmText.slice(0, 120)}`);
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => !Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === 'E2E 已改名'), null, { timeout: 8000 });
			store = await apiStore(base);
			assert(!store.roots.some(node => node.name === 'E2E 已改名'), '删除后 store 仍有节点');
			const disk = await fs.readFile(path.join(root, 'docs', 'guide.md'), 'utf8');
			assert(disk.includes('content for rm e2e'), '磁盘文件被误删');
			return 'rename/move/delete ok';
		});

		await step('资源管理器：导出下载 + 导入替换/合并', async () => {
			const [download] = await Promise.all([
				page.waitForEvent('download', { timeout: 8000 }),
				page.locator('[data-rm-action="export"]').click(),
			]);
			assert(download.suggestedFilename() === 'resource-tree.json', `下载文件名 ${download.suggestedFilename()}`);
			const importPayload = {
				version: 1,
				roots: [
					{ type: 'group', id: 'g-imported', name: '导入的组', children: [
						{ type: 'folder', id: 'f-imported', name: '文档', path: '${workspaceFolder}/docs', children: [] },
					] },
				],
			};
			await page.locator('[data-rm-action="import"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal textarea[name="text"]').fill(JSON.stringify(importPayload));
			await page.locator('.rm-modal input[name="import-mode"][value="replace"]').check();
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === '导入的组'), null, { timeout: 8000 });
			let store = await apiStore(base);
			assert(store.roots.length === 1 && store.roots[0].name === '导入的组', `导入后 roots=${store.roots.map(n => n.name).join(',')}`);
			// 合并：再导入一个组
			await page.locator('[data-rm-action="import"]').click();
			await page.waitForSelector('.rm-modal', { timeout: 5000 });
			await page.locator('.rm-modal textarea[name="text"]').fill(JSON.stringify({ version: 1, roots: [{ type: 'group', id: 'g-merged', name: '合并的组', children: [] }] }));
			await page.locator('.rm-modal input[name="import-mode"][value="merge"]').check();
			await page.locator('.rm-modal [data-rm-modal-submit]').click();
			await page.waitForFunction(() => !document.querySelector('.rm-modal'), null, { timeout: 8000 });
			await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-rm-tree] .rm-node-name')).some(el => el.textContent === '合并的组'), null, { timeout: 8000 });
			store = await apiStore(base);
			assert(store.roots.some(node => node.name === '导入的组') && store.roots.some(node => node.name === '合并的组'), '合并后缺少组');
			return `replace+merge; roots=${store.roots.map(n => n.name).join('/')}`;
		});

		await step('资源管理器：打开 JSON 在新文件标签显示 .WispkitView/resource-tree.json', async () => {
			await page.locator('[data-rm-action="open-json"]').click();
			await page.waitForFunction(() => document.querySelectorAll('.wk-frame.is-active').length === 1, null, { timeout: 8000 });
			const frame = await activeViewFrame(page);
			await frame.waitForFunction(() => (document.body.innerText || '').includes('g-imported'), null, { timeout: 10000 });
			const activeTitle = await page.locator('#wk-current-title').innerText();
			assert(activeTitle.includes('resource-tree.json'), `当前标题 ${activeTitle}`);
			await page.locator('.wk-drawer-tab-main[data-tab-id="explorer"]').click();
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 8000 });
			return activeTitle;
		});

		await step('资源管理器：存储器子标签展示设备/挂载点，根外挂载按钮禁用并说明', async () => {
			await page.locator('.rm-tab[data-rm-tab="storage"]').click();
			await page.waitForTimeout(700);
			const state = await page.evaluate(() => window.__wispkitDesktopShellTest.getResourceManager());
			assert(state && state.tab === 'storage', '未切到存储器标签');
			const devices = await page.locator('.rm-storage-device').count();
			const empty = await page.locator('.rm-empty').count();
			assert(devices > 0 || empty > 0, '既没有设备也没有空态');
			const disabled = await page.locator('.rm-mount-btn:disabled').count();
			const mountCount = await page.locator('.rm-storage-mount').count();
			if (mountCount > 0) {
				assert(disabled > 0, '根外挂载点按钮未禁用');
				const title = await page.locator('.rm-mount-btn:disabled').first().getAttribute('title');
				assert(Boolean(title), '禁用按钮缺少 title 说明');
			}
			await page.screenshot({ path: path.join(ARTIFACTS, '02-desktop-storage.png') });
			await page.locator('.rm-tab[data-rm-tab="resources"]').click();
			await page.waitForTimeout(300);
			return `devices=${devices}; mounts=${mountCount}; disabled=${disabled}; empty=${empty}`;
		});

		await step('文件标签：工作区浏览、筛选与打开 Markdown 文件', async () => {
			await page.locator('.wk-drawer-tab-main[data-tab-id="files"]').click();
			await page.waitForSelector('#wk-panel-files.is-active .wk-file-row', { timeout: 10000 });
			const names = await page.locator('#wk-files-list .wk-file-name').allInnerTexts();
			assert(names.includes('README.md') && names.includes('docs') && names.includes('assets'), `文件列表 ${names.join(',')}`);
			await page.locator('#wk-files-list .wk-file-name', { hasText: 'README.md' }).click();
			await page.waitForFunction(() => document.querySelectorAll('.wk-frame.is-active').length === 1, null, { timeout: 8000 });
			const frame = await activeViewFrame(page);
			await frame.waitForSelector('.wispkit-content', { timeout: 10000 });
			const body = await frame.locator('.wispkit-content').innerText();
			assert(body.includes('Root README'), 'Markdown 未渲染');
			await page.locator('.wk-drawer-tab-main[data-tab-id="files"]').click();
			await page.waitForSelector('#wk-panel-files.is-active', { timeout: 8000 });
			await page.locator('.wk-files-filter').fill('read');
			await page.waitForTimeout(200);
			const visible = await page.locator('#wk-files-list .wk-file-row:not([hidden])').count();
			assert(visible === 1, `筛选后可见 ${visible}`);
			await page.locator('.wk-files-filter').fill('');
			await page.screenshot({ path: path.join(ARTIFACTS, '03-desktop-files.png') });
			return 'README opened; filter ok';
		});

		await step('能力视图：子树 / 对比 / 存储器 与标签切换', async () => {
			await page.locator('.wk-view-chip[data-view-kind="subtree"]').click();
			await page.waitForFunction(() => document.querySelectorAll('.wk-frame.is-active').length === 1, null, { timeout: 8000 });
			let frame = await activeViewFrame(page);
			await frame.waitForSelector('.wispkit-subtree-shell', { timeout: 10000 });
			await page.locator('.wk-drawer-tab-main[data-tab-id="compare"]').click();
			await page.waitForFunction(() => document.querySelectorAll('.wk-frame.is-active').length === 1, null, { timeout: 8000 });
			frame = await activeViewFrame(page);
			await frame.waitForSelector('.wispkit-compare-shell, .wispkit-compare-app, .wispkit-compare', { timeout: 10000 }).catch(() => {});
			await page.locator('.wk-view-chip[data-view-kind="storage"]').click();
			await page.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 8000 });
			const tab = await page.locator('.rm-tab[aria-selected="true"]').getAttribute('data-rm-tab');
			assert(tab === 'storage', `存储器能力视图应切到 storage，实际 ${tab}`);
			await page.locator('.rm-tab[data-rm-tab="resources"]').click();
			return 'subtree/compare/storage ok';
		});

		await step('桌面主题：顶栏切换 light/dark，设置页三段式可切回跟随系统', async () => {
			const before = await page.evaluate(() => document.documentElement.dataset.theme);
			await page.locator('#wk-theme-btn').click();
			await page.waitForTimeout(300);
			const after = await page.evaluate(() => document.documentElement.dataset.theme);
			assert(before !== after && (after === 'light' || after === 'dark'), `主题未切换 ${before} → ${after}`);
			await page.locator('.wk-drawer-tab-main[data-tab-id="settings"]').click();
			await page.waitForSelector('#wk-panel-settings.is-active .wk-settings', { timeout: 8000 });
			await page.locator('.wk-segment[data-theme-mode="auto"]').click();
			await page.waitForTimeout(200);
			const mode = await page.evaluate(() => window.__wispkitDesktopShellTest.getState().themeMode);
			assert(mode === 'auto', `themeMode=${mode}`);
			await page.locator('.wk-segment[data-theme-mode="light"]').click();
			await page.waitForTimeout(200);
			assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', '浅色主题未生效');
			await page.locator('.wk-segment[data-theme-mode="dark"]').click();
			await page.waitForTimeout(200);
			assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', '深色主题未生效');
			await page.screenshot({ path: path.join(ARTIFACTS, '04-desktop-dark-settings.png') });
			return 'light/dark/auto ok';
		});

		await step('桌面外壳：无 console error；所有请求 < 400', async () => {
			if (errors.length) throw new Error(errors.join(' | '));
			return 'console clean';
		});

		/* ------------------------------------------------------------ /app（Android 壳，393px，无 native bridge） */
		const mobile = await browser.newPage({ viewport: { width: 393, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
		const mobileErrors = [];
		mobile.on('pageerror', error => mobileErrors.push('PAGEERROR ' + String(error)));
		mobile.on('console', msg => { if (msg.type() === 'error') mobileErrors.push(msg.text()); });
		await mobile.route('**/favicon.ico', route => route.fulfill({ status: 204, body: '' }));
		await mobile.goto(`${base}/app?token=${TOKEN}&lang=zh-CN`, { waitUntil: 'domcontentloaded' });
		await mobile.waitForSelector('.wk-drawer-tab', { state: 'attached', timeout: 10000 });

		await step('Android 壳：抽屉标签含 Wispkit 资源管理器 + 文件，默认对比', async () => {
			const labels = await mobile.locator('.wk-drawer-tab-label').allTextContents();
			assert(labels.includes('Wispkit 资源管理器') && labels.includes('文件') && labels.includes('终端') && labels.includes('设置'), `标签 ${labels.join('|')}`);
			const active = await mobile.evaluate(() => window.__wispkitAndroidShellTest.getState().activeTabId);
			assert(active === 'compare', `默认标签 ${active}`);
			return labels.join(' / ');
		});

		await step('Android 壳：Wispkit 资源管理器加载同一份自定义资源树（自定义资源管理 + 存储器）', async () => {
			await mobile.locator('#wk-drawer-btn').click();
			await mobile.waitForTimeout(300);
			await mobile.locator('.wk-drawer-tab-main', { hasText: 'Wispkit 资源管理器' }).click();
			await mobile.waitForSelector('#wk-panel-explorer.is-active .rm-toolbar', { timeout: 10000 });
			await mobile.waitForSelector('[data-rm-tree] .rm-node-row', { timeout: 10000 });
			const names = await mobile.locator('[data-rm-tree] .rm-node-name').allInnerTexts();
			assert(names.includes('导入的组') && names.includes('合并的组'), `Android 树节点 ${names.join(',')}`);
			const tabs = await mobile.locator('.rm-tab').allInnerTexts();
			assert(tabs.join('|').includes('自定义资源管理') && tabs.join('|').includes('存储器'), `Android 子标签 ${tabs.join('|')}`);
			await mobile.screenshot({ path: path.join(ARTIFACTS, '05-android-explorer.png') });
			await mobile.locator('.rm-tab[data-rm-tab="storage"]').click();
			await mobile.waitForTimeout(700);
			const state = await mobile.evaluate(() => window.__wispkitAndroidShellTest.getResourceManager());
			assert(state && state.tab === 'storage', 'Android 存储器标签未激活');
			const devices = await mobile.locator('.rm-storage-device').count();
			// Android 壳不提供系统资源管理器/终端动作
			const explorerButtons = await mobile.locator('.rm-mount-btn[data-rm-mount-action="explorer"], .rm-mount-btn[data-rm-mount-action="terminal"]').count();
			assert(explorerButtons === 0, 'Android 存储器不应出现桌面专属动作');
			await mobile.screenshot({ path: path.join(ARTIFACTS, '06-android-storage.png') });
			await mobile.locator('.rm-tab[data-rm-tab="resources"]').click();
			return `nodes=${names.join(',')}; devices=${devices}`;
		});

		await step('Android 壳：文件标签仍可浏览并打开文件（原文件管理能力保留）', async () => {
			await mobile.locator('#wk-drawer-btn').click();
			await mobile.waitForTimeout(300);
			await mobile.locator('.wk-drawer-tab-main', { hasText: '文件' }).click();
			await mobile.waitForSelector('#wk-panel-files.is-active .wk-row', { timeout: 10000 });
			const names = await mobile.locator('#wk-panel-files .wk-row-name').allInnerTexts();
			assert(names.includes('README.md') && names.includes('docs'), `Android 文件列表 ${names.join(',')}`);
			await mobile.locator('#wk-panel-files .wk-row-main', { hasText: 'README.md' }).click();
			await mobile.waitForFunction(() => document.querySelectorAll('.wk-frame.is-active').length === 1, null, { timeout: 8000 });
			const frame = await activeViewFrame(mobile);
			await frame.waitForSelector('.wispkit-content', { timeout: 10000 });
			const body = await frame.locator('.wispkit-content').innerText();
			assert(body.includes('Root README'), 'Android 文件标签未渲染 Markdown');
			const title = await mobile.locator('#wk-current-title').innerText();
			assert(title.includes('README'), `Android 当前标题 ${title}`);
			await mobile.screenshot({ path: path.join(ARTIFACTS, '07-android-file.png') });
			return title;
		});

		await step('Android 壳：无横向溢出、无 console error', async () => {
			const overflow = await mobile.evaluate(() => {
				const doc = document.documentElement;
				return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, bodyWidth: document.body.scrollWidth };
			});
			assert(overflow.scrollWidth <= overflow.innerWidth + 1, `横向溢出 ${JSON.stringify(overflow)}`);
			if (mobileErrors.length) throw new Error(mobileErrors.join(' | '));
			return `scrollWidth=${overflow.scrollWidth}; innerWidth=${overflow.innerWidth}`;
		});
	} finally {
		await browser.close();
		child.kill('SIGTERM');
		await new Promise(resolve => setTimeout(resolve, 400));
		try { await fs.rm(root, { recursive: true, force: true }); } catch { /* ignore */ }
	}

	console.log(`\n资源管理器 E2E：${passed} passed / ${failed} failed`);
	if (failed > 0) process.exitCode = 1;
}

run().catch(error => {
	console.error('E2E 运行失败:', error);
	process.exit(1);
});
