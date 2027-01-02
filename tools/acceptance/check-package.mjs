#!/usr/bin/env node
/**
 * Release-package content checks for the final layout (three artifacts in dist/, plus optional
 * offline DSH bundle `dsh-offline/` + `wispkit-dsh-offline-<version>.zip`):
 *   - dist/wispkit-<version>.vsix  → VS Code extension (entries + out/web assets; no sources/tests/dev files);
 *   - dist/wispkit-dsh-0.1.0.tgz   → DSH plugin (all files in out/dsh-plugin);
 *   - dist/wispkit-cli-<version>.tgz → standalone CLI (wispkit.cjs + web/ + manifest + README).
 *
 * Uses `unzip -Z1` (Git Bash / Info-ZIP) or Windows bsdtar to list zip members, and `tar -tzf` for npm tarballs.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const vsix = join('dist', `wispkit-${version}.vsix`);
const dshTgz = join('dist', 'wispkit-dsh-0.1.0.tgz');
const cliTgz = join('dist', `wispkit-cli-${version}.tgz`);
const problems = [];
const check = (condition, message) => { if (!condition) problems.push(message); };

for (const artifact of [vsix, dshTgz, cliTgz]) check(existsSync(join(root, artifact)), `缺少发布会话产物：${artifact}`);

function listZip(file) {
	for (const [cmd, args] of [
		['unzip', ['-Z1', file]],
		['tar', ['-tf', file]],
	]) {
		const result = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
		if (result.status === 0 && result.stdout.trim()) {
			return result.stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
		}
	}
	return [];
}

function listTar(file) {
	const result = spawnSync('tar', ['-tzf', file], { cwd: root, encoding: 'utf8' });
	return result.status === 0 ? result.stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean) : [];
}

function walkFiles(dir, prefix = '') {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) out.push(...walkFiles(join(dir, entry.name), rel));
		else out.push(rel);
	}
	return out;
}

const integrations = walkFiles(join(root, 'out', 'integrations')).map(rel => `integrations/${rel}`);
for (const engine of ['treemd', 'mdbook', 'drawcode', 'flowscope']) {
	check(integrations.includes(`integrations/${engine}/index.mjs`), `缺少 ${engine} 运行时`);
}
if (existsSync(join(root, vsix))) {
	const entries = listZip(vsix);
	check(entries.length > 0, '无法列出 VSIX 内容');
	const files = entries.filter(entry => !entry.endsWith('/'));
	for (const required of [
		'extension/package.json',
		'extension/out/extension.cjs',
		'extension/out/wispkit.cjs',
		'extension/out/web/graph3d.js',
		'extension/out/web/mermaid-lib.js',
		'extension/out/web/markdown.css',
		...integrations.map(name => `extension/out/${name}`),
	]) {
		check(entries.includes(required), `VSIX 缺少 ${required}`);
	}
	const forbidden = entries.filter(entry => /^extension\/(src|tests|packages|media|archive|submodules|integrations|ws|\.tmp|\.agents-anywhere|docs\/nodejs-spec-refactor|out\/node|out\/dsh-plugin|out\/wispkit-cli|tools\/acceptance)\//.test(entry)
		|| /^extension\/tools\/.*\.mjs$/.test(entry) || /^extension\/dist\//.test(entry) || /\.vsix$/.test(entry) || /\.tgz$/.test(entry)
		|| /^extension\/(CONTRIBUTING|SECURITY|CODE_OF_CONDUCT)/.test(entry));
	check(forbidden.length === 0, `VSIX 混入不应分发的内容：${forbidden.slice(0, 8).join(', ')}`);
	console.log(JSON.stringify({ vsix: { file: vsix, entries: entries.length, files: files.length } }));
}

if (existsSync(join(root, dshTgz))) {
	const entries = listTar(dshTgz);
	const stagedDir = join(root, 'out', 'dsh-plugin');
	const expected = existsSync(stagedDir)
		? walkFiles(stagedDir).map(rel => `package/${rel.replaceAll('\\', '/')}`).sort()
		: [];
	check(entries.length > 0, '无法列出 DSH tarball 内容');
	if (expected.length > 0) {
		check(JSON.stringify([...entries].sort()) === JSON.stringify(expected), `DSH tarball 成员与 out/dsh-plugin 清单不一致（tarball ${entries.length}，staged ${expected.length}）`);
	}
	for (const required of [
		'package/package.json', 'package/index.js', 'package/client.js', 'package/cordis.patch.yml',
		'package/host/core.js', 'package/host/pure.js', 'package/media/graph3d.js', 'package/media/graph3d.css',
		'package/media/markdown.js', 'package/media/markdown.css', 'package/media/mermaid-lib.js',
		'package/demo/demo.md', 'package/demo/demo.mmd', 'package/README.md',
		...integrations.map(name => `package/${name}`),
	]) {
		check(entries.includes(required), `DSH tarball 缺少 ${required}`);
	}
	check(!entries.includes('package/host/graph3d.js'), 'DSH tarball 不应包含旧 host/graph3d.js');
	console.log(JSON.stringify({ dsh: { file: dshTgz, entries: entries.length } }));
}

if (existsSync(join(root, cliTgz))) {
	const entries = listTar(cliTgz);
	const webDir = join(root, 'out', 'web');
	const webFiles = existsSync(webDir) ? readdirSync(webDir).sort() : [];
	const expected = ['package/README.md', 'package/package.json', 'package/wispkit.cjs', ...webFiles.map(name => `package/web/${name}`), ...integrations.map(name => `package/${name}`)].sort();
	check(entries.length === expected.length, `CLI tarball 文件数应为 ${expected.length}，实际 ${entries.length}`);
	check(JSON.stringify([...entries].sort()) === JSON.stringify(expected), 'CLI tarball 成员与 out/web + wispkit.cjs 清单不一致');
	for (const required of ['package/wispkit.cjs', 'package/package.json', 'package/web/graph3d.js', 'package/web/mermaid-lib.js', 'package/web/markdown.css']) {
		check(entries.includes(required), `CLI tarball 缺少 ${required}`);
	}
	const stagedManifest = join(root, 'out', 'wispkit-cli', 'package.json');
	if (existsSync(stagedManifest)) {
		const manifest = JSON.parse(readFileSync(stagedManifest, 'utf8'));
		check(manifest.bin?.wispkit === './wispkit.cjs', 'CLI package.json#bin.wispkit 必须指向 ./wispkit.cjs');
		check(manifest.name === 'wispkit-cli', 'CLI package.json#name 应为 wispkit-cli');
	}
	console.log(JSON.stringify({ cli: { file: cliTgz, entries: entries.length } }));
}

// Nothing may be written to the repository root as a *.vsix; dist/ holds the three release
// artifacts plus the optional offline DSH bundle (directory + zip).
const distFiles = existsSync(join(root, 'dist'))
	? readdirSync(join(root, 'dist')).filter(name => name !== 'dsh-offline' && !/^wispkit-dsh-offline-.*\.zip$/.test(name)).sort()
	: [];
check(distFiles.length === 3, `dist/ 应只有三个发布物（可另带 dsh-offline 离线包），实际：${distFiles.join(', ')}`);

if (problems.length > 0) {
	console.error(`package-check: 发现 ${problems.length} 个问题`);
	for (const problem of problems) console.error(` - ${problem}`);
	process.exit(1);
}
console.log('package-check: OK');
