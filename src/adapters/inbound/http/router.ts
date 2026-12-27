import type { IncomingMessage } from 'node:http';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../application/standalone/index.js';
import { authorizeRequest } from './middleware/auth.js';
import { resolveAllowedPath } from './middleware/path-guard.js';
import { handleAsset } from './handlers/assets.js';
import { handleDiff } from './handlers/diff.js';
import { handleFile } from './handlers/file.js';
import { handleResourceTreeRead, handleResourceTreeWrite } from './handlers/resource-tree.js';
import { handleMessage, type MessageState } from './handlers/message.js';
import { handleTree } from './handlers/tree.js';
import { renderShellPage, renderViewForKind } from './handlers/view.js';
import { presentError } from './presenters.js';
import { jsonResponse, textResponse, type HttpResponse } from './types.js';
import { ResolveView } from '../../../application/standalone/index.js';
import { FileAccessError } from '../../../application/standalone/index.js';

export interface RouterDeps {
	readonly runtime: StandaloneRuntime;
	readonly config: StandaloneHttpConfig;
	readonly realRoot: string;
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

export function createRouter(deps: RouterDeps): (req: IncomingMessage, res: import('node:http').ServerResponse) => Promise<void> {
	const state: MessageState = { clipboard: undefined, compareRoots: {} };
	const resolveView = new ResolveView();

	return async (req, res) => {
		try {
			const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
			const query = url.searchParams;
			const queryToken = query.get('token');

			const authError = authorizeRequest(deps.config.token, req.headers, queryToken);
			if (authError) {
				writeResponse(res, jsonResponse(403, { error: authError }));
				return;
			}

			const ctx = {
				method: req.method ?? 'GET',
				url,
				headers: req.headers,
				query,
				runtime: deps.runtime,
				config: deps.config,
				realRoot: deps.realRoot,
			};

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

			if (ctx.method === 'GET' && url.pathname === '/dir/') {
				const base = query.get('p');
				const rel = query.get('r');
				if (!base || rel === null) {
					writeResponse(res, jsonResponse(400, { error: '缺少 p/r' }));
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
					allowedPath = await resolveAllowedPath(deps.runtime, deps.realRoot, p);
					const stat = await deps.runtime.fileSystem.stat(allowedPath);
					isDirectory = stat.isDirectory;
				} catch (error) {
					writeResponse(res, presentError(error));
					return;
				}
				const view = query.get('view') ?? deps.config.requestedView;
				const kind = resolveView.execute(view ?? undefined, allowedPath, isDirectory);
				writeResponse(res, await renderViewForKind(kind, ctx, allowedPath));
				return;
			}

			if (ctx.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
				const shell = renderShellPage(ctx);
				const setCookie = `wispkit_token=${deps.config.token}; Path=/; HttpOnly; SameSite=Strict`;
				writeResponse(res, { ...shell, headers: { ...shell.headers, 'Set-Cookie': setCookie } });
				return;
			}

			writeResponse(res, textResponse(404, 'Not Found'));
		} catch (error) {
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
}

function writeResponse(res: import('node:http').ServerResponse, response: HttpResponse): void {
	res.statusCode = response.status;
	for (const [key, value] of Object.entries(response.headers)) {
		res.setHeader(key, value);
	}
	const body = Buffer.from(response.body.buffer, response.body.byteOffset, response.body.byteLength);
	res.end(body);
}
