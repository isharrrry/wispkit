#!/usr/bin/env node
/**
 * Deployment smoke test for the standalone CLI tarball:
 *   1. `npm install -g --prefix <temp> dist/wispkit-cli-<version>.tgz`;
 *   2. run the installed `wispkit --version` and `--help` from a directory outside the repository;
 *   3. start the installed `wispkit web --root <temp demo> --port 0 --token …`, fetch the
 *      tokenized shell URL (200, contains Wispkit) and verify the same URL without the token is 403;
 *   4. stop the server and delete the temporary prefix.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const tgz = join(root, 'dist', `wispkit-cli-${version}.tgz`);
const problems = [];
const check = (condition, message) => { if (!condition) problems.push(message); };
const quote = value => (/\s/.test(value) ? `"${value}"` : value);
const isWin = process.platform === 'win32';

if (!existsSync(tgz)) {
	console.error(`check-cli-install: 缺少 ${tgz}，请先运行 npm run package:cli`);
	process.exit(1);
}

const tmpRoot = mkdtempSync(join(os.tmpdir(), 'wispkit-cli-install-'));
const prefix = join(tmpRoot, 'prefix');
const appDir = join(tmpRoot, 'demo');
mkdirSync(appDir, { recursive: true });
writeFileSync(join(appDir, 'hello.md'), '# CLI 安装验收\n\n本地独立工具。\n', 'utf8');

let server = null;
try {
	// 1. global install into an isolated prefix
	const npm = isWin ? 'npm.cmd' : 'npm';
	const installCmd = [npm, 'install', '-g', '--prefix', prefix, '--no-audit', '--no-fund', tgz].map(quote).join(' ');
	const install = spawnSync(installCmd, { cwd: tmpRoot, encoding: 'utf8', shell: true, timeout: 180000, windowsHide: true });
	check(install.status === 0, `npm install -g 失败（exit=${install.status}）：${(install.stderr || '').slice(-200)}`);

	const candidates = isWin
		? [join(prefix, 'wispkit.cmd'), join(prefix, 'wispkit')]
		: [join(prefix, 'bin', 'wispkit'), join(prefix, 'wispkit')];
	const bin = candidates.find(candidate => existsSync(candidate));
	check(Boolean(bin), `找不到安装后的 wispkit 可执行文件（候选：${candidates.join(', ')}）`);

	if (bin) {
		// 2. version / help from outside the repo
		const run = args => spawnSync(quote(bin), args.map(quote), { cwd: tmpRoot, encoding: 'utf8', shell: isWin, timeout: 30000, windowsHide: true });
		const versionRun = run(['--version']);
		check(versionRun.status === 0 && new RegExp(`wispkit\\s+${version.replace(/\./g, '\\.')}`).test(versionRun.stdout || ''), `--version 未输出版本 ${version}：${(versionRun.stdout || versionRun.stderr || '').trim().slice(0, 120)}`);
		const helpRun = run(['--help']);
		check(helpRun.status === 0 && (helpRun.stdout || '').includes('wispkit web'), '--help 未列出 wispkit web 用法');

		// 3. start the installed local Web server, fetch shell with and without token
		const token = 'cli-install-smoke';
		server = spawn(quote(bin), ['web', '--root', appDir, '--port', '0', '--token', token].map(quote), { cwd: tmpRoot, shell: isWin, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
		let output = '';
		server.stdout.on('data', chunk => { output += String(chunk); });
		server.stderr.on('data', chunk => { output += String(chunk); });
		let url = '';
		const deadline = Date.now() + 15000;
		while (Date.now() < deadline) {
			const match = new RegExp(`http://127\\.0\\.0\\.1:\\d+/\\?token=${token}`).exec(output);
			if (match) { url = match[0]; break; }
			if (server.exitCode !== null) break;
			await new Promise(resolveWait => setTimeout(resolveWait, 100));
		}
		check(Boolean(url), `安装后的 wispkit web 未输出本地 URL：${output.slice(0, 200)}`);
		if (url) {
			const shell = await fetch(url);
			const body = await shell.text();
			check(shell.status === 200 && /Wispkit/i.test(body), `授权首页异常：HTTP ${shell.status}，body 长度 ${body.length}`);
			const unauth = await fetch(url.replace(/\?.*$/, ''));
			check(unauth.status === 401 || unauth.status === 403, `无 token 请求应被拒，实际 HTTP ${unauth.status}`);
			const headers = { 'x-wispkit-token': token, 'Content-Type': 'application/json' };
			const generated = await fetch(new URL('/api/integrations/convert', url), {
				method: 'POST', headers, body: JSON.stringify({ path: join(appDir, 'hello.md'), action: 'md2html' }),
			});
			check(generated.ok && readFileSync(join(appDir, 'hello.html'), 'utf8').includes('CLI 安装验收'), `安装后文档转换失败：${await generated.text()}`);
			const sample = join(appDir, 'speed.csv');
			writeFileSync(sample, 'time,rpm\n0,1200\n1,1400\n');
			const view = await fetch(new URL(`/view?path=${encodeURIComponent(sample)}`, url), { headers });
			check(view.ok && view.redirected, `安装后 FlowScope 页面失败：${view.status}`);
			if (view.redirected) {
				const data = await fetch(new URL('api/datasets', view.url), { headers });
				check(data.ok && (await data.text()).includes('rpm'), '安装后数据集未正确识别');
				await fetch(new URL('_release', view.url), { method: 'POST', headers });
			}
			console.log(JSON.stringify({ installedBin: bin, shellStatus: shell.status, unauthStatus: unauth.status, shellBytes: body.length }));
		}
	}
} finally {
	if (server?.pid) {
		try {
			if (isWin) spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
			else server.kill();
		} catch { /* ignore */ }
		await new Promise(resolveWait => setTimeout(resolveWait, 500));
	}
	try { rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}

if (problems.length > 0) {
	console.error(`cli-install: 发现 ${problems.length} 个问题`);
	for (const problem of problems) console.error(` - ${problem}`);
	process.exit(1);
}
console.log('cli-install: OK（临时前缀全局安装、version/help、web 首页与鉴权均通过）');
