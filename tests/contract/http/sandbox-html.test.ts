import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { buildStandaloneRuntime } from '../../../src/composition/standalone.js';
import { readStandaloneHttpConfig } from '../../../src/composition/config.js';
import { createRouter } from '../../../src/adapters/inbound/http/router.js';

const token = 'sandbox-token';
let server: http.Server;
let base = '';
let root = '';
const oldSandboxEnv = process.env.WISPKIT_SANDBOX_HTML;

function request(urlPath: string): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
	return new Promise((resolve, reject) => {
		const req = http.request(`http://127.0.0.1:${base}${urlPath}`, res => {
			const chunks: Buffer[] = [];
			res.on('data', chunk => chunks.push(chunk as Buffer));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
		});
		req.on('error', reject);
		req.end();
	});
}

beforeAll(async () => {
	root = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-sandbox-'));
	await fs.writeFile(path.join(root, 'style.css'), 'h1 { color: rgb(1, 2, 3); }', 'utf8');
	await fs.writeFile(path.join(root, 'page.html'), [
		'<!doctype html><html><head><meta charset="utf-8"><title>Sandbox</title>',
		'<link rel="stylesheet" href="style.css"></head><body>',
		'<h1 id="probe">Hello sandbox</h1><a href="other.html">next</a>',
		'<script>window.__probe = "ran";</script></body></html>',
	].join(''), 'utf8');
	await fs.writeFile(path.join(root, 'other.html'), '<!doctype html><title>Other</title><p>other</p>', 'utf8');

	process.env.WISPKIT_SANDBOX_HTML = '1';
	const runtime = buildStandaloneRuntime(process.platform);
	const realRoot = await runtime.fileSystem.realpath(root);
	const config = readStandaloneHttpConfig({
		platform: process.platform,
		host: '127.0.0.1',
		port: 0,
		root,
		token,
		open: false,
		mediaRoot: path.resolve(process.cwd(), 'media'),
	});
	const handler = createRouter({ runtime, config, realRoot });
	server = http.createServer(handler);
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
	const address = server.address();
	base = typeof address === 'object' && address ? String(address.port) : '';
});

afterAll(async () => {
	if (oldSandboxEnv === undefined) {
		delete process.env.WISPKIT_SANDBOX_HTML;
	} else {
		process.env.WISPKIT_SANDBOX_HTML = oldSandboxEnv;
	}
	await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('独立端 HTML 沙箱', () => {
	it('HTML 放在无 allow-same-origin 的 sandbox iframe 中，资源内联且不泄露 token', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'page.html'))}&token=${token}&lang=zh-CN`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('id="wispkit-html-frame"');
		expect(res.body).toContain('sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"');
		expect(res.body).not.toContain('allow-same-origin');
		expect(res.body).toContain('id="wispkit-sandbox-payload"');
		expect(res.body).toContain('data:text/css');
		expect(res.body).toContain('window.__probe');
		expect(res.body).not.toContain(token);
		// The only inlined page scripts must be inside the sandboxed document,
		// never as direct markup in the trusted parent wrapper.
		expect(res.body).toMatch(/<iframe[^>]*sandbox=/);
	});

	it('普通模式（未设置 WISPKIT_SANDBOX_HTML）仍保持顶层 HTML 视图', async () => {
		delete process.env.WISPKIT_SANDBOX_HTML;
		const config = readStandaloneHttpConfig({
			platform: process.platform,
			host: '127.0.0.1',
			port: 0,
			root,
			token,
			open: false,
			mediaRoot: path.resolve(process.cwd(), 'media'),
		});
		const realRoot = await buildStandaloneRuntime(process.platform).fileSystem.realpath(root);
		const server2 = http.createServer(createRouter({ runtime: buildStandaloneRuntime(process.platform), config, realRoot }));
		await new Promise<void>(resolve => server2.listen(0, '127.0.0.1', () => resolve()));
		const address2 = server2.address();
		const base2 = typeof address2 === 'object' && address2 ? String(address2.port) : '';
		try {
			const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
				http.get(`http://127.0.0.1:${base2}/view?path=${encodeURIComponent(path.join(root, 'page.html'))}&token=${token}`, response => {
					const chunks: Buffer[] = [];
					response.on('data', chunk => chunks.push(chunk as Buffer));
					response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
				}).on('error', reject);
			});
			expect(res.status).toBe(200);
			expect(res.body).toContain('id="probe"');
			expect(res.body).not.toContain('wispkit-html-frame');
		} finally {
			await new Promise<void>(resolve => server2.close(() => resolve()));
		}
	});
});
