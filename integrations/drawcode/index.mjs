import { readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createModelSlicer } from '../../submodules/drawcode/editors/vscode/src/slicer.ts';

const assets = new Map([
	['/', 'text/html'], ['/style.css', 'text/css'], ['/theme.css', 'text/css'],
	...['bridge', 'logic', 'cascade', 'groups', 'graph', 'main'].map(name => [`/${name}.js`, 'text/javascript']),
]);

function within(root, path) {
	const rel = relative(root, path);
	if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw Error('Drawcode: 路径在授权范围之外');
	return path;
}

function run(workerData, signal) {
	return new Promise((resolve, reject) => {
		signal?.throwIfAborted();
		const worker = new Worker(new URL('./worker.mjs', import.meta.url), {
			workerData, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 512 },
		});
		const stop = () => void worker.terminate();
		const timer = setTimeout(stop, 90_000);
		signal?.addEventListener('abort', stop, { once: true });
		worker.once('message', resolve);
		worker.once('error', reject);
		worker.once('exit', () => {
			clearTimeout(timer);
			signal?.removeEventListener('abort', stop);
			reject(Error('Drawcode: 解析任务已取消、超时或异常退出'));
		});
	});
}

async function inspect(root, file, signal) {
	within(root, await realpath(file));
	const info = await stat(file);
	if (!info.isFile() || info.size > 256 * 1024 * 1024) throw Error('Drawcode: 请选择不超过 256 MiB 的程序集文件');
	const { model, json } = await run({ file }, signal);
	const slicer = createModelSlicer(model);
	const init = slicer ? {
		type: 'init', sliced: true, model: slicer.initModel(), totals: slicer.totals,
		loadedModules: slicer.initiallyLoadedModules(), hasOrphans: slicer.hasOrphans(),
	} : { type: 'init', sliced: false, model };
	return { init, json, slicer };
}

function slice(slicer, query) {
	const request = query.get('type');
	const moduleId = query.get('moduleId');
	const kind = query.get('kind');
	const id = query.get('id');
	if (request === 'requestNode' && moduleId) return { type: 'slice', request, moduleId, ...slicer.moduleSlice(moduleId) };
	if (request === 'select' && id && kind) return { type: 'slice', request, kind, id, ...slicer.selectSlice(kind, id) };
	if (request === 'filter') {
		const text = query.get('query') ?? '';
		return { type: 'filterResult', query: text, ...slicer.filterSlice(text) };
	}
	return null;
}

// Sessions never write to the workspace. Exports are browser downloads, even in read-only hosts.
export async function createSession({ filePath, root }) {
	const base = await realpath(root);
	const file = within(base, await realpath(resolve(root, filePath)));
	if (!/\.(dll|so|out|a|o)$/i.test(file)) throw Error('Drawcode: 不支持的产物后缀');
	const controller = new AbortController();
	let pending;
	let busy = false;
	return {
		async handle(req, res, relativeUrl) {
			const [path, search] = relativeUrl.split('?');
			const send = (status, data, mime = 'text/plain') => {
				res.writeHead(status, { 'Content-Type': `${mime}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
				res.end(data);
			};
			if (controller.signal.aborted) return send(410, 'Session closed');
			if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');
			if (assets.has(path)) {
				if (path === '/') res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'");
				const asset = path === '/' ? 'index.html' : path.slice(1);
				return send(200, await readFile(new URL(asset, import.meta.url)), assets.get(path));
			}
			if (!['/model', '/slice', '/artifact.json'].includes(path)) return send(404, 'Not found');
			const query = new URLSearchParams(search);
			if (!pending || (!busy && path === '/model' && query.has('reload'))) {
				busy = true;
				pending = inspect(base, file, controller.signal).finally(() => { busy = false; });
			}
			try {
				const { init, slicer, json } = await pending;
				if (path === '/artifact.json') return send(200, json, 'application/json');
				const data = path === '/model' ? init : slicer && slice(slicer, query);
				if (!data) return send(400, 'Invalid slice');
				return send(200, JSON.stringify(data), 'application/json');
			} catch (error) {
				return send(422, error.message);
			}
		},
		dispose() { controller.abort(); pending = undefined; },
	};
}

const ignored = new Set(['node_modules', '.git', '.vs', '.vscode', 'bin', 'obj', 'dist']);

export async function buildDiagram({ filePath, root, output, signal }) {
	const base = await realpath(root);
	const input = within(base, await realpath(resolve(root, filePath)));
	const folder = (await stat(input)).isDirectory();
	const dest = output ? resolve(root, output) : folder ? join(input, `${basename(input)}.drawio`) : `${input}.drawio`;
	if (!dest.toLowerCase().endsWith('.drawio') || basename(dest).includes(':')) throw Error('Drawcode: 指定 .drawio 输出文件');
	const target = within(base, join(await realpath(dirname(dest)), basename(dest)));
	if (/(?:^|[\\/])\.(?:git|wispkit|wispkitview)(?:[\\/]|$)/i.test(target)) throw Error('Drawcode: 不允许输出到元数据目录');
	const sources = [];
	let bytes = 0;
	async function collect(path) {
		signal?.throwIfAborted();
		const file = within(base, await realpath(path));
		const info = await stat(file);
		if (info.isDirectory()) {
			for (const entry of await readdir(file, { withFileTypes: true })) {
				if (entry.isSymbolicLink() || ignored.has(entry.name)) continue;
				if (entry.isDirectory() || /\.(cs|c|h|cpp|hpp|cc|hh)$/i.test(entry.name)) await collect(join(file, entry.name));
			}
		} else if (info.isFile() && /\.(cs|c|h|cpp|hpp|cc|hh)$/i.test(file)) {
			bytes += info.size;
			if (bytes > 32 * 1024 * 1024 || sources.length >= 2000) throw Error('Drawcode: 源码超过 32 MiB 或 2000 个文件，请缩小选择范围');
			sources.push(file);
		}
	}
	await collect(input);
	if (!sources.length) throw Error('Drawcode: 未找到 C/C++ 或 C# 源码');
	const xml = await run({ sources: sources.sort(), base: folder ? input : dirname(input) }, signal);
	signal?.throwIfAborted();
	within(base, await realpath(dirname(target)));
	await writeFile(target, xml, { flag: 'wx' });
	return { output: target };
}
