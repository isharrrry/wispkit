import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { mimeForPath } from './file.js';
import { binaryResponse, type HttpContext, type HttpResponse } from '../types.js';

/**
 * 静态资源：从 `media/` 提供 CSS / JS bundle。路径白名单限制在 media 目录内，
 * 拒绝 `..` 穿越。鉴权在 router 层统一处理。
 */
export async function handleAsset(ctx: HttpContext, assetPath: string): Promise<HttpResponse> {
	const mediaRoot = ctx.config.mediaRoot;
	const resolved = path.resolve(mediaRoot, assetPath);
	const relative = path.relative(mediaRoot, resolved);
	if (relative.startsWith('..') || path.isAbsolute(relative)) {
		return binaryResponse(403, new TextEncoder().encode('资源路径越界'), 'text/plain; charset=utf-8');
	}
	try {
		const bytes = await fs.readFile(resolved);
		return binaryResponse(200, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), mimeForPath(resolved));
	} catch {
		return binaryResponse(404, new TextEncoder().encode('资源不存在'), 'text/plain; charset=utf-8');
	}
}
