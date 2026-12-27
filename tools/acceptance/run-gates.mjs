#!/usr/bin/env node
/**
 * Automated acceptance gate runner. Runs every gate in order, captures each
 * command's log and exit code under `tests/artifacts/acceptance/<label>/`, and writes
 * a small `summary.txt` (UTF-8) for before/after comparison.
 *
 * Usage: node tools/acceptance/run-gates.mjs [label]
 *   label defaults to `after`; `before` was captured for the pre-move baseline.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const label = process.argv[2] || 'after';
const outDir = join(root, 'tests', 'artifacts', 'acceptance', label);
mkdirSync(outDir, { recursive: true });

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const gates = [
	{ name: 'compile', command: npm, args: ['run', 'compile'] },
	{ name: 'typecheck', command: npm, args: ['run', 'typecheck'] },
	{ name: 'lint', command: npm, args: ['run', 'lint'] },
	{ name: 'arch', command: npm, args: ['run', 'check:arch'] },
	{ name: 'test', command: 'npx', args: ['vitest', 'run'] },
	{ name: 'e2e', command: npm, args: ['run', 'test:e2e'] },
	{ name: 'docs', command: process.execPath, args: ['tools/docs-check.mjs'] },
	{ name: 'dsh-selftest', command: process.execPath, args: ['tests/dsh/selftest.mjs'] },
	{ name: 'layout', command: process.execPath, args: ['tools/check-layout.mjs'] },
	{ name: 'package', command: npm, args: ['run', 'package'] },
	{ name: 'package-dsh', command: npm, args: ['run', 'package:dsh'] },
	{ name: 'package-cli', command: npm, args: ['run', 'package:cli'] },
	{ name: 'package-check', command: process.execPath, args: ['tools/acceptance/check-package.mjs'] },
	{ name: 'cli-install', command: process.execPath, args: ['tools/acceptance/check-cli-install.mjs'] },
];

const shell = process.platform === 'win32';
const summary = [];
let failed = 0;
for (const gate of gates) {
	const started = Date.now();
	const result = spawnSync(gate.command, gate.args, {
		cwd: root,
		encoding: 'utf8',
		// npm/npx are .cmd shims on Windows and need a shell; a direct node.exe path with spaces must not use one.
		shell: shell && (gate.command === npm || gate.command === 'npx'),
		windowsHide: true,
		env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
		maxBuffer: 64 * 1024 * 1024,
	});
	const output = `${result.stdout || ''}${result.stderr || ''}`;
	writeFileSync(join(outDir, `${gate.name}.log`), output, 'utf8');
	const code = result.status ?? 1;
	if (code !== 0) failed++;
	const seconds = ((Date.now() - started) / 1000).toFixed(1);
	summary.push(`${gate.name} exit=${code} (${seconds}s)`);
	console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${gate.name} exit=${code} (${seconds}s)`);
}

writeFileSync(join(outDir, 'summary.txt'), `${summary.join('\n')}\n`, 'utf8');
console.log(`\n${failed === 0 ? '全部通过' : `${failed} 项失败`} → ${outDir}`);
process.exit(failed === 0 ? 0 : 1);
