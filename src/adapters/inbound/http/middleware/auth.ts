import type { IncomingHttpHeaders } from 'node:http';

const TOKEN_COOKIE = 'wispkit_token';
const TOKEN_HEADER = 'x-wispkit-token';

/** 回环主机名（不含端口）。 */
function loopbackHostname(hostHeader: string | undefined): string {
	if (!hostHeader) {
		return '';
	}
	try {
		// Host 可能带端口，用 URL 解析出 hostname；非法时回退到去端口的手工拆分。
		const parsed = new URL(`http://${hostHeader}`);
		return parsed.hostname;
	} catch {
		return hostHeader.replace(/:\d+$/, '');
	}
}

function hostIsLoopback(hostname: string): boolean {
	return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]' || hostname === '::1';
}

function originHost(origin: string | undefined): string {
	if (!origin) {
		return '';
	}
	try {
		return new URL(origin).host;
	} catch {
		return '';
	}
}

/**
 * 会话鉴权：token 必须经 cookie / header / query 之一匹配；Host 与 Origin 必须是
 * 本机回环，`Sec-Fetch-Site` 不得是 cross-site。返回 undefined 表示通过，否则是拒绝原因。
 */
export function authorizeRequest(
	token: string,
	headers: IncomingHttpHeaders,
	queryToken: string | null,
): string | undefined {
	const cookie = parseCookie(headers.cookie);
	const cookieToken = cookie[TOKEN_COOKIE];
	const headerToken = Array.isArray(headers[TOKEN_HEADER]) ? headers[TOKEN_HEADER][0] : headers[TOKEN_HEADER];
	const matches = cookieToken === token || headerToken === token || queryToken === token;
	if (!matches) {
		return '缺少或无效的会话 token';
	}

	const hostname = loopbackHostname(headers.host);
	if (!hostIsLoopback(hostname)) {
		return `非回环 Host：${headers.host ?? ''}`;
	}

	const originValue = Array.isArray(headers.origin) ? headers.origin[0] : headers.origin;
	if (originValue) {
		const expected = headers.host;
		if (originHost(originValue) !== expected) {
			return `Origin 与 Host 不一致：${originValue} vs ${expected ?? ''}`;
		}
	}

	const fetchSite = Array.isArray(headers['sec-fetch-site']) ? headers['sec-fetch-site'][0] : headers['sec-fetch-site'];
	if (fetchSite === 'cross-site') {
		return '拒绝跨站请求';
	}

	return undefined;
}

function parseCookie(cookieHeader: string | undefined): Readonly<Record<string, string>> {
	const out: Record<string, string> = {};
	if (!cookieHeader) {
		return out;
	}
	for (const part of cookieHeader.split(';')) {
		const equals = part.indexOf('=');
		if (equals < 0) {
			continue;
		}
		const key = part.slice(0, equals).trim();
		const value = part.slice(equals + 1).trim();
		if (key) {
			out[key] = value;
		}
	}
	return out;
}
