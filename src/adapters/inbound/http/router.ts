import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { conversionParams, convertIntegration, integrationSessions } from './integrations.js';
import { FileAccessError, isInside, type StandaloneHttpConfig, type StandaloneRuntime } from '../../../application/standalone/index.js';
import { authorizeRequest } from './middleware/auth.js';
import { resolveAllowedPath } from './middleware/path-guard.js';
import { handleAsset } from './handlers/assets.js';
import { handleDiff } from './handlers/diff.js';
import { handleFile } from './handlers/file.js';
import { handleResourceTreeRead, handleResourceTreeWrite } from './handlers/resource-tree.js';
import { handleMessage, type MessageState } from './handlers/message.js';
import { handleTree } from './handlers/tree.js';
import { handleWispkitView } from './handlers/wispkit-view.js';
import { renderAndroidShellPage, renderShellPage, renderViewErrorPage, renderViewForKind } from './handlers/view.js';
import { presentError } from './presenters.js';
import { jsonResponse, prefixed, textResponse, type HttpContext, type HttpResponse } from './types.js';
import { ResolveView } from '../../../application/standalone/index.js';

export interface RouterDeps {
	readonly runtime: StandaloneRuntime;
	readonly config: StandaloneHttpConfig;
	readonly realRoot: string;
	/** 允许根列表或每次请求动态解析（DSH 从 workspaceRegistry 读取）。 */
	readonly roots?: readonly string[] | (() => Promise<readonly string[]>);
	/** 共享跨请求状态（DSH 每次请求构建 router 时传入；独立 Web 自动创建）。 */
	readonly state?: MessageState;
	/** 自定义鉴权（DSH 复用 DSH 会话并加同源校验）；返回字符串表示拒绝。 */
	readonly authorize?: (req: IncomingMessage, url: URL) => string | undefined;
	/** 为 false 时跳过独立 Web 的 wispkit_token 校验（未提供 authorize 时使用）。 */
	readonly enforceTokenAuth?: boolean;
	/** DSH 没有工作区时回退的演示根（canonical）；/api/health 用它标记 usingFallbackRoot。 */
	readonly fallbackRoot?: string;
}

/** 请求体字节上限：足够 Markdown 保存与资源树导入，防止无界缓冲。 */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

class BodyTooLargeError extends Error {
	public constructor() {
		super('请求体过大');
		this.name = 'BodyTooLargeError';
	}
}

/** 读取并解析 JSON 请求体（非 JSON 返回 undefined；超上限抛 BodyTooLargeError）。 */
async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
	const chunks: Buffer[] = [];
	let total = 0;
	for await (const chunk of req) {
		total += (chunk as Buffer).length;
		if (total > MAX_BODY_BYTES) {
			throw new BodyTooLargeError();
		}
		chunks.push(chunk as Buffer);
	}
	const raw = Buffer.concat(chunks).toString('utf8');
	if (!raw.trim()) {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

async function readRoots(deps: RouterDeps): Promise<readonly string[]> {
	let raw: readonly string[];
	if (typeof deps.roots === 'function') {
		try {
			raw = await deps.roots();
		} catch {
			raw = [];
		}
	} else if (deps.roots !== undefined) {
		raw = deps.roots;
	} else {
		raw = [deps.realRoot];
	}
	const extraRoots = deps.config.extraRoots;
	if (Array.isArray(extraRoots) && extraRoots.length > 0) {
		raw = [...raw, ...extraRoots];
	}
	const unique: string[] = [];
	for (const item of raw) {
		if (typeof item === 'string' && item.length > 0 && !unique.includes(item)) {
			unique.push(item);
		}
	}
	if (unique.length === 0 && deps.realRoot) {
		unique.push(deps.realRoot);
	}
	return unique;
}

/** 该路径（已 realpath）是否落在任一允许根内；用于推导当前请求的工作区根。 */
function rootContaining(runtime: StandaloneRuntime, roots: readonly string[], candidate: string): string | undefined {
	let best: string | undefined;
	for (const root of roots) {
		if (!isInside(root, candidate, runtime.pathOps)) {
			continue;
		}
		if (best === undefined || root.length > best.length) {
			best = root;
		}
	}
	return best;
}

/** 按 query.root 或目标路径推导本次请求的主根（realRoot）。 */
async function selectRealRoot(
	deps: RouterDeps,
	roots: readonly string[],
	query: URLSearchParams,
): Promise<string> {
	const hint = query.get('root');
	if (hint) {
		try {
			const canonical = await deps.runtime.fileSystem.realpath(hint);
			if (roots.includes(canonical)) {
				return canonical;
			}
			// `root` 可以是允许根内的子目录：Android 的副本 / 压缩包 / 原路径工作区与
			// 资源树按工作区存储都依赖它（`<workspace>/.WispkitView/resource-tree.json`）。
			// 仍必须落在允许根内，越界提示被忽略并回退到其他线索。
			if (rootContaining(deps.runtime, roots, canonical) !== undefined && (await deps.runtime.fileSystem.stat(canonical)).isDirectory) {
				return canonical;
			}
		} catch {
			/* 提示路径无效时继续用其他线索 */
		}
	}
	for (const key of ['path', 'p', 'left', 'right', 'file']) {
		const value = query.get(key);
		if (!value) {
			continue;
		}
		try {
			const canonical = await deps.runtime.fileSystem.realpath(value);
			const matched = rootContaining(deps.runtime, roots, canonical);
			if (matched !== undefined) {
				return matched;
			}
		} catch {
			/* 不存在/越界时继续尝试下一个 */
		}
	}
	if (deps.realRoot && roots.includes(deps.realRoot)) {
		return deps.realRoot;
	}
	return roots[0] ?? deps.realRoot;
}

export function createRouter(deps: RouterDeps) {
	const state: MessageState = deps.state ?? { clipboard: undefined, compareRoots: {} };
	const resolveView = new ResolveView();
	const sessions = integrationSessions();
	const baseDir = join(deps.config.mediaRoot, '..', 'integrations');

	const handle = async (req: IncomingMessage, res: import('node:http').ServerResponse) => {
		try {
			const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
			const query = url.searchParams;
			const queryToken = query.get('token');

			const authError = deps.authorize
				? deps.authorize(req, url)
				: deps.enforceTokenAuth === false
					? undefined
					: authorizeRequest(deps.config.token, req.headers, queryToken);
			if (authError) {
				writeResponse(res, jsonResponse(403, { error: authError }));
				return;
			}

			const roots = await readRoots(deps);
			const realRoot = await selectRealRoot(deps, roots, query);

			const ctx: HttpContext = {
				method: req.method ?? 'GET',
				url,
				headers: req.headers,
				query,
				runtime: deps.runtime,
				config: deps.config,
				realRoot,
				roots,
			};

			if (url.pathname.startsWith('/integrations/')) {
				await sessions.dispatch(req, res, url, roots);
				return;
			}

			if (ctx.method === 'POST' && url.pathname === '/api/integrations/convert') {
				const body = await readJsonBody(req);
				if (!body || typeof body.path !== 'string') {
					writeResponse(res, jsonResponse(400, { error: '缺少 path' }));
					return;
				}
				const filePath = await resolveAllowedPath(deps.runtime, roots, body.path);
				const root = rootContaining(deps.runtime, roots, filePath)!;
				if (root === deps.fallbackRoot) {
					writeResponse(res, jsonResponse(403, { error: '演示工作区为只读' }));
					return;
				}
				const controller = new AbortController();
				res.once('close', () => controller.abort());
				try {
					const workspace = isInside(realRoot, filePath, deps.runtime.pathOps) ? realRoot : root;
					const result = await convertIntegration({ filePath, root: workspace, baseDir, ...conversionParams(body), signal: controller.signal });
					writeResponse(res, jsonResponse(200, result));
				} catch (error) {
					writeResponse(res, jsonResponse(400, { error: error instanceof Error ? error.message : String(error) }));
				}
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/api/health') {
				const usingFallbackRoot = deps.fallbackRoot !== undefined && realRoot === deps.fallbackRoot && roots.length === 1;
				writeResponse(res, jsonResponse(200, { ok: true, name: 'wispkit', roots, realRoot, usingFallbackRoot }));
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/api/storage') {
				const listing = await ctx.runtime.listStorage.execute();
				writeResponse(res, jsonResponse(200, { ok: true, devices: listing.devices }));
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/api/wispkit-view') {
				const folder = query.get('path') ?? '';
				writeResponse(res, await handleWispkitView(ctx, folder));
				return;
			}

			if (ctx.method === 'POST' && url.pathname === '/api/message') {
				const body = await readJsonBody(req);
				const response = body ? await handleMessage(ctx, body, state) : jsonResponse(400, { error: '请求体不是 JSON' });
				writeResponse(res, response);
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/api/tree') {
				const p = query.get('path');
				if (!p) {
					writeResponse(res, jsonResponse(400, { error: '缺少 path' }));
					return;
				}
				writeResponse(res, await handleTree(ctx, p));
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/api/diff') {
				const left = query.get('left');
				const right = query.get('right');
				if (!left || !right) {
					writeResponse(res, jsonResponse(400, { error: '缺少 left/right' }));
					return;
				}
				writeResponse(res, await handleDiff(ctx, left, right));
				return;
			}

			if (url.pathname === '/api/resource-tree') {
				if (ctx.method === 'GET') {
					writeResponse(res, await handleResourceTreeRead(ctx));
					return;
				}
				if (ctx.method === 'POST') {
					const body = await readJsonBody(req);
					writeResponse(res, body ? await handleResourceTreeWrite(ctx, body) : jsonResponse(400, { error: '请求体不是 JSON' }));
					return;
				}
			}

			if (ctx.method === 'GET' && url.pathname === '/file') {
				const p = query.get('path');
				if (!p) {
					writeResponse(res, jsonResponse(400, { error: '缺少 path' }));
					return;
				}
				writeResponse(res, await handleFile(ctx, p));
				return;
			}

			if (ctx.method === 'GET' && url.pathname.startsWith('/dir/')) {
				let base = query.get('p');
				let rel: string | null = query.get('r');
				if (!base || rel === null) {
					const rest = url.pathname.slice('/dir/'.length);
					const slash = rest.indexOf('/');
					try {
						if (slash > 0) {
							base = decodeURIComponent(rest.slice(0, slash));
							rel = decodeURIComponent(rest.slice(slash + 1));
						} else if (rest && rest !== '/') {
							base = decodeURIComponent(rest);
							rel = '';
						} else {
							base = null;
							rel = null;
						}
					} catch {
						base = null;
						rel = null;
					}
				}
				if (!base || rel === null) {
					writeResponse(res, jsonResponse(400, { error: '缺少目录/文件路径' }));
					return;
				}
				const joined = deps.runtime.pathOps.join(base, rel);
				writeResponse(res, await handleFile(ctx, joined));
				return;
			}

			if (ctx.method === 'GET' && url.pathname.startsWith('/assets/')) {
				const assetPath = url.pathname.slice('/assets/'.length);
				writeResponse(res, await handleAsset(ctx, assetPath));
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/view') {
				const p = query.get('path');
				if (!p) {
					writeResponse(res, jsonResponse(400, { error: '缺少 path' }));
					return;
				}
				let allowedPath: string;
				let isDirectory = false;
				try {
					allowedPath = await resolveAllowedPath(deps.runtime, roots, p);
					const stat = await deps.runtime.fileSystem.stat(allowedPath);
					isDirectory = stat.isDirectory;
				} catch (error) {
					const presented = presentError(error);
					writeResponse(res, renderViewErrorPage(ctx, presented.status, error instanceof Error ? error.message : String(error)));
					return;
				}
				const view = query.get('view') ?? deps.config.requestedView;
				const kind = resolveView.execute(view ?? undefined, allowedPath, isDirectory);
				if (kind === 'treemd' || kind === 'drawcode' || kind === 'flowscope' || kind === 'convert') {
					try {
						const root = rootContaining(deps.runtime, roots, allowedPath)!;
						const workspace = isInside(realRoot, allowedPath, deps.runtime.pathOps) ? realRoot : root;
						let route = await sessions.open({ view: kind, root: workspace, filePath: allowedPath, readOnly: root === deps.fallbackRoot, baseDir }, root);
						const theme = query.get('theme');
						if (kind === 'flowscope' && (theme === 'light' || theme === 'dark')) { route += `?theme=${theme}`; }
						const headers: Record<string, string> = { Location: prefixed(ctx, route), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
						if (queryToken === deps.config.token && queryToken && !deps.authorize) {
							headers['Set-Cookie'] = `wispkit_token=${deps.config.token}; Path=/; HttpOnly; SameSite=Strict`;
						}
						res.writeHead(303, headers).end();
					} catch (error) {
						writeResponse(res, renderViewErrorPage(ctx, 422, error instanceof Error ? error.message : String(error)));
					}
					return;
				}
				writeResponse(res, await renderViewForKind(kind, ctx, allowedPath));
				return;
			}

			if (ctx.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
				const shell = renderShellPage(ctx);
				const setCookie = `wispkit_token=${deps.config.token}; Path=/; HttpOnly; SameSite=Strict`;
				writeResponse(res, { ...shell, headers: { ...shell.headers, 'Set-Cookie': setCookie } });
				return;
			}

			if (ctx.method === 'GET' && url.pathname === '/app') {
				const shell = renderAndroidShellPage(ctx);
				const setCookie = `wispkit_token=${deps.config.token}; Path=/; HttpOnly; SameSite=Strict`;
				writeResponse(res, { ...shell, headers: { ...shell.headers, 'Set-Cookie': setCookie } });
				return;
			}

			writeResponse(res, textResponse(404, 'Not Found'));
		} catch (error) {
			if (res.headersSent) { res.destroy(); return; }
			if (error instanceof BodyTooLargeError) {
				writeResponse(res, jsonResponse(413, { error: error.message }));
				return;
			}
			if (error instanceof FileAccessError) {
				writeResponse(res, presentError(error));
				return;
			}
			writeResponse(res, presentError(error));
		}
	};
	return Object.assign(handle, { dispose: sessions.dispose });
}

function writeResponse(res: import('node:http').ServerResponse, response: HttpResponse): void {
	res.statusCode = response.status;
	for (const [key, value] of Object.entries(response.headers)) {
		res.setHeader(key, value);
	}
	if (response.stream) {
		response.stream.on('error', () => {
			res.destroy();
		});
		res.on('close', () => {
			response.stream?.destroy();
		});
		response.stream.pipe(res);
		return;
	}
	const body = Buffer.from(response.body.buffer, response.body.byteOffset, response.body.byteLength);
	res.end(body);
}
