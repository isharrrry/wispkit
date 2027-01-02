// Run after esbuild and build:integrations. The /app pass tests the browser shell,
// not an Android device. Point WISPKIT_BROWSER at a Chromium executable if needed.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright-core';
import { elf } from '../../integrations/drawcode/elf-fixture.mjs';

const artifacts = resolve('tests/artifacts/acceptance/workbench');
await mkdir(artifacts, { recursive: true });
// Optional, separate run: WISPKIT_ANDROID_EMULATOR=emulator-5598 (ADB on PATH).
// Requires an already running, isolated test APK with the demo workspace plus
// minimal.tree.md, adc.c, adc.o (NDK -g), signal.csv (time,current,voltage).
if (process.env.WISPKIT_ANDROID_EMULATOR) {
	await verifyWebView(process.env.WISPKIT_ANDROID_EMULATOR);
	process.exit(0);
}
const root = await mkdtemp(join(artifacts, 'workspace-'));
await mkdir(join(root, 'docs'));
await mkdir(join(root, 'docs', '子项目 #1'));
await writeFile(join(root, 'docs', '子项目 #1', 'inside.md'), '# Workspace only');
await mkdir(join(root, '.WispkitView'));
await writeFile(join(root, '.WispkitView/resource-tree.json'), JSON.stringify({
	version: 1, roots: [{ type: 'folder', id: 'docs', name: 'Documents', path: '${workspaceFolder}/docs', children: [] }],
}));
await copyFile('submodules/tree.md/examples/minimal.tree.md', join(root, 'reading.tree.md'));
await copyFile('submodules/drawcode/examples/small/c/adc.c', join(root, 'adc.c'));
await writeFile(join(root, 'board.o'), elf(1));
await writeFile(join(root, '数据 #1.md'), '# 标题\n\nIntegration smoke test.\n');
await writeFile(join(root, 'signal.csv'), 'time,current,voltage\n0,10,3.4\n1,15,3.5\n2,7,3.3\n');
const token = randomBytes(20).toString('hex');
const child = spawn(process.execPath, ['out/wispkit.cjs', 'web', '--root', root, '--port', '0', '--token', token], {
	stdio: ['ignore', 'pipe', 'inherit'],
});

async function verify(browser, base, mobile) {
	const host = mobile ? 'android-shell' : 'desktop';
	const page = await browser.newPage({
		viewport: mobile ? { width: 393, height: 852 } : { width: 1440, height: 900 },
		isMobile: mobile, hasTouch: mobile,
	});
	page.setDefaultTimeout(15000);
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	page.on('response', response => {
		const path = new URL(response.url()).pathname;
		if (response.status() >= 400 && path !== '/favicon.ico') errors.push(`${response.status()} ${path.split('/').at(-1)}`);
	});
	const snap = name => page.screenshot({ path: join(artifacts, `${host}-${name}.png`) });
	const frame = page.frameLocator('.wk-frame.is-active');
	async function select(id) {
		if (mobile) await page.locator('#wk-drawer-btn').click();
		await page.locator(`.wk-drawer-tab-main[data-tab-id="${id}"]`).click();
	}
	async function open(name, menu = false) {
		await select('files');
		const row = page.locator(mobile ? '.wk-row' : '.wk-file-row').filter({ has: page.getByText(name, { exact: true }) });
		if (menu && !mobile) await row.click({ button: 'right' });
		else await row.locator(mobile ? (menu ? '.wk-row-more' : '.wk-row-main') : '.wk-file-name').click();
	}
	async function generate(action, output) {
		await frame.locator('#action').selectOption(action);
		await frame.locator('#out').fill(output);
		await frame.locator('#run').click();
		await frame.locator('output').filter({ hasText: /已完成/ }).waitFor();
		assert.ok((await readFile(join(root, output))).length > 0);
	}
	try {
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.goto(`${base}/${mobile ? 'app' : ''}?token=${token}&lang=zh-CN&theme=light`);
		if (mobile) await select('explorer');
		await page.locator('.rm-node-more').first().click();
		await page.locator('.rm-menu-item').filter({ hasText: '文档转换与源码出图' }).click();
		await frame.locator('#action').waitFor();
		assert.ok(await frame.locator('#action option').count() >= 7);
		await snap('folder');
		await open('数据 #1.md');
		await frame.getByText('Integration smoke test.').first().waitFor();
		await open('数据 #1.md', true);
		await page.locator('.wk-sheet-item').filter({ hasText: '转换文档' }).waitFor();
		await snap('menu');
		await page.locator('.wk-sheet-item').filter({ hasText: '转换文档' }).click();
		const docx = `${host}.docx`;
		await generate('md2docx', docx);
		assert.equal((await readFile(join(root, docx))).subarray(0, 2).toString(), 'PK');
		await snap('convert');
		await open(docx, true); // output must show up without manually refreshing
		await page.locator('.wk-sheet-item').filter({ hasText: '转换文档' }).click();
		await generate('docx2md', `${host}.md`);
		assert.match(await readFile(join(root, `${host}.md`), 'utf8'), /Integration smoke test/);
		await open('adc.c', true);
		await page.locator('.wk-sheet-item').filter({ hasText: 'Drawio' }).click();
		await generate('drawio', `${host}.drawio`);
		await open('reading.tree.md');
		await frame.locator('body').filter({ hasText: '三周精读《数据密集型应用系统设计》' }).waitFor();
		await snap('treemd');
		await open('board.o');
		await frame.locator('body').filter({ hasText: 'voltage' }).waitFor();
		await snap('drawcode');
		await open('signal.csv');
		await frame.locator('[data-testid=plot-canvas]').first().waitFor();
		await frame.locator('body').filter({ hasText: /绘制\s*3\s*点/ }).waitFor();
		await frame.locator('html[data-theme=light]').waitFor();
		await snap('flowscope');
		if (!mobile) {
			const canvas = await frame.locator('[data-testid=plot-canvas]').first().elementHandle();
			for (const theme of ['dark', 'light']) {
				await page.locator('#wk-theme-btn').click();
				await frame.locator(`html[data-theme=${theme}]`).waitFor();
				assert.ok(await canvas.evaluate(el => el.isConnected), 'Theme switch reloaded FlowScope');
				await snap(`flowscope-${theme}`);
			}
			const tabId = await page.locator('.wk-frame.is-active').getAttribute('data-tab-id');
			await select('settings');
			await page.locator('[data-theme-mode=auto]').click();
			await select(tabId);
			await frame.locator('html[data-theme=dark]').waitFor();
			await page.emulateMedia({ colorScheme: 'light' });
			await frame.locator('html[data-theme=light]').waitFor();
			assert.ok(await canvas.evaluate(el => el.isConnected), 'Automatic theme change reloaded the chart');
		}
		await select('files');
		await page.locator(mobile ? '[data-eaction=subtree]' : '.wk-chip-btn').filter({ hasText: '子树' }).first().click();
		await frame.locator('.wispkit-subtree-row').filter({ hasText: '数据 #1.md' }).click({ button: 'right' });
		await frame.locator('.wispkit-menu-item').filter({ hasText: '转换文档' }).click();
		await frame.locator('#action').waitFor();
		assert.equal(await page.locator('.wk-frame[src*="view=convert"]').count(), 4);
		await page.reload();
		await frame.locator('#action').waitFor();
		if (!mobile) {
			const choose = text => page.locator('.wk-sheet-item-label').filter({ hasText: text }).first().click();
			const currentRoot = async () => page.locator('#wk-config').evaluate(el => JSON.parse(el.dataset.wispkit).root.replaceAll('\\', '/'));
			const initial = await currentRoot();
			await page.locator('.wk-drawer-action').filter({ hasText: '打开文件夹为工作区' }).click();
			const picker = page.locator('dialog.wk-picker:modal');
			const input = picker.locator('input');
			const confirm = picker.getByRole('button', { name: '设为当前工作区' });
			await picker.getByRole('treeitem', { name: 'docs', exact: true }).click();
			await picker.getByRole('treeitem', { name: '子项目 #1', exact: true }).waitFor();
			await picker.getByRole('treeitem', { name: 'docs', exact: true }).click();
			assert.equal(await picker.getByRole('treeitem', { name: '子项目 #1' }).count(), 0);
			await input.fill('docs/子项目 #1');
			await input.press('Enter');
			await picker.locator('[aria-selected=true]').filter({ hasText: '子项目 #1' }).waitFor();
			await snap('workspace-picker');
			await input.fill('.WispkitView');
			await input.press('Enter');
			await picker.locator('input[aria-invalid=true]').waitFor();
			assert.equal(await confirm.isDisabled(), true);
			await page.keyboard.press('Escape');
			await picker.waitFor({ state: 'detached' });
			assert.equal(await currentRoot(), initial);
			await page.locator('.wk-drawer-action').filter({ hasText: '打开文件夹为工作区' }).click();
			await input.fill(initial + '/docs/子项目 #1');
			await confirm.click();
			await page.waitForURL(url => url.searchParams.get('root') === initial + '/docs/子项目 #1');
			await page.locator('.wk-file-row').filter({ hasText: 'inside.md' }).waitFor();
			assert.equal(await currentRoot(), initial + '/docs/子项目 #1');
			assert.equal(await page.locator('.wk-frame[src*="view=convert"]').count(), 0);
			await page.reload();
			await page.locator('.wk-file-row').filter({ hasText: 'inside.md' }).waitFor();
			await snap('workspace-open');
			await open('inside.md', true);
			await page.locator('.wk-sheet-item').filter({ hasText: '转换文档' }).click();
			await frame.locator('#action').selectOption('md2html');
			await frame.locator('#out').fill('result.html');
			await frame.locator('#run').click();
			await frame.locator('output').filter({ hasText: '已完成' }).waitFor();
			assert.match(await readFile(join(root, 'docs', '子项目 #1', 'result.html'), 'utf8'), /Workspace only/);
			await page.locator('#wk-workspace-chip').click();
			await choose('打开文件夹为工作区');
			await picker.locator('[aria-selected=true]').filter({ hasText: '子项目 #1' }).waitFor();
			await picker.getByRole('treeitem').first().click();
			await confirm.click();
			await page.waitForURL(url => url.searchParams.get('root') === initial);
			await frame.locator('#action').waitFor();
			await open('docs', true);
			await choose('设为当前工作区');
			await page.waitForURL(url => url.searchParams.get('root') === initial + '/docs');
			await page.locator('.wk-file-row').filter({ hasText: '子项目 #1' }).waitFor();
			assert.equal(await currentRoot(), initial + '/docs');
			console.log('Workspace picker, reload, isolated tabs, parent restore and folder menu passed');
		}
		assert.deepEqual(errors, []);
		console.log(`${host}: resource folder, Markdown roundtrip, Drawio, TreeMD, Drawcode, FlowScope, subtree and tab restore passed`);
	} catch (error) {
		await snap('failure');
		console.error(host, errors, (await frame.locator('body').innerText({ timeout: 1000 }).catch(() => '')).slice(0, 300));
		throw error;
	} finally { await page.close(); }
}

async function verifyWebView(serial) {
	assert.match(serial, /^emulator-\d+$/);
	const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { maxBuffer: 16 * 1024 * 1024 });
	const pid = adb('shell', 'pidof', 'cn.wispkit.integrationtest').toString().trim();
	assert.match(pid, /^\d+$/);
	const dir = join(artifacts, 'android-emulator');
	await mkdir(dir, { recursive: true });
	const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`).toString().trim();
	let connection;
	try {
		connection = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
		const page = connection.contexts()[0].pages().find(item => new URL(item.url()).pathname === '/app');
		assert.ok(page);
		page.setDefaultTimeout(20000);
		const ua = await page.evaluate(() => navigator.userAgent);
		assert.match(ua, /Android .*; wv\)/);
		console.log(ua);
		const frame = page.frameLocator('.wk-frame.is-active');
		async function snap(name) {
			await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
			await writeFile(join(dir, `${name}.png`), adb('exec-out', 'screencap', '-p'));
		}
		async function files() {
			if (!await page.locator('#wk-panel-files').isVisible()) {
				await page.locator('#wk-drawer-btn').click();
				await page.locator('#wk-drawer-tabs [data-tab-id=files]').click();
			}
			await page.locator('.wk-row-main').first().waitFor();
		}
		async function open(name, menu = false) {
			await files();
			const row = page.locator('.wk-row').filter({ has: page.getByText(name, { exact: true }) });
			await row.locator(menu ? '.wk-row-more' : '.wk-row-main').click();
		}
		async function convert(name, action, output) {
			await open(name, true);
			const menu = page.locator('.wk-sheet-item').filter({ hasText: /转换文档|Drawio/ });
			await menu.waitFor();
			await snap(`menu-${name}`);
			await menu.click();
			await frame.locator('#action').selectOption(action);
			await frame.locator('#out').fill(output);
			await frame.locator('#run').click();
			await frame.locator('output').filter({ hasText: output }).waitFor();
			assert.match(await frame.locator('output').innerText(), /已完成/);
			await snap(action);
			await files();
			await page.getByText(output, { exact: true }).waitFor();
		}
		await open('minimal.tree.md');
		await frame.locator('body').filter({ hasText: '三周精读《数据密集型应用系统设计》' }).waitFor();
		await snap('treemd');
		await open('adc.o');
		await frame.locator('body').filter({ hasText: 'g_filtered' }).waitFor();
		await snap('drawcode');
		await open('signal.csv');
		await frame.locator('[data-testid=plot-canvas]').first().waitFor();
		await frame.locator('body').filter({ hasText: /绘制\s*3\s*点/ }).waitFor();
		await snap('flowscope');
		await open('assets', true);
		await page.locator('.wk-sheet-item').filter({ hasText: '文档转换与源码出图' }).click();
		await frame.locator('#action').waitFor();
		assert.ok(await frame.locator('#action option').count() >= 7);
		await snap('folder');
		const prefix = `probe-${Date.now()}`;
		await convert('adc.c', 'drawio', `${prefix}.drawio`);
		await convert('README.md', 'md2docx', `${prefix}.docx`);
		await convert(`${prefix}.docx`, 'docx2md', `${prefix}.md`);
		await snap('files');
		console.log('Android emulator: embedded WebView and local conversion outputs passed');
	} finally {
		await connection?.close();
		adb('forward', '--remove', `tcp:${port}`);
	}
}

let browser;
try {
	const base = await new Promise((done, fail) => {
		const timeout = setTimeout(() => fail(new Error('Workbench startup timed out')), 15000);
		child.once('error', fail);
		createInterface({ input: child.stdout }).on('line', line => {
			const match = line.match(/http:\/\/127\.0\.0\.1:\d+/);
			if (match) { clearTimeout(timeout); done(match[0]); }
		});
	});
	browser = await chromium.launch({ executablePath: process.env.WISPKIT_BROWSER, channel: process.env.WISPKIT_BROWSER ? undefined : 'msedge' });
	await verify(browser, base, false);
	await verify(browser, base, true);
} finally {
	child.kill();
	await browser?.close();
}
