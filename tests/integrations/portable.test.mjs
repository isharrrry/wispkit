import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const { createSession } = await import(process.env.FLOWSCOPE_PORTABLE_TEST
	? '../../out/flowscope-portable-test/index.mjs' : '../../out/integrations/flowscope/index.mjs');

async function fixture(t, data, extension = 'csv') {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-small-table-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const filePath = join(root, `数据.${extension}`);
	await writeFile(filePath, data);
	const session = await createSession({ root, filePath, readOnly: true, portable: true });
	const server = createServer((req, res) => session.handle(req, res, req.url));
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(async () => { server.close(); server.closeAllConnections(); await session.dispose(); });
	const origin = `http://127.0.0.1:${server.address().port}`;
	const url = `${origin}/api/datasets`;
	const response = await fetch(url);
	const { datasets, error } = await response.json();
	const dataset = datasets?.[0];
	async function post(route, input) {
		const res = await fetch(`${url}/${dataset.id}/${route}`, {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
		});
		const result = await res.json();
		assert.equal(res.status, 200, result.error?.message);
		return result;
	}
	return { dataset, origin, error, status: response.status, post };
}

test('portable CSV: quoted multiline, duplicate fields, typed filters, paging, stats and bins', async t => {
	const { dataset, post, error } = await fixture(t, '\uFEFFtime,speed,ok,label,label\r\n\r\n' +
		'0,1,true,"A, ""quote""\nline",x\r\n1,2,false,B,y\r\n2,3,true,beta,z\r\n3,,true,,\r\n4,NaN,false,C,w');
	assert.equal(error, undefined);
	assert.equal(dataset.tables[0].rowCount, 5);
	assert.deepEqual(dataset.tables[0].columns.map(c => c.kind), ['number', 'number', 'boolean', 'string', 'string']);
	assert.deepEqual((await post('query', { limit: 1 })).rows, [[0, 1, true, 'A, "quote"\nline', 'x']]);
	const result = await post('query', { columns: ['time', 'label_2'], filters: [{ column: 'label', op: 'starts_with', value: 'B' }],
		sort: [{ column: 'time', direction: 'desc' }], limit: 1, offset: 1 });
	assert.equal(result.total, 2);
	assert.deepEqual(result.rows, [[1, 'y']]);
	const { stats: [s] } = await post('stats', { columns: ['speed'] });
	assert.deepEqual([s.min, s.max, s.count, s.mean, s.median, s.nanCount, s.nullCount], [1, 3, 3, 2, 2, 1, 1]);
	assert.deepEqual((await post('histogram', { column: 'speed', bins: 2 })).counts, [1, 2]);
	assert.deepEqual((await post('heatmap', { x: 'time', y: 'speed', binsX: 2, binsY: 2 })).counts, [[1, 0], [0, 2]]);
	const filters = [{ column: 'ok', op: 'eq', value: true }, { column: 'speed', op: 'not_null' }];
	assert.deepEqual((await post('series', { y: 'speed', filters })).x, [0, 2]);
	assert.deepEqual((await post('export', { format: 'json', columns: ['time'], filters })).rows, [[0], [2]]);
});

test('portable TSV: datetime axis, sparse values and headerless input', async t => {
	const { post } = await fixture(t, 'when\tvalue\n2026-01-01\t-1.25e2\n2026-01-02\t\n2026-01-03\t4\n', 'tsv');
	const series = await post('series', { x: 'when', y: 'value' });
	assert.equal(series.xKind, 'datetime');
	assert.equal(series.x[0], Date.UTC(2026, 0, 1));
	assert.deepEqual(series.y, [-125, null, 4]);
	const table = await fixture(t, '1,2\n3,4');
	assert.deepEqual((await table.post('query', {})).rows, [[1, 2], [3, 4]]);
});

test('portable series: upstream peak envelope, scatter, global ranges, precise zoom and empty viewport', async t => {
	const { post } = await fixture(t, 't,y\n' + Array.from({ length: 500 }, (_, i) => `${i},${i === 139 ? 9999 : i}`).join('\n'));
	const q = { x: 't', y: 'y', points: 20 };
	const line = await post('series', q);
	assert.equal(line.resolution, 'envelope');
	assert.ok(line.y.includes(9999));
	assert.ok(line.returnedCount <= 20);
	assert.ok((await post('series', { ...q, kind: 'scatter' })).returnedCount <= 20);
	const zoom = await post('series', { ...q, xMin: 1, xMax: 3 });
	assert.deepEqual(zoom.y, [1, 2, 3]);
	assert.deepEqual([zoom.totalRawCount, zoom.rawCount, zoom.yMax, zoom.xMax], [500, 3, 9999, 499]);
	assert.equal((await post('series', { ...q, xMin: 510, xMax: 530 })).resolution, 'empty');
});

test('portable mode rejects unsupported, malformed, non-UTF8 and oversized sources with a clear reason', async t => {
	for (const [data, extension, reason] of [['binary', 'parquet', /CSV.*TSV/], ['x,y\n1,"a', 'csv', /引号/],
		['a,b\n1', 'csv', /列数/], [Buffer.from([255]), 'csv', /UTF-8/], ['x\n' + '1\n'.repeat(50001), 'csv', /50000/],
		[Buffer.alloc(4 * 1024 * 1024 + 1), 'csv', /4 MiB/]]) {
		const { status, error } = await fixture(t, data, extension);
		assert.equal(status, 400);
		assert.match(error.message, reason);
	}
});

test('portable Vue workbench renders the selected CSV on a narrow touch viewport', { skip: !process.env.FLOWSCOPE_BROWSER }, async t => {
	const { chromium } = await import('playwright-core');
	const { origin } = await fixture(t, 'time,speed\n0,12\n1,20\n2,32');
	const browser = await chromium.launch({ executablePath: process.env.FLOWSCOPE_BROWSER });
	t.after(() => browser.close());
	const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
	page.setDefaultTimeout(8000);
	const errors = [];
	page.on('pageerror', e => errors.push(e.message));
	const plotted = page.waitForResponse(r => r.url().endsWith('/series'));
	await page.goto(origin);
	await page.getByTestId('plot-canvas').first().waitFor();
	assert.deepEqual((await (await plotted).json()).y, [12, 20, 32]);
	assert.deepEqual(errors, []);
});
