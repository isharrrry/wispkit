import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSession } from '../../out/integrations/flowscope/index.mjs';

async function fixture(t, open = createSession, portable = false, csv = 'time,speed\n0,22\n1,33\n2,44\n') {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-flow-test-'));
	const filePath = join(root, '测试 data.csv');
	await writeFile(filePath, csv);
	const session = await open({ filePath, root, readOnly: true, portable });
	const server = createServer((req, res) => {
		if (req.url === '/') {
			res.setHeader('content-type', 'text/html');
			return res.end('<iframe src="/nested/flow/" width="1200" height="800"></iframe>');
		}
		if (!req.url.startsWith('/nested/flow/')) return res.writeHead(404).end();
		if (req.url === '/nested/flow/_release' && req.method === 'POST') return res.writeHead(204).end();
		return session.handle(req, res, req.url.slice('/nested/flow'.length));
	});
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(async () => {
		server.close();
		await session.dispose();
		await rm(root, { recursive: true, force: true });
	});
	const origin = `http://127.0.0.1:${server.address().port}`;
	const get = (path, init) => fetch(`${origin}/nested/flow/${path}`, init);
	const post = (path, body = {}) => get(path, {
		method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
	});
	return { root, filePath, session, origin, get, post };
}

test('FlowScope: mounted assets, one external file, table, statistics, plot and downloads', async t => {
	const { get, post, filePath, session } = await fixture(t);
	const html = await (await get('?embed=1')).text();
	const script = html.match(/src="\.\/(assets\/[^"/]+\.js)"/)[1];
	assert.equal((await get(script)).status, 200);
	const { datasets } = await (await get('api/datasets')).json();
	assert.equal(datasets.length, 1);
	assert.equal(datasets[0].name, '测试 data.csv');
	assert.equal(datasets[0].sourceMode, 'external');
	assert.equal(datasets[0].sourcePath, undefined);
	const base = `api/datasets/${datasets[0].id}`;
	const query = await (await post(`${base}/query`, { limit: 2 })).json();
	assert.deepEqual(query.rows, [[0, 22], [1, 33]]);
	const stats = await (await post(`${base}/stats`, { columns: ['speed'] })).json();
	assert.equal(stats.stats[0].max, 44);
	const series = await (await post(`${base}/series`, { x: 'time', y: 'speed' })).json();
	assert.deepEqual(series.y, [22, 33, 44]);
	const histogram = await (await post(`${base}/histogram`, { column: 'speed' })).json();
	assert.equal(histogram.count, 3);
	const heatmap = await (await post(`${base}/heatmap`, { x: 'time', y: 'speed' })).json();
	assert.equal(heatmap.total, 3);
	assert.match(await (await post(`${base}/export`, { format: 'csv' })).text(), /1,33/);
	assert.equal((await post(`${base}/query`, { columns: ['missing'] })).status, 400);
	for (const path of ['api/fs/roots', 'api/plugins', 'api/mcp/info', 'index.mjs', 'assets/duckdb.node']) {
		assert.equal((await get(path)).status, 404, path);
	}
	for (const path of ['api/scripts/run', 'api/datasets/open-path', 'api/datasets', 'api/datasets/other/query']) {
		assert.equal((await post(path, { path: filePath })).status, 404, path);
	}
	assert.equal((await get(base, { method: 'DELETE' })).status, 404);
	assert.equal(await readFile(filePath, 'utf8'), 'time,speed\n0,22\n1,33\n2,44\n');
	await session.dispose();
	assert.equal((await get('api/datasets')).status, 410);
});

test('FlowScope: plot overview uses a bounded envelope and zoom retrieves raw samples', async t => {
	const csv = 'time,speed\n' + Array.from({ length: 12000 }, (_, i) => `${i},${i === 45 ? 1000 : i % 10}`).join('\n');
	const { get, post } = await fixture(t, createSession, false, csv);
	const { datasets } = await (await get('api/datasets')).json();
	const endpoint = `api/datasets/${datasets[0].id}/series`;
	const params = { x: 'time', y: 'speed', points: 800 };
	const overview = await (await post(endpoint, params)).json();
	assert.equal(overview.resolution, 'envelope');
	assert.ok(overview.y.length <= params.points);
	assert.ok(overview.y.includes(1000));
	const zoom = await (await post(endpoint, { ...params, xMin: 44, xMax: 46 })).json();
	assert.equal(zoom.resolution, 'raw');
	assert.deepEqual(zoom.y, [4, 1000, 6]);
});

async function checkFormat(root, filePath, format) {
	const session = await createSession({ filePath, root });
	const server = createServer((req, res) => session.handle(req, res, req.url));
	try {
		await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
		const response = await fetch(`http://127.0.0.1:${server.address().port}/api/datasets`);
		const result = await response.json();
		assert.equal(response.status, 200, `${format}: ${JSON.stringify(result.error)}`);
		assert.equal(result.datasets[0].format, format);
		assert.ok(result.datasets[0].tables.length);
	} finally {
		server.close();
		await session.dispose();
	}
}

test('FlowScope: root boundary and real TSV, MDF4, MAT v7.3, Parquet files', async t => {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-flow-formats-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const upstream = new URL('../../submodules/flow-scope/', import.meta.url);
	const mf4 = fileURLToPath(new URL('tests/fixtures/mdf4/sample.mf4', upstream));
	await assert.rejects(createSession({ filePath: mf4, root }));
	await checkFormat(fileURLToPath(upstream), mf4, 'mdf4');
	const tsv = join(root, 'sample.tsv');
	await writeFile(tsv, 'time\tspeed\n0\t22\n1\t33\n2\t44\n');
	await checkFormat(root, tsv, 'tsv');
	const mat = join(root, 'sample.mat');
	const { default: h5 } = await import(new URL('node_modules/h5wasm/dist/node/hdf5_hl.js', upstream));
	await h5.ready;
	const file = new h5.File(mat, 'w');
	try {
		file.create_dataset({ name: 'matrix', data: new Float64Array([1, 2, 3, 4]), shape: [2, 2], dtype: '<d' })
			.create_attribute('MATLAB_class', 'double');
	} finally {
		file.close();
	}
	await checkFormat(root, mat, 'mat');
	const parquet = join(root, 'sample.parquet');
	const { DuckDBInstance } = createRequire(new URL('package.json', upstream))('@duckdb/node-api');
	const db = await DuckDBInstance.create(':memory:');
	const connection = await db.connect();
	try {
		await connection.run(`COPY (SELECT 1 AS x, 2 AS y) TO '${parquet.replaceAll("'", "''")}' (FORMAT PARQUET)`);
	} finally {
		connection.closeSync();
		db.closeSync();
	}
	await checkFormat(root, parquet, 'parquet');
});

test('FlowScope: without native files the self-contained JS switches to CSV/TSV', async t => {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-flow-js-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const entry = join(root, 'index.mjs');
	await copyFile(new URL('../../out/integrations/flowscope/index.mjs', import.meta.url), entry);
	const { get } = await fixture(t, (await import(pathToFileURL(entry))).createSession);
	assert.equal((await (await get('api/health')).json()).portable, true);
	const { formats } = await (await get('api/formats')).json();
	assert.deepEqual(formats.map(item => item.id), ['csv', 'tsv']);
	assert.equal((await (await get('api/datasets')).json()).datasets[0].name, '测试 data.csv');
});

async function verifyIframe(t, portable) {
	const { chromium } = await import('playwright-core');
	const { origin } = await fixture(t, createSession, portable);
	const browser = await chromium.launch({ executablePath: process.env.FLOWSCOPE_BROWSER });
	t.after(() => browser.close());
	const page = await browser.newPage();
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	page.on('response', response => { if (!response.ok()) errors.push(response.url()); });
	const plot = page.waitForResponse(response => response.url().endsWith('/series'));
	await page.goto(origin);
	const frame = page.frameLocator('iframe');
	await frame.getByTestId('plot-canvas').first().waitFor();
	assert.equal((await frame.getByTestId('connection-status').textContent()).includes('兼容模式'), portable);
	assert.deepEqual((await (await plot).json()).y, [22, 33, 44]);
	assert.equal(await frame.getByTestId('dataset-item').count(), 1);
	assert.equal(await frame.getByRole('tab').count(), 3);
	assert.equal(await frame.getByTestId('sidebar-open-local-button').count(), 0);
	await frame.getByRole('tab', { name: '数据表' }).click();
	await frame.getByText('33', { exact: true }).first().waitFor();
	const released = page.waitForRequest(request => request.url().endsWith('/nested/flow/_release') && request.method() === 'POST');
	await page.locator('iframe').evaluate(element => element.remove());
	await released;
	assert.deepEqual(errors, []);
}

for (const portable of [false, true]) {
	test(`FlowScope: real iframe automatically opens and plots the selected file (portable=${portable})`,
		{ skip: !process.env.FLOWSCOPE_BROWSER }, t => verifyIframe(t, portable));
}

test('FlowScope: host theme changes recolor the same canvas and table without refetching',
	{ skip: !process.env.FLOWSCOPE_BROWSER }, async t => {
		const { chromium } = await import('playwright-core');
		const rows = Array.from({ length: 201 }, (_, i) => `${i},${Math.round(100 + 30 * Math.sin(i / 12) + 6 * Math.sin(i / 2))}`);
		const { origin } = await fixture(t, createSession, false, `time,speed\n${rows.join('\n')}`);
		const browser = await chromium.launch({ executablePath: process.env.FLOWSCOPE_BROWSER });
		t.after(() => browser.close());
		const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, colorScheme: 'dark' });
		const shots = fileURLToPath(new URL('../artifacts/flowscope-theme/', import.meta.url));
		await mkdir(shots, { recursive: true });
		const errors = [];
		page.on('pageerror', error => errors.push(error.message));
		let plots = 0;
		page.on('request', request => { if (request.url().endsWith('/series')) plots++; });
		await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html',
			body: '<body style="margin:0"><iframe style="width:100%;height:100%;border:0" src="/nested/flow/?theme=light"></iframe>' }));
		await page.goto(origin);
		const frame = page.frameLocator('iframe');
		const canvas = frame.getByTestId('plot-canvas').first();
		await canvas.waitFor();
		const initial = await canvas.elementHandle();
		const send = mode => page.locator('iframe').evaluate((node, mode) => {
			node.contentWindow.postMessage({ type: 'wispkit.theme', mode }, location.origin);
		}, mode);
		const check = async (mode, background, line, name = mode) => {
			await frame.locator(`html[data-theme="${mode}"]`).waitFor({ timeout: 3000 });
			await page.waitForFunction(({ node, background, line }) => {
				const pixels = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
				if (!background.every((channel, i) => pixels[i] === channel)) return false;
				for (let i = 0; i < pixels.length; i += 4) {
					if (line.every((channel, j) => Math.abs(pixels[i + j] - channel) < 3)) return true;
				}
				return false;
			}, { node: initial, background, line }, { timeout: 4000 });
			assert.equal(await initial.evaluate(node => node.isConnected), true);
			assert.equal(await frame.locator('html').evaluate(el => getComputedStyle(el).colorScheme), mode);
			await page.screenshot({ path: join(shots, `${name}.png`), animations: 'disabled' });
		};
		await check('light', [255, 255, 255], [0, 117, 98]);
		await canvas.evaluate(() => {
			const data = { type: 'wispkit.theme', mode: 'dark' };
			window.dispatchEvent(new MessageEvent('message', { data, source: parent, origin: 'https://example.org' }));
			window.dispatchEvent(new MessageEvent('message', { data, source: window, origin: location.origin }));
		});
		assert.equal(await frame.locator('html').getAttribute('data-theme'), 'light');
		await send('dark');
		await check('dark', [12, 23, 32], [99, 235, 195]);
		assert.equal(plots, 1);
		await frame.getByTestId('chart-type-heatmap').click();
		await check('dark', [12, 23, 32], [246, 244, 205], 'heatmap-dark');
		await canvas.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
			source: parent, origin: 'vscode-webview://a2b5c0-eee', data: { type: 'wispkit.theme', mode: 'light' },
		})));
		await check('light', [255, 255, 255], [13, 58, 91], 'heatmap-light');
		await send('dark');
		await frame.getByRole('tab', { name: '数据表' }).click();
		await frame.locator('.data-table td').first().waitFor();
		await send('light');
		await frame.locator('html[data-theme="light"]').waitFor();
		assert.equal(await frame.locator('.table-scroll').first().evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
		await page.screenshot({ path: join(shots, 'table-light.png'), animations: 'disabled' });
		await page.goto(`${origin}/nested/flow/`);
		await page.locator('html[data-theme="dark"]').waitFor();
		await page.emulateMedia({ colorScheme: 'light' });
		await page.locator('html[data-theme="light"]').waitFor();
		assert.deepEqual(errors, []);
	});
