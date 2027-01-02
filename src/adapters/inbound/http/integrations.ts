import { randomBytes } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { viewKindForPath } from '../../../application/standalone/index.js';
import { conversionPage, availableActions } from '../../../ui/conversion/page.js';

export type IntegrationView = 'drawcode' | 'treemd' | 'flowscope' | 'convert';
export interface Target {
	filePath: string;
	root: string;
	baseDir: string;
}
export interface OpenOptions extends Target {
	view: IntegrationView;
	readOnly: boolean;
}
interface Conversion extends Target {
	action: string;
	output?: string;
	profile?: string;
	signal?: AbortSignal;
}
interface Result { outputs: string[]; warnings: string[] }
interface Session {
	handle(req: IncomingMessage, res: ServerResponse, relativeUrl: string): Promise<void> | void;
	dispose(): void | Promise<void>;
}
interface Engine {
	createSession(options: OpenOptions): Promise<Session>;
	convert(options: Conversion): Promise<Result>;
	buildDiagram(options: Conversion): Promise<{ output: string }>;
}
async function engine(baseDir: string, name: IntegrationView | 'mdbook'): Promise<Engine> {
	const entry = join(baseDir, name, 'index.mjs');
	try {
		await stat(entry);
	} catch {
		throw new Error(`${name} 组件未安装，请使用包含分析组件的发行包或运行 npm run build:integrations。`);
	}
	return import(pathToFileURL(entry).href) as Promise<Engine>;
}

function reserved(path: string): boolean {
	return /(?:^|[\\/])\.(?:git|wispkit|wispkitview)(?:[\\/]|$)/i.test(path);
}

async function inspectTarget(input: Target) {
	const [root, filePath] = await Promise.all([realpath(input.root), realpath(input.filePath)]);
	const rel = relative(root, filePath);
	if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) { throw new Error('文件不在工作区内'); }
	const info = await stat(filePath);
	if (!info.isDirectory() && !info.isFile()) { throw new Error('仅支持文件或文件夹'); }
	return { root, filePath, directory: info.isDirectory(), protectedPath: reserved(filePath) };
}

let activeConversions = 0;
export async function convertIntegration(input: Conversion): Promise<Result> {
	const target = await inspectTarget(input);
	if (target.protectedPath || (input.output && reserved(resolve(target.root, input.output)))) {
		throw new Error('不能在应用或 Git 元数据目录执行转换');
	}
	if (!Object.prototype.hasOwnProperty.call(availableActions(target.filePath, target.directory), input.action)) {
		throw new Error('当前文件不支持此操作');
	}
	const options = { ...input, ...target };
	if (activeConversions >= 4) { throw new Error('转换任务已满，请在当前任务完成后重试'); }
	activeConversions++;
	try {
		if (input.action === 'drawio') {
			const { output } = await (await engine(input.baseDir, 'drawcode')).buildDiagram(options);
			return { outputs: [output], warnings: [] };
		}
		return await (await engine(input.baseDir, 'mdbook')).convert(options);
	} finally { activeConversions--; }
}

export function conversionParams(body: Record<string, unknown>) {
	const field = (key: string) => typeof body[key] === 'string' && body[key] ? body[key] : undefined;
	return { action: field('action') ?? '', profile: field('profile'), output: field('output') };
}

function json(res: ServerResponse, status: number, value: unknown) {
	res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
	res.end(JSON.stringify(value));
}

async function newSession(input: OpenOptions): Promise<Session> {
	const target = await inspectTarget(input);
	const options = { ...input, ...target, readOnly: input.readOnly || target.protectedPath };
	if (input.view !== 'convert') {
		if (target.directory || viewKindForPath(target.filePath) !== input.view) { throw new Error('文件类型与视图不匹配'); }
		return (await engine(input.baseDir, input.view)).createSession(options);
	}
	if (options.readOnly) { throw new Error('只读工作区不允许转换文件'); }
	let pending: AbortController | undefined;
	return {
		dispose() { pending?.abort(); },
		async handle(req, res, url) {
			const path = url.split('?')[0];
			if (path === '/' && req.method === 'GET') {
				res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
				res.end(conversionPage(target.filePath, target.directory, randomBytes(18).toString('hex')));
				return;
			}
			if (path !== '/convert' || req.method !== 'POST') { return json(res, 404, { error: 'Not Found' }); }
			if (pending) { return json(res, 409, { error: '转换任务进行中' }); }
			const controller = new AbortController();
			pending = controller;
			res.once('close', () => controller.abort());
			try {
				const chunks: Buffer[] = [];
				let size = 0;
				for await (const chunk of req.iterator({ destroyOnReturn: false })) {
					size += chunk.length;
					if (size > 32768) { req.resume(); return json(res, 413, { error: '请求体过大' }); }
					chunks.push(chunk);
				}
				const data = conversionParams(JSON.parse(Buffer.concat(chunks).toString('utf8')));
				json(res, 200, await convertIntegration({ ...options, ...data, signal: controller.signal }));
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) });
			} finally { pending = undefined; }
		},
	};
}

// A capability is scoped to one target. The host authenticates each request before dispatch.
export function integrationSessions(managedByEditor = false) {
	const sessions = new Map<string, { session: Session; root: string; timer: NodeJS.Timeout; release?: NodeJS.Timeout; active: number }>();
	let opening = 0;
	let closed = false;
	const drop = (id: string) => {
		const entry = sessions.get(id);
		if (!entry) { return; }
		sessions.delete(id);
		clearTimeout(entry.timer);
		clearTimeout(entry.release);
		void Promise.resolve().then(() => entry.session.dispose()).catch(() => undefined);
	};
	return {
		async open(options: OpenOptions, authorizedRoot = options.root) {
			if (closed || sessions.size + opening >= 64) { throw new Error('分析会话不可用，请关闭旧视图后重试'); }
			opening++;
			let session: Session;
			try { session = await newSession(options); } finally { opening--; }
			if (closed) { await session.dispose(); throw new Error('工作台已关闭'); }
			const id = randomBytes(24).toString('hex');
			const timer = setTimeout(() => {
				if (managedByEditor || sessions.get(id)?.active) { timer.refresh(); } else { drop(id); }
			}, 60 * 60 * 1000).unref();
			sessions.set(id, { session, root: authorizedRoot, timer, active: 0 });
			return `/integrations/${id}/`;
		},
		async dispatch(req: IncomingMessage, res: ServerResponse, url: URL, roots: readonly string[]) {
			const match = /^\/integrations\/([a-f0-9]{48})(\/.*)$/.exec(url.pathname);
			const entry = match && sessions.get(match[1]!);
			if (!entry || !roots.includes(entry.root)) { return json(res, 404, { error: '会话不可用，请重新打开文件' }); }
			res.setHeader('Referrer-Policy', 'no-referrer');
			res.setHeader('Cache-Control', 'no-store');
			res.setHeader('X-Content-Type-Options', 'nosniff');
			entry.timer.refresh();
			if (match[2] === '/_release' && req.method === 'POST') {
				// Delay disposal so a reload of the same URL can reclaim the session.
				if (!managedByEditor && !entry.release) {
					entry.release = setTimeout(() => drop(match[1]!), 5000).unref();
				}
				res.writeHead(204).end();
				return;
			}
			clearTimeout(entry.release);
			entry.release = undefined;
			entry.active++;
			try {
				await entry.session.handle(req, res, match[2] + url.search);
			} finally { entry.active--; }
		},
		dispose() { closed = true; for (const id of sessions.keys()) { drop(id); } },
	};
}
