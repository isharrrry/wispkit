/**
 * wispkit-dsh Host 核心：把独立本地 Web 的 HTTP 路由（视图、文件、消息桥、资源树、存储器）
 * 挂载到 DSH webServer 的 `/wispkit` 前缀下。
 *
 * 安全边界：
 * - 路由总是经 DSH webServer 的 required 鉴权（会话未登录不可达）；
 * - 写请求额外做同源（Origin/Sec-Fetch-Site）校验，防跨站请求；
 * - 允许根 = DSH workspaceRegistry 里的工作区 + WISPKIT_ROOTS 环境变量；都没有时回退到插件自带 demo；
 * - 所有文件路径仍由 HTTP 层 realpath + 允许根白名单校验，写操作拒绝符号链接与保留目录。
 */
import { existsSync, realpathSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage } from 'node:http';
import { buildStandaloneRuntime } from '../../../../composition/standalone.js';
import { createRouter, type RouterDeps } from '../../http/router.js';
import type { StandaloneHttpConfig } from '../../../../application/standalone/index.js';
import type { MessageState } from '../../http/handlers/message.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = dirname(HERE);
const MEDIA_ROOT = join(PLUGIN_ROOT, 'media');
const DEMO_ROOT = join(PLUGIN_ROOT, 'demo');

interface ServiceHost {
	get?: (name: string) => unknown;
	[name: string]: unknown;
}

function serviceOf(ctx: unknown, name: string): unknown {
	if (ctx === null || typeof ctx !== 'object') {
		return undefined;
	}
	const host = ctx as ServiceHost;
	try {
		if (typeof host.get === 'function') {
			const value = host.get(name);
			if (value !== undefined && value !== null) {
				return value;
			}
		}
	} catch {
		/* 未注入时 ctx.get 可能抛错，继续尝试属性 */
	}
	try {
		return host[name];
	} catch {
		return undefined;
	}
}

interface EnvironmentStoreLike {
	get?: (id: string) => unknown;
	require?: (id: string) => unknown;
	mainDirectory?: (id: string) => unknown;
}

/** 从环境资源（DSH 0.4+ workspaceRegistry.environments）取目录路径；返回全部 dir 资源或主目录。 */
async function environmentPaths(registry: Record<string, unknown>, record: Record<string, unknown>): Promise<string[]> {
	const store = registry.environments as EnvironmentStoreLike | undefined;
	if (!store || typeof store !== 'object') {
		return [];
	}
	const id = record.defaultEnvironmentId;
	if (typeof id !== 'string' || !id) {
		return [];
	}
	const collect = (env: unknown): string[] => {
		if (!env || typeof env !== 'object') {
			return [];
		}
		const resources = (env as { resources?: unknown }).resources;
		if (!Array.isArray(resources)) {
			return [];
		}
		const paths: string[] = [];
		for (const resource of resources) {
			if (resource !== null && typeof resource === 'object') {
				const entry = resource as Record<string, unknown>;
				if ((entry.kind === undefined || entry.kind === 'dir') && typeof entry.path === 'string' && entry.path) {
					paths.push(entry.path);
				}
			}
		}
		return paths;
	};
	try {
		if (typeof store.get === 'function') {
			const paths = collect(await store.get(id));
			if (paths.length > 0) {
				return paths;
			}
		}
		if (typeof store.require === 'function') {
			const paths = collect(await store.require(id));
			if (paths.length > 0) {
				return paths;
			}
		}
		if (typeof store.mainDirectory === 'function') {
			const directory = await store.mainDirectory(id);
			if (typeof directory === 'string' && directory) {
				return [directory];
			}
		}
	} catch {
		/* 环境不存在或接口变化时忽略该工作区 */
	}
	return [];
}

/** 从 workspaceRegistry 读工作区路径列表（兼容旧 path/root/folder、DSH 0.4 environments 资源与同步/异步 list）。 */
async function workspacePaths(ctx: unknown): Promise<string[]> {
	const registry = serviceOf(ctx, 'workspaceRegistry') as {
		list?: () => unknown;
		workspaces?: unknown;
		environments?: unknown;
	} | undefined;
	if (!registry) {
		return [];
	}
	let raw: unknown;
	try {
		if (typeof registry.list === 'function') {
			raw = await registry.list();
		} else if (Array.isArray(registry.workspaces)) {
			raw = registry.workspaces;
		}
	} catch {
		return [];
	}
	if (!Array.isArray(raw)) {
		return [];
	}
	const out: string[] = [];
	for (const item of raw) {
		if (typeof item === 'string' && item) {
			out.push(item);
		} else if (item !== null && typeof item === 'object') {
			const record = item as Record<string, unknown>;
			let matched = false;
			for (const key of ['path', 'root', 'folder']) {
				if (typeof record[key] === 'string' && record[key]) {
					out.push(record[key] as string);
					matched = true;
					break;
				}
			}
			if (!matched) {
				out.push(...await environmentPaths(registry as Record<string, unknown>, record));
			}
		}
	}
	return out;
}

/** 解析允许根：WISPKIT_ROOTS 环境变量 + DSH 工作区 + 插件自带 demo 回退（canonical 目录）。 */
export async function resolveAllowedRoots(
	ctx: unknown,
	env: NodeJS.ProcessEnv = process.env,
	demoRoot: string = DEMO_ROOT,
): Promise<string[]> {
	const candidates: string[] = [];
	const raw = String(env.WISPKIT_ROOTS || env.WISPKIT_ROOT || '').trim();
	if (raw) {
		for (const item of raw.split(/[;\r\n]+/)) {
			if (item.trim()) {
				candidates.push(item.trim());
			}
		}
	}
	candidates.push(...await workspacePaths(ctx));

	const roots: string[] = [];
	const addRoot = async (candidate: string): Promise<void> => {
		try {
			const absolute = resolve(candidate);
			const canonical = await realpath(absolute);
			const info = await stat(canonical);
			if (info.isDirectory() && !roots.includes(canonical)) {
				roots.push(canonical);
			}
		} catch {
			/* 不存在/不可访问的根忽略 */
		}
	};
	for (const candidate of candidates) {
		await addRoot(candidate);
	}
	if (roots.length === 0) {
		await addRoot(demoRoot);
	}
	if (roots.length === 0 && existsSync(demoRoot)) {
		try {
			roots.push(await realpath(resolve(demoRoot)));
		} catch {
			/* demo 已存在但 realpath 失败时保持空列表，交给调用方报错 */
		}
	}
	return roots;
}

/** DSH 写请求的额外同源校验（GET/HEAD 依赖 DSH webServer 的 required 会话鉴权）。 */
export function dshAuthorize(req: IncomingMessage, _url: URL): string | undefined {
	const method = (req.method ?? 'GET').toUpperCase();
	if (method === 'GET' || method === 'HEAD') {
		return undefined;
	}
	const host = req.headers.host ?? '';
	const origin = Array.isArray(req.headers.origin) ? req.headers.origin[0] : req.headers.origin;
	if (origin) {
		try {
			if (new URL(origin).host !== host) {
				return `Origin 与 Host 不一致：${origin} vs ${host}`;
			}
		} catch {
			return `非法 Origin：${origin}`;
		}
	}
	const fetchSite = Array.isArray(req.headers['sec-fetch-site']) ? req.headers['sec-fetch-site'][0] : req.headers['sec-fetch-site'];
	if (fetchSite === 'cross-site') {
		return '拒绝跨站请求';
	}
	return undefined;
}

export interface WispkitHostOptions {
	readonly mediaRoot?: string;
	readonly demoRoot?: string;
	readonly env?: NodeJS.ProcessEnv;
}

/** 创建挂载在 `/wispkit` 前缀下的 Node 请求处理函数（测试与 registerRoutes 共用）。 */
export function createWispkitHandler(ctx: unknown, options: WispkitHostOptions = {}) {
	const mediaRoot = options.mediaRoot ?? MEDIA_ROOT;
	const demoRoot = options.demoRoot ?? DEMO_ROOT;
	const canonicalDemoRoot = (() => {
		try { return realpathSync.native(demoRoot); } catch { return demoRoot; }
	})();
	const runtime = buildStandaloneRuntime(process.platform);
	const config: StandaloneHttpConfig = {
		platform: process.platform,
		host: '127.0.0.1',
		port: 0,
		root: demoRoot,
		token: '',
		open: false,
		mediaRoot,
		basePath: '/wispkit',
		inlineHtml: true,
	};
	const state: MessageState = { clipboard: undefined, compareRoots: {} };
	let cachedRoots: { at: number; roots: string[] } | undefined;
	const roots = async (): Promise<string[]> => {
		if (cachedRoots !== undefined && Date.now() - cachedRoots.at < 1000) {
			return cachedRoots.roots;
		}
		const resolved = await resolveAllowedRoots(ctx, options.env ?? process.env, demoRoot);
		cachedRoots = { at: Date.now(), roots: resolved };
		return resolved;
	};
	const deps: RouterDeps = {
		runtime,
		config,
		realRoot: canonicalDemoRoot,
		roots,
		state,
		authorize: dshAuthorize,
		enforceTokenAuth: false,
		fallbackRoot: canonicalDemoRoot,
	};
	const router = createRouter(deps);
	const handle = async (req: IncomingMessage, res: import('node:http').ServerResponse): Promise<void> => {
		const original = req.url ?? '/';
		const parsed = new URL(original, 'http://127.0.0.1');
		// 归一化后的路径必须仍在本前缀下（挡住 /wispkit/../api/... 这类穿越到其他路由的请求）。
		if (parsed.pathname !== '/wispkit' && !parsed.pathname.startsWith('/wispkit/')) {
			res.statusCode = 404;
			res.setHeader('Content-Type', 'application/json; charset=utf-8');
			res.setHeader('Cache-Control', 'no-store');
			res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
			return;
		}
		let subPath = parsed.pathname;
		if (subPath === '/wispkit') {
			subPath = '/';
		} else if (subPath.startsWith('/wispkit/')) {
			subPath = subPath.slice('/wispkit'.length);
		}
		if (subPath === '/' || subPath === '/index.html') {
			res.statusCode = 200;
			res.setHeader('Content-Type', 'application/json; charset=utf-8');
			res.setHeader('Cache-Control', 'no-store');
			res.end(JSON.stringify({
				ok: true,
				name: 'wispkit-dsh',
				base: '/wispkit',
				endpoints: ['/wispkit/view', '/wispkit/file', '/wispkit/api/health', '/wispkit/api/resource-tree', '/wispkit/api/storage', '/wispkit/api/integrations/convert'],
			}));
			req.url = original;
			return;
		}
		req.url = `${subPath}${parsed.search}`;
		try {
			await router(req, res);
		} finally {
			req.url = original;
		}
	};
	return Object.assign(handle, { dispose: router.dispose });
}

export function registerRoutes(ctx: { effect: (fn: () => unknown, label?: string) => unknown; webServer: { register: (route: unknown) => unknown } }, options: WispkitHostOptions = {}): void {
	const handler = createWispkitHandler(ctx, options);
	ctx.effect(() => handler.dispose, 'wispkit-dsh: analysis sessions');
	ctx.effect(() => ctx.webServer.register({
		kind: 'prefix',
		path: '/wispkit',
		handler,
	}), 'wispkit-dsh: routes');
}

export const name = 'wispkit-dsh';
export const inject = ['webServer'];

export function apply(ctx: Parameters<typeof registerRoutes>[0]): void {
	registerRoutes(ctx);
}
