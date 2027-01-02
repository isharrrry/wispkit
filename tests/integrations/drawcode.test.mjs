import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { elf } from '../../integrations/drawcode/elf-fixture.mjs';
import test from 'node:test';
import { buildDiagram, createSession } from '../../out/integrations/drawcode/index.mjs';

async function workspace(t) {
	const dir = await mkdtemp(join(tmpdir(), 'wispkit-drawcode-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	return dir;
}

async function serve(t, root, filePath) {
	const session = await createSession({ filePath, root, readOnly: true });
	const server = createServer((req, res) => {
		if (req.url === '/') return res.end('<iframe width="1250" height="700" src="/view/1/"></iframe>');
		void session.handle(req, res, req.url.slice('/view/1'.length));
	});
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(() => { session.dispose(); server.close(); });
	const url = `http://127.0.0.1:${server.address().port}/view/1/`;
	return { url, session, get: path => fetch(url + path) };
}

test('ELF object, executable, shared object and ar archive: actual signal metadata via HTTP', async t => {
	const root = await workspace(t);
	const header = Buffer.from('!<arch>\n' + 'board.o/'.padEnd(16) + '0'.padEnd(12) + '0     0     100644  888       `\n');
	const archive = Buffer.concat([header, elf(1)]);
	for (const [file, data] of [['x.so', elf(3)], ['x.o', elf(1)], ['x.out', elf(2)], ['x.a', archive]]) {
		await writeFile(join(root, file), data);
		const { get, session } = await serve(t, root, file);
		const { model } = await (await get('model?open=1')).json();
		assert.equal(model.signals[0]?.name, 'voltage', JSON.stringify(model.diagnostics));
		assert.equal(model.info.path, file);
		assert.equal((await get('worker.mjs')).status, 404);
		session.dispose();
		assert.equal((await get('model')).status, 410);
	}
});

test('source and folder diagrams: same parser, no overwrite or output escape', async t => {
	const root = await workspace(t);
	const filePath = join(root, 'example');
	await cp('submodules/drawcode/examples/small/c', filePath, { recursive: true });
	const { output } = await buildDiagram({ root, filePath });
	const xml = await readFile(output, 'utf8');
	assert.match(xml, /<mxfile .*agent="drawcode"/);
	assert.match(xml, /value="adc"/);
	assert.match(xml, /value="dsp"/);
	const one = await buildDiagram({ root, filePath: join(filePath, 'adc.c') });
	assert.ok(one.output.endsWith('adc.c.drawio'));
	await assert.rejects(buildDiagram({ root, filePath, output }), { code: 'EEXIST' });
	await assert.rejects(buildDiagram({ root, filePath, output: 'abort.drawio', signal: AbortSignal.abort() }), { name: 'AbortError' });
	assert.ok(!existsSync(join(root, 'abort.drawio')));
	await assert.rejects(buildDiagram({ root: filePath, filePath, output: join(root, 'x.drawio') }), /授权范围/);
	await assert.rejects(createSession({ root: filePath, filePath: root }), /授权范围/);
});

test('invalid input yields diagnostic and refresh reloads bytes', async t => {
	const root = await workspace(t);
	const filePath = join(root, 'a.dll');
	await writeFile(filePath, 'not a library');
	const { get, url } = await serve(t, root, filePath);
	assert.match(await (await get('')).text(), /Drawcode 程序集视图/);
	assert.equal((await fetch(url + 'model', { method: 'POST' })).status, 405);
	const invalid = await (await get('artifact.json')).json();
	assert.equal(invalid.diagnostics[0].code, 'unknown-format');
	await writeFile(filePath, elf(1));
	assert.equal((await (await get('model?reload=1')).json()).model.info.format, 'elf');
});

test('PE/CLI: build and parse upstream sample, iframe and downloads', async t => {
	if (!existsSync('out/integrations/drawcode/metadata/drawcode-metadata.dll')) return t.skip('requires .NET 10 SDK');
	const root = await workspace(t);
	execFileSync('dotnet', ['build', resolve('submodules/drawcode/examples/small/cs/small-cs.csproj'),
		'--artifacts-path', join(root, 'artifacts'), '-o', root], { stdio: 'inherit' });
	const { get, url } = await serve(t, root, 'small-cs.dll');
	const model = await (await get('artifact.json')).json();
	assert.equal(model.info.format, 'pe-cli');
	assert.ok(model.modules.length >= 2 && model.signals.length, JSON.stringify(model.diagnostics));
	if (!process.env.DRAWCODE_BROWSER) return;
	const { chromium } = await import('playwright-core');
	const browser = await chromium.launch({ executablePath: process.env.DRAWCODE_BROWSER });
	try {
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		const errors = [];
		page.on('pageerror', e => errors.push(e.message));
		await page.goto(new URL('/', url).href);
		const frame = page.frameLocator('iframe');
		await frame.getByText('small-cs.dll', { exact: true }).first().waitFor();
		const checks = frame.locator('[data-key] input[type=checkbox]');
		await checks.first().check();
		for (const [format, suffix] of [['drawio', '.drawio'], ['mermaid', '.mmd'], ['markdown', '.md'], ['json', '.json']]) {
			if (format !== 'json') await frame.locator('#export-type').selectOption(format);
			const download = page.waitForEvent('download');
			await frame.locator(format === 'json' ? '#default-button' : '#export-button').click();
			const file = await download;
			assert.ok(file.suggestedFilename().endsWith(suffix));
			assert.ok((await readFile(await file.path())).length > 30);
		}
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});
