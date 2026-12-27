import { parseRange } from '../middleware/range.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { binaryResponse, type HttpContext, type HttpResponse } from '../types.js';

const MIME: Readonly<Record<string, string>> = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.jpe': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.bmp': 'image/bmp',
	'.ico': 'image/x-icon',
	'.svg': 'image/svg+xml',
	'.avif': 'image/avif',
	'.mp4': 'video/mp4',
	'.m4v': 'video/mp4',
	'.webm': 'video/webm',
	'.ogv': 'video/ogg',
	'.mov': 'video/quicktime',
	'.mkv': 'video/x-matroska',
	'.mp3': 'audio/mpeg',
	'.html': 'text/html; charset=utf-8',
	'.htm': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.txt': 'text/plain; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8',
	'.xml': 'application/xml; charset=utf-8',
};

export function mimeForPath(filePath: string): string {
	const lower = filePath.toLowerCase();
	const dot = lower.lastIndexOf('.');
	const extension = dot >= 0 ? lower.slice(dot) : '';
	return MIME[extension] ?? 'application/octet-stream';
}

/** 文件内容服务：支持视频 Range（206），越界拒绝。 */
export async function handleFile(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, filePath);
	const bytes = await ctx.runtime.fileSystem.readFile(allowed);
	const mime = mimeForPath(allowed);
	const size = bytes.length;

	const range = parseRange(ctx.headers.range, size);
	if (range.kind === 'invalid') {
		return binaryResponse(416, new Uint8Array(), mime, { 'Content-Range': `bytes */${size}` });
	}
	if (range.kind === 'range') {
		const { start, end } = range.range;
		const slice = bytes.subarray(start, end + 1);
		return binaryResponse(206, slice, mime, {
			'Content-Range': `bytes ${start}-${end}/${size}`,
			'Accept-Ranges': 'bytes',
			'Content-Length': String(slice.length),
		});
	}
	return binaryResponse(200, bytes, mime, {
		'Accept-Ranges': 'bytes',
		'Content-Length': String(size),
	});
}
