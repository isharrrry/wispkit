import { describe, expect, it } from 'vitest';
import { authorizeRequest } from '../../../../../src/adapters/inbound/http/middleware/auth.js';
import { parseRange } from '../../../../../src/adapters/inbound/http/middleware/range.js';

describe('authorizeRequest 鉴权', () => {
	const token = 'secret-token';

	it('token 经 header 通过', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080', 'x-wispkit-token': token }, null)).toBeUndefined();
	});

	it('token 经 cookie 通过', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080', cookie: `wispkit_token=${token}` }, null)).toBeUndefined();
	});

	it('token 经 query 通过', () => {
		expect(authorizeRequest(token, { host: 'localhost:8080' }, token)).toBeUndefined();
	});

	it('token 缺失拒绝', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080' }, null)).toMatch(/token/);
	});

	it('token 错误拒绝', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080', 'x-wispkit-token': 'wrong' }, null)).toMatch(/token/);
	});

	it('非回环 Host 拒绝', () => {
		expect(authorizeRequest(token, { host: 'evil.com:8080', 'x-wispkit-token': token }, null)).toMatch(/Host/);
	});

	it('Origin 与 Host 不一致拒绝', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080', origin: 'http://evil.com', 'x-wispkit-token': token }, null)).toMatch(/Origin/);
	});

	it('cross-site 拒绝', () => {
		expect(authorizeRequest(token, { host: '127.0.0.1:8080', 'sec-fetch-site': 'cross-site', 'x-wispkit-token': token }, null)).toMatch(/跨站/);
	});
});

describe('parseRange', () => {
	it('无 Range 返回 none', () => {
		expect(parseRange(undefined, 100)).toEqual({ kind: 'none' });
	});

	it('全区间', () => {
		expect(parseRange('bytes=0-99', 100)).toEqual({ kind: 'range', range: { start: 0, end: 99 } });
	});

	it('开区间到结尾', () => {
		expect(parseRange('bytes=50-', 100)).toEqual({ kind: 'range', range: { start: 50, end: 99 } });
	});

	it('后缀区间', () => {
		expect(parseRange('bytes=-20', 100)).toEqual({ kind: 'range', range: { start: 80, end: 99 } });
	});

	it('end 超界被截断', () => {
		expect(parseRange('bytes=50-999', 100)).toEqual({ kind: 'range', range: { start: 50, end: 99 } });
	});

	it('start 超界返回 invalid', () => {
		expect(parseRange('bytes=200-300', 100)).toEqual({ kind: 'invalid' });
	});

	it('非法格式返回 invalid', () => {
		expect(parseRange('bytes=abc', 100)).toEqual({ kind: 'invalid' });
		expect(parseRange('items=0-5', 100)).toEqual({ kind: 'invalid' });
	});
});
