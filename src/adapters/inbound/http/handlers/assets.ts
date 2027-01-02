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
		// 开发/测试可直接以 media/ 作为 mediaRoot，此时 out/web/mermaid-lib.js 尚未生成到同目录；
		// 回退到构建产物目录，避免 Mermaid 静默降级为源码块。生产包在 mediaRoot 内已有该文件，不会走这里。
		if (assetPath === 'mermaid-lib.js') {
			try {
				const fallback = path.resolve(process.cwd(), 'out', 'web', 'mermaid-lib.js');
				const bytes = await fs.readFile(fallback);
				return binaryResponse(200, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), 'text/javascript; charset=utf-8');
			} catch {
				/* 继续返回 404 */
			}
		}
		return binaryResponse(404, new TextEncoder().encode('资源不存在'), 'text/plain; charset=utf-8');
	}
}
