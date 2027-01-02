#!/usr/bin/env node
// Run against the real extension host and webviews, never the user's profile.
// CODE_EXE=... WISPKIT_SAMPLE_DLL=... node tools/acceptance/vscode-integrations.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const code = process.env.CODE_EXE || 'C:/Program Files/Microsoft VS Code/Code.exe';
const extension = resolve(process.env.WISPKIT_EXTENSION || '.');
function sampleAssembly() {
	if (process.env.WISPKIT_SAMPLE_DLL) return process.env.WISPKIT_SAMPLE_DLL;
	const dotnet = join(process.env.DOTNET_ROOT || 'C:/Program Files/dotnet', 'shared', 'Microsoft.NETCore.App');
	const version = readdirSync(dotnet).find(v => v.startsWith('10.'));
	assert.ok(version, 'Set WISPKIT_SAMPLE_DLL to a managed test assembly');
	return join(dotnet, version, 'System.Console.dll');
}
const dir = mkdtempSync(join(tmpdir(), 'wispkit-editor-'));
const ws = join(dir, 'workspace');
const out = resolve('tests/artifacts/acceptance', `vscode-integrations-${Date.now()}`);
const driver = join(dir, 'driver.cjs');
const cases = [
	['treemd', 'plan.tree.md', 'vscode.open', /精读|第一周|第 1 周/],
	['drawcode', 'example.dll', 'vscode.open', /pe-cli/i],
	['convert', 'sample.md', 'wispkit.convert', /Markdown → Word/],
	['folder', '.', 'wispkit.convert', /生成合订 Word/],
	['flowscope', 'data.csv', 'vscode.open', /rpm/],
].filter(([key]) => !process.argv[2] || process.argv.slice(2).includes(key));
assert.ok(cases.length);
assert.ok(existsSync(code), 'Set CODE_EXE to a VS Code executable');
mkdirSync(out, { recursive: true });
mkdirSync(ws);
console.log(out);
if (cases.some(([key]) => key === 'drawcode')) copyFileSync(sampleAssembly(), join(ws, 'example.dll'));
copyFileSync('submodules/tree.md/examples/minimal.tree.md', join(ws, 'plan.tree.md'));
writeFileSync(join(ws, 'sample.md'), '# Integration check\n');
writeFileSync(join(ws, 'data.csv'), 'time,rpm\n0,900\n1,1800\n2,1200\n');
writeFileSync(driver, `
const vscode = require('vscode'), fs = require('node:fs'), path = require('node:path');
exports.run = async function () {
  await vscode.extensions.getExtension('harrrry.wispkit').activate();
  for (const [key, file, command] of ${JSON.stringify(cases)}) {
    await vscode.commands.executeCommand(command, vscode.Uri.file(path.resolve(${JSON.stringify(ws)}, file)));
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    fs.writeFileSync(path.join(__dirname, key + '.json'), JSON.stringify({file, view:tab?.input?.viewType}));
    for (let n=0; n<900 && !fs.existsSync(path.join(__dirname, key + '.ok')); n++) await new Promise(r => setTimeout(r, 100));
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  }
};`);
const child = spawn(code, [
	`--user-data-dir=${join(dir, 'profile')}`, `--extensions-dir=${join(dir, 'extensions')}`,
	`--extensionDevelopmentPath=${extension}`, `--extensionTestsPath=${driver}`,
	'--remote-debugging-port=0', '--disable-workspace-trust', '--disable-updates', '--disable-telemetry',
	'--skip-welcome', '--skip-release-notes', '--new-window', ws,
], { stdio: ['ignore', 'ignore', 'pipe'] });
let stderr = '';
child.stderr.on('data', chunk => { stderr += String(chunk); });
async function until(read, what, timeout = 45_000) {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline && child.exitCode === null) {
		const result = await read();
		if (result) return result;
		await delay(150);
	}
	throw new Error(`Timeout or early exit (${child.exitCode}): ${what}; logs: ${dir}`);
}
let browser, page;
try {
	const endpoint = await until(() => /DevTools listening on (ws:\/\/\S+)/.exec(stderr)?.[1], 'CDP');
	browser = await chromium.connectOverCDP(endpoint);
	page = await until(() => browser.contexts().flatMap(c => c.pages()).find(p => p.url().includes('workbench')), 'VS Code');
	for (const [key, , command, marker] of cases) {
		const report = join(dir, `${key}.json`);
		await until(() => existsSync(report), key);
		const tab = JSON.parse(readFileSync(report, 'utf8'));
		console.log(tab);
		if (command === 'vscode.open') assert.equal(tab.view, `wispkit.${key}`);
		const frame = await until(async () => {
			for (const frame of page.frames()) {
				if (!frame.url().startsWith('http://127.0.0.1:')) continue;
				const content = await frame.evaluate(() => document.body?.textContent || '').catch(() => '');
				if (marker.test(content)) return frame;
			}
		}, key + ' rendered');
		if (key === 'convert') {
			await frame.locator('#action').selectOption('md2html');
			await frame.locator('#out').fill('sample.html');
			await frame.locator('#run').click();
			await until(async () => {
				const status = await frame.locator('output').innerText();
				if (await frame.locator('output.error').count()) throw Error(status);
				return status.includes('已完成');
			}, 'HTML output');
			assert.match(readFileSync(join(ws, 'sample.html'), 'utf8'), /Integration check/);
		}
		await page.screenshot({ path: join(out, `${key}.png`) });
		console.log(`${key}: ${await frame.evaluate(() => document.body.innerText.slice(0, 130))}`);
		writeFileSync(join(dir, `${key}.ok`), '');
	}
} catch (error) {
	if (page && !page.isClosed()) {
		await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
		for (const f of page.frames()) console.error(await f.evaluate(() => document.body?.innerText.slice(0, 280)).catch(() => ''));
	}
	throw error;
} finally {
	await browser?.close().catch(() => {});
	if (child.exitCode === null) child.kill();
}
