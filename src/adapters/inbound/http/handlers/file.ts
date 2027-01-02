import { createReadStream } from 'node:fs';
import { parseRange } from '../middleware/range.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { binaryResponse, type HttpContext, type HttpResponse } from '../types.js';

const MIME: Readonly<Record<string, string>> = {
	'.png': 'image/png',
	'.apng': 'image/apng',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.jpe': 'image/jpeg',
	'.jfif': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.bmp': 'image/bmp',
	'.ico': 'image/x-icon',
	'.svg': 'image/svg+xml',
	'.avif': 'image/avif',
	'.heic': 'image/heic',
	'.heif': 'image/heif',
	'.tif': 'image/tiff',
	'.tiff': 'image/tiff',
	'.jxl': 'image/jxl',
	'.mp4': 'video/mp4',
	'.m4v': 'video/mp4',
	'.webm': 'video/webm',
	'.ogv': 'video/ogg',
	'.mov': 'video/quicktime',
	'.mkv': 'video/x-matroska',
	'.avi': 'video/x-msvideo',
	'.wmv': 'video/x-ms-wmv',
	'.flv': 'video/x-flv',
	'.mpg': 'video/mpeg',
	'.mpeg': 'video/mpeg',
	'.m2ts': 'video/mp2t',
	'.3gp': 'video/3gpp',
	'.3g2': 'video/3gpp2',
	'.rm': 'application/vnd.rn-realmedia',
	'.rmvb': 'application/vnd.rn-realmedia-vbr',
	'.mp3': 'audio/mpeg',
	'.m4a': 'audio/mp4',
	'.wav': 'audio/wav',
	'.ogg': 'audio/ogg',
	'.flac': 'audio/flac',
	'.aac': 'audio/aac',
	'.html': 'text/html; charset=utf-8',
	'.htm': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.txt': 'text/plain; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8',
	'.markdown': 'text/markdown; charset=utf-8',
	'.xml': 'application/xml; charset=utf-8',
	'.xaml': 'application/xml; charset=utf-8',
	'.mmd': 'text/plain; charset=utf-8',
	'.mermaid': 'text/plain; charset=utf-8',
};

export function mimeForPath(filePath: string): string {
	const lower = filePath.toLowerCase();
	const dot = lower.lastIndexOf('.');
	const extension = dot >= 0 ? lower.slice(dot) : '';
	return MIME[extension] ?? 'application/octet-stream';
}

/**
 * 文件内容服务：按 Range 从磁盘流式读取（206/416），不再把整份视频读进内存。
 * 无 Range 的图片、小文件与视频也走同一条流，避免大文件占用 JS 堆。
 */
export async function handleFile(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const allowed = await resolveAllowedPath(ctx.runtime, ctx.roots, filePath);
	const mime = mimeForPath(allowed);
	const info = await ctx.runtime.fileSystem.stat(allowed);
	const size = info.size;

	const range = parseRange(ctx.headers.range, size);
	if (range.kind === 'invalid') {
		return binaryResponse(416, new Uint8Array(), mime, {
			'Content-Range': `bytes */${size}`,
			'Content-Length': '0',
		});
	}
	if (range.kind === 'range') {
		const { start, end } = range.range;
		return {
			status: 206,
			headers: {
				'Content-Type': mime,
				'Content-Range': `bytes ${start}-${end}/${size}`,
				'Accept-Ranges': 'bytes',
				'Content-Length': String(end - start + 1),
			},
			body: new Uint8Array(0),
			stream: createReadStream(allowed, { start, end }),
		};
	}
	return {
		status: 200,
		headers: {
			'Content-Type': mime,
			'Accept-Ranges': 'bytes',
			'Content-Length': String(size),
		},
		body: new Uint8Array(0),
		stream: createReadStream(allowed),
	};
}
