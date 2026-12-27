import type { IncomingHttpHeaders } from 'node:http';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../application/standalone/index.js';

export interface HttpResponse {
	readonly status: number;
	readonly headers: Readonly<Record<string, string>>;
	readonly body: Uint8Array;
}

export interface HttpContext {
	readonly method: string;
	readonly url: URL;
	readonly headers: IncomingHttpHeaders;
	readonly query: URLSearchParams;
	readonly runtime: StandaloneRuntime;
	readonly config: StandaloneHttpConfig;
	/** 已 realpath 的白名单根。 */
	readonly realRoot: string;
	/** 已解析的请求体（JSON）；非 JSON 请求为 undefined。 */
	readonly body?: unknown;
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
