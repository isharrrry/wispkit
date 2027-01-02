import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { createRequire as localRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path';
import { createPortableRepository } from './portable.mjs';
import { DatasetService, DatasetValidationError } from '../../submodules/flow-scope/src/application/dataset/index.ts';
import { PlotService } from '../../submodules/flow-scope/src/application/plot/index.ts';
import { rowsToCsv } from '../../submodules/flow-scope/src/application/export/index.ts';
import { version } from '../../submodules/flow-scope/package.json';

const mime = new Map([
	['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
	['.css', 'text/css; charset=utf-8'], ['.png', 'image/png'],
]);

function json(res, status, value) {
	res.setHeader('Content-Type', 'application/json; charset=utf-8');
	res.statusCode = status;
	res.end(JSON.stringify(value));
}

async function readQuery(req) {
	if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new DatasetValidationError('仅接受 JSON 请求');
	const chunks = [];
	let length = 0;
	for await (const chunk of req.iterator({ destroyOnReturn: false })) {
		length += chunk.length;
		if (length > 1024 * 1024) {
			req.resume();
			throw new DatasetValidationError('请求过大');
		}
		chunks.push(chunk);
	}
	const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
	if (!value || Array.isArray(value) || typeof value !== 'object') throw new DatasetValidationError('需要 JSON 对象');
	return value;
}

async function checkedFile(root, filePath) {
	const [dir, file] = await Promise.all([realpath(root), realpath(filePath)]);
	const rel = relative(dir, file);
	if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !(await stat(file)).isFile()) {
		throw new Error('FlowScope: 文件不在允许的根目录中');
	}
	// DuckDB's CSV/Parquet readers can interpret a path as a multi-file glob.
	if (/[?*\[]/.test(file)) throw new Error('FlowScope: 文件路径不能包含通配符');
	return file;
}

// The host authorizes a single file. Even a writable host session cannot
// upload, delete, browse the filesystem, execute scripts, or change the source.
export async function createSession({ filePath, root, portable = false }) {
	const sourcePath = await checkedFile(root, filePath);
	const fileName = basename(sourcePath);
	let dataDir;
	let repository;
	let closing;
	let opening;
	const pending = new Set();
	const dispose = () => closing ??= (async () => {
		await Promise.allSettled([...pending]);
		try {
			await repository?.close();
		} finally {
			if (dataDir) await rm(dataDir, { recursive: true, force: true, maxRetries: 3 });
		}
	})();
	try {
		if (!WISPKIT_PORTABLE_BUILD && !portable && process.env.WISPKIT_FLOWSCOPE_PORTABLE !== '1') {
			// Check before dynamic import: a failed initialization of a bundled
			// CommonJS module would otherwise leave a broken module in its cache.
			let available = false;
			try {
				localRequire(import.meta.url)('./duckdb.node');
				available = true;
			} catch (error) {
				if (!['MODULE_NOT_FOUND', 'ERR_DLOPEN_FAILED'].includes(error.code)) throw error;
			}
			if (available) {
				const { createDuckDbRepository } = await import('../../submodules/flow-scope/src/adapters/outbound/data/duckdb/duckdb-repository.ts');
				dataDir = await mkdtemp(join(tmpdir(), 'wispkit-flowscope-'));
				repository = await createDuckDbRepository({
					dataDir, threads: '2', memoryLimit: '512MB',
					// Literal imports preserve the lazy readers inside the esbuild bundle.
					matReader: async input => (await import('../../submodules/flow-scope/src/adapters/outbound/data/mat/read-mat.ts')).readMatFile(input),
					mdf4Reader: async input => (await import('../../submodules/flow-scope/src/adapters/outbound/data/mdf4/read-mdf4.ts')).readMdf4File(input),
				});
			}
		}
		if (!repository) {
			portable = true;
			repository = await createPortableRepository();
		}
	} catch (error) {
		await dispose();
		throw error;
	}
	const datasets = new DatasetService(repository);
	const plots = new PlotService({ catalog: repository, repository });
	async function open() {
		const format = await datasets.inferFormat(fileName);
		if (!format) throw new DatasetValidationError('不支持此数据格式');
		if (portable && !['csv', 'tsv'].includes(format.id)) throw new DatasetValidationError('当前环境没有 DuckDB 原生组件，兼容模式仅支持 CSV 和 TSV');
		const result = await datasets.importFile({ sourcePath, fileName, format: format.id, mode: 'external' });
		return result.id;
	}
	async function dispatch(req, res, url) {
		const path = url.split('?', 1)[0];
		const missing = () => json(res, 404, { error: { message: '未开放此接口' } });
		if (req.method === 'GET') {
			if (path === '/' || path === '/icon-192.png' || /^\/assets\/[\w-]+\.(js|css|png)$/.test(path)) {
				const asset = path === '/' ? '/index.html' : path;
				const bytes = await readFile(new URL(`./web${asset}`, import.meta.url));
				res.setHeader('Content-Type', mime.get(extname(asset)));
				res.setHeader('Referrer-Policy', 'no-referrer');
				res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'");
				return res.end(bytes);
			}
			if (path === '/api/health') return json(res, 200, { product: 'FlowScope', status: 'ok', version, portable });
			if (path === '/api/formats') {
				const formats = await datasets.listFormats();
				return json(res, 200, { formats: portable ? formats.filter(f => ['csv', 'tsv'].includes(f.id)) : formats });
			}
		}
		const catalog = req.method === 'GET' && path === '/api/datasets';
		const match = /^\/api\/datasets\/([a-z0-9-]+)(?:\/(query|stats|series|histogram|heatmap|export))?$/.exec(path);
		if (!catalog && (!match || req.method !== (match[2] ? 'POST' : 'GET') || !opening)) return missing();
		if (await checkedFile(root, sourcePath) !== sourcePath) throw new Error('文件路径已改变');
		const id = await (opening ??= open().catch(error => { opening = undefined; throw error; }));
		if (!catalog && match[1] !== id) return missing();
		if (req.method === 'GET') {
			const dataset = { ...await datasets.require(id) };
			delete dataset.sourcePath;
			return json(res, 200, catalog ? { datasets: [dataset] } : { dataset });
		}
		const input = await readQuery(req);
		switch (match[2]) {
			case 'query': return json(res, 200, await datasets.query(id, input));
			case 'stats': return json(res, 200, { stats: await datasets.stats(id, input) });
			case 'series': return json(res, 200, await plots.series(id, input));
			case 'histogram': return json(res, 200, await plots.histogram(id, input));
			case 'heatmap': return json(res, 200, await plots.heatmap(id, input));
			case 'export': {
				if (!['csv', 'json'].includes(input.format)) throw new DatasetValidationError('导出格式仅支持 CSV 和 JSON');
				const result = await datasets.export(id, input);
				if (result.format === 'json') return json(res, 200, result);
				res.setHeader('Content-Type', 'text/csv; charset=utf-8');
				res.setHeader('Content-Disposition', 'attachment; filename="data.csv"');
				return res.end(rowsToCsv(result.columns, result.rows));
			}
		}
	}
	async function handle(req, res, relativeUrl) {
		res.setHeader('Cache-Control', 'no-store');
		res.setHeader('X-Content-Type-Options', 'nosniff');
		if (closing) return json(res, 410, { error: { message: '分析会话已关闭' } });
		const task = dispatch(req, res, relativeUrl);
		pending.add(task);
		try {
			await task;
		} catch (error) {
			if (res.destroyed || res.headersSent) return;
			if (error.code === 'ENOENT') return json(res, 404, { error: { message: '文件不存在' } });
			const invalid = error instanceof DatasetValidationError || error instanceof SyntaxError;
			const hint = /\.mat$/i.test(fileName) ? '（MAT v5 需要 Python、NumPy 和 SciPy）' : '';
			const message = invalid ? error.message : `无法读取或分析数据，请检查文件格式与访问权限${hint}`;
			json(res, invalid ? 400 : 422, { error: { message } });
		} finally {
			pending.delete(task);
		}
	}
	return { handle, dispose };
}
