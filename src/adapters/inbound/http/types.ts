import type { IncomingHttpHeaders } from 'node:http';
import type { Readable } from 'node:stream';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../application/standalone/index.js';

export interface HttpResponse {
	readonly status: number;
	readonly headers: Readonly<Record<string, string>>;
	readonly body: Uint8Array;
	/** 可选：大文件 / 视频用流式响应；存在时优先于 `body`。 */
	readonly stream?: Readable;
}

export interface HttpContext {
	readonly method: string;
	readonly url: URL;
	readonly headers: IncomingHttpHeaders;
	readonly query: URLSearchParams;
	readonly runtime: StandaloneRuntime;
	readonly config: StandaloneHttpConfig;
	/** 已 realpath 的白名单根（用于相对默认值和保留目录判断）。 */
	readonly realRoot: string;
	/** 本次请求允许访问的全部 realpath 根（独立 Web 只有一个；DSH 支持多个工作区）。 */
	readonly roots: readonly string[];
	/** 已解析的请求体（JSON）；非 JSON 请求为 undefined。 */
	readonly body?: unknown;
}

/** 当前路由前缀（无尾斜杠；独立 Web 为空串）。 */
export function basePathOf(ctx: Pick<HttpContext, 'config'>): string {
	return (ctx.config.basePath ?? '').replace(/\/+$/, '');
}

/** 把站内绝对路径加上当前 basePath。 */
export function prefixed(ctx: Pick<HttpContext, 'config'>, path: string): string {
	const base = basePathOf(ctx);
	if (!path.startsWith('/')) {
		return `${base}/${path}`;
	}
	return `${base}${path}`;
}

export type Handler = (ctx: HttpContext) => Promise<HttpResponse>;

export function textResponse(status: number, body: string, contentType = 'text/plain; charset=utf-8'): HttpResponse {
	return { status, headers: { 'Content-Type': contentType }, body: new TextEncoder().encode(body) };
}

export function htmlResponse(status: number, body: string): HttpResponse {
	return textResponse(status, body, 'text/html; charset=utf-8');
}

export function jsonResponse(status: number, value: unknown): HttpResponse {
	return {
		status,
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: new TextEncoder().encode(JSON.stringify(value)),
	};
}

export function binaryResponse(status: number, body: Uint8Array, contentType: string, extraHeaders: Readonly<Record<string, string>> = {}): HttpResponse {
	return { status, headers: { 'Content-Type': contentType, ...extraHeaders }, body };
}
