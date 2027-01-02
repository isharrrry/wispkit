import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import { spawnSync } from 'node:child_process';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createWispkitHandler, resolveAllowedRoots, dshAuthorize } from '../../../src/adapters/inbound/dsh/host/main.js';

let server: http.Server;
let base: string;
let rootA: string;
let rootB: string;
let mediaRoot: string;
let tempBase: string;

function request(
	urlPath: string,
	options: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
	return new Promise((resolve, reject) => {
		const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
		const headers: Record<string, string> = { ...(options.headers ?? {}) };
		if (payload !== undefined) {
			headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
			headers['Content-Length'] = String(Buffer.byteLength(payload));
		}
		const req = http.request(`http://127.0.0.1:${base}${urlPath}`, { method: options.method ?? 'GET', headers }, res => {
			const chunks: Buffer[] = [];
			res.on('data', chunk => chunks.push(chunk as Buffer));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
		});
		req.on('error', reject);
		if (payload !== undefined) {
			req.write(payload);
		}
		req.end();
	});
}

beforeAll(async () => {
	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-dsh-host-'));
	tempBase = tmp;
	rootA = path.join(tmp, 'ws-a');
	rootB = path.join(tmp, 'ws-b');
	await fs.mkdir(path.join(rootA, 'docs'), { recursive: true });
	await fs.mkdir(path.join(rootA, 'sub'), { recursive: true });
	await fs.mkdir(path.join(rootA, '.WispkitView', 'demo'), { recursive: true });
	await fs.mkdir(rootB, { recursive: true });
	await fs.writeFile(path.join(rootA, 'docs', 'a.md'), '# Hello\n\n![pic](pic.png)\n\n```mermaid\nflowchart LR\n  A-->B\n```\n', 'utf8');
	await fs.writeFile(path.join(rootA, 'b.mmd'), 'flowchart LR\n  A-->B\n', 'utf8');
	await fs.writeFile(path.join(rootA, 'note.txt'), 'hello multi root', 'utf8');
	await fs.writeFile(path.join(rootA, 'sub', 'child.txt'), 'child', 'utf8');
	await fs.writeFile(path.join(rootB, 'b.md'), '# B\n', 'utf8');
	await fs.writeFile(path.join(rootA, '.WispkitView', 'Wispkit.json'), JSON.stringify({ title: '演示', entry: '.WispkitView/demo/index.html', openWith: 'wispkit.html' }), 'utf8');
	await fs.writeFile(path.join(rootA, '.WispkitView', 'demo', 'index.html'), '<!doctype html><p>hi</p>', 'utf8');
	await fs.writeFile(path.join(rootA, 'page.html'), '<!doctype html><html><head><link rel="stylesheet" media="print" href="style.css"><script type="module" defer src="mod.js" data-x="1>0"></script></head><body><img src="pic.svg" srcset="pic.svg 1x"><img id="encoded" src="space%20pic.svg" alt=""><img id="lazy" data-src="lazy.svg" src="pic.svg" srcset="data:image/svg+xml;base64,PHN2Zy8+ 1x, pic.svg 2x" alt=""><a href="vscode://file/D:/x.md:7">go</a><p id="p">html</p></body></html>', 'utf8');
	await fs.writeFile(path.join(rootA, 'style.css'), 'body { color: red; background-image: url("pic(1).svg"); }', 'utf8');
	await fs.writeFile(path.join(rootA, 'pic.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>', 'utf8');
	await fs.writeFile(path.join(rootA, 'pic(1).svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', 'utf8');
	await fs.writeFile(path.join(rootA, 'space pic.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="7" height="7"/>', 'utf8');
	await fs.writeFile(path.join(rootA, 'lazy.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="6"/>', 'utf8');
	await fs.writeFile(path.join(rootA, 'mod.js'), "import { value } from './dep.js'\nwindow.__mod = value\n", 'utf8');
	await fs.writeFile(path.join(rootA, 'dep.js'), "export const value = 'module-ok'\n", 'utf8');
	mediaRoot = existsSync(path.resolve(process.cwd(), 'out', 'web')) ? path.resolve(process.cwd(), 'out', 'web') : path.resolve(process.cwd(), 'media');
	const ctx = {
		get(name: string) {
			return name === 'workspaceRegistry' ? { list: () => [{ id: 'a', path: rootA }, { id: 'b', path: rootB }] } : undefined;
		},
	};
	const handler = createWispkitHandler(ctx, { mediaRoot, demoRoot: path.resolve(process.cwd(), 'demo') });
	server = http.createServer((req, res) => { void handler(req, res); });
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
	const address = server.address();
	base = typeof address === 'object' && address ? String(address.port) : '';
});

afterAll(async () => {
	await new Promise<void>(resolve => server.close(() => resolve()));
	if (tempBase) {
		await fs.rm(tempBase, { recursive: true, force: true }).catch(() => {});
	}
});

describe('DSH Host：/wispkit 挂载与工作区根', () => {
	it('health 返回 workspaceRegistry 中的全部允许根', async () => {
		const res = await request('/wispkit/api/health');
		expect(res.status).toBe(200);
		const data = JSON.parse(res.body) as { ok: boolean; roots: string[]; usingFallbackRoot: boolean };
		expect(data.ok).toBe(true);
		expect(data.usingFallbackRoot).toBe(false);
		expect(data.roots.length).toBe(2);
		expect(data.roots).toContain(await fs.realpath(rootA));
		expect(data.roots).toContain(await fs.realpath(rootB));
		const root = await request('/wispkit');
		expect(root.status).toBe(200);
		expect(JSON.parse(root.body)).toMatchObject({ ok: true, name: 'wispkit-dsh', base: '/wispkit' });
	});

	it('没有工作区时回退 demo 根并在 health 标记 usingFallbackRoot', async () => {
		const fallbackServer = http.createServer((req, res) => {
			void createWispkitHandler({ get: () => undefined }, { mediaRoot, demoRoot: rootA })(req, res);
		});
		await new Promise<void>(resolve => fallbackServer.listen(0, '127.0.0.1', () => resolve()));
		try {
			const address = fallbackServer.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
				http.get({ host: '127.0.0.1', port, path: '/wispkit/api/health' }, response => {
					const chunks: Buffer[] = [];
					response.on('data', chunk => chunks.push(chunk as Buffer));
					response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
				}).on('error', reject);
			});
			expect(res.status).toBe(200);
			const data = JSON.parse(res.body) as { usingFallbackRoot: boolean; realRoot: string; roots: string[] };
			expect(data.usingFallbackRoot).toBe(true);
			expect(data.realRoot).toBe(await fs.realpath(rootA));
			expect(data.roots).toEqual([await fs.realpath(rootA)]);
		} finally {
			await new Promise<void>(resolve => fallbackServer.close(() => resolve()));
		}
	});

	it('resolveAllowedRoots 支持 WISPKIT_ROOTS 环境变量覆盖/追加', async () => {
		const extra = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-env-root-'));
		const roots = await resolveAllowedRoots({}, { WISPKIT_ROOTS: `${extra};${rootA}` }, path.join(process.cwd(), 'demo'));
		expect(roots).toContain(await fs.realpath(extra));
		expect(roots).toContain(await fs.realpath(rootA));
		const envRegistry = {
			list: () => [{ id: 'w-env', defaultEnvironmentId: 'env-1' }],
			environments: {
				get: (id: string) => id === 'env-1' ? { id, resources: [{ kind: 'dir', path: rootA }, { kind: 'dir', path: rootB }] } : undefined,
			},
		};
		const envRoots = await resolveAllowedRoots({ get: (name: string) => (name === 'workspaceRegistry' ? envRegistry : undefined) }, {}, path.join(process.cwd(), 'demo'));
		expect(envRoots).toContain(await fs.realpath(rootA));
		expect(envRoots).toContain(await fs.realpath(rootB));
	});

	it('多根工作区：第二个工作区的文件也能读取', async () => {
		const res = await request(`/wispkit/file?path=${encodeURIComponent(path.join(rootB, 'b.md'))}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('# B');
	});

	it('根外路径仍被拒绝', async () => {
		const outside = path.join(os.tmpdir(), `wispkit-outside-${Date.now()}.txt`);
		await fs.writeFile(outside, 'secret', 'utf8');
		const res = await request(`/wispkit/file?path=${encodeURIComponent(outside)}`);
		expect(res.status).toBe(403);
	});
});

describe('DSH Host：页面/资源前缀与桥', () => {
	it('Markdown 页面使用 /wispkit 前缀资源、注入 DSH 桥、显式主题、中文与 Mermaid', async () => {
		const res = await request(`/wispkit/view?view=markdown&path=${encodeURIComponent(path.join(rootA, 'docs', 'a.md'))}&root=${encodeURIComponent(rootA)}&theme=dark&lang=zh-cn`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('/wispkit/assets/markdown.js');
		expect(res.body).toContain('<html lang="zh-cn"');
		expect(res.body).toContain('data-theme="dark"');
		expect(res.body).toContain('<div class="mermaid"');
		expect(res.body).toContain('/wispkit/assets/mermaid-lib.js');
		expect(res.body).toContain('/wispkit/assets/markdown.css');
		expect(res.body).not.toContain('src="/assets/');
		expect(res.body).toContain('window.__wispkitBridge');
		expect(res.body).toContain('data-theme="dark"');
		// 页面内相对图片/资源仍能在 /wispkit 前缀下解析
		expect(res.body).toContain('/wispkit/file?path=');
	});

	it('静态资源在 /wispkit/assets 下可访问（含 Mermaid bundle）', async () => {
		const res = await request('/wispkit/assets/markdown.js');
		expect(res.status).toBe(200);
		expect(res.body.length).toBeGreaterThan(100);
		const mermaid = await request('/wispkit/assets/mermaid-lib.js');
		expect(mermaid.status).toBe(200);
		expect(mermaid.body.length).toBeGreaterThan(100000);
	});

	it('未知资源返回 404，非前缀路径不走 handler', async () => {
		expect((await request('/wispkit/assets/nope.js')).status).toBe(404);
		const res = await request('/wispkit/asset/nope.js');
		expect(res.status).toBe(404);
		const port = base;
		const traversal = await new Promise<number>((resolve, reject) => {
			const req = http.request({ host: '127.0.0.1', port, path: '/wispkit/../api/health' }, res2 => {
				res2.resume();
				res2.on('end', () => resolve(res2.statusCode ?? 0));
			});
			req.on('error', reject);
			req.end();
		});
		expect(traversal).toBe(404);
	});

	it('Mermaid 页面 3D 链接保留 /wispkit 前缀，未传 theme 时保留 data-theme=auto 并带系统主题媒体查询', async () => {
		const res = await request(`/wispkit/view?view=mermaid&path=${encodeURIComponent(path.join(rootA, 'b.mmd'))}&root=${encodeURIComponent(rootA)}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('/wispkit/view?path=');
		expect(res.body).toContain('/wispkit/assets/mermaid-lib.js');
		expect(res.body).toContain('data-theme="auto"');
		expect(res.body).toContain('@media (prefers-color-scheme: dark)');
		expect(res.body).toContain('html[data-theme="auto"]');
	});

	it('Graph3d 页面可渲染', async () => {
		const res = await request(`/wispkit/view?view=graph3d&path=${encodeURIComponent(path.join(rootA, 'b.mmd'))}&root=${encodeURIComponent(rootA)}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('wispkit-3d-data');
	});

	it('HTML 视图走沙箱内联模式：相对 CSS/JS/图片内联为 data URL，保留标签属性与模块语义，不注入 DSH 会话桥', async () => {
		const res = await request(`/wispkit/view?view=html&path=${encodeURIComponent(path.join(rootA, 'page.html'))}&root=${encodeURIComponent(rootA)}`);
		expect(res.status).toBe(200);
		expect(res.body).not.toContain('window.__wispkitBridge');
		expect(res.body).not.toContain('/wispkit-public/');
		expect(res.body).toContain('data-wispkit-inline-links="1"');
		expect(res.body).toContain('href="vscode://file/D:/x.md:7"');
		expect(res.body).not.toContain('command:vscode.open');
		const css = /href="data:text\/css;base64,([^"]+)"/.exec(res.body)?.[1] ?? '';
		const cssText = Buffer.from(css, 'base64').toString('utf8');
		expect(cssText).toContain('color: red');
		expect(cssText).toContain('url("data:image/svg+xml;base64,');
		expect(cssText).not.toContain('pic(1).svg');
		expect(res.body).toMatch(/<link[^>]*media="print"[^>]*href="data:text\/css;base64,/);
		expect(res.body).toContain('data:image/svg+xml;base64,');
		expect(res.body).not.toContain('href="style.css"');
		expect(res.body).not.toContain('src="pic.svg"');
		expect(res.body).not.toContain('space%20pic.svg');
		expect(res.body).toContain('data-src="lazy.svg"');
		expect(res.body).not.toContain('data-src="data:');
		expect(res.body).toContain('data:image/svg+xml;base64,PHN2Zy8+ 1x, data:image/svg+xml;base64,');
		expect((res.body.match(/data:image\/svg\+xml;base64,/g) ?? []).length).toBeGreaterThanOrEqual(3);
		const js = /<script[^>]*type="module"[^>]*defer[^>]*src="data:text\/javascript;base64,([^"]+)"/i.exec(res.body)?.[1] ?? '';
		const moduleText = Buffer.from(js, 'base64').toString('utf8');
		expect(moduleText).toContain('import { value } from \'data:text/javascript;base64,');
		expect(Buffer.from(/data:text\/javascript;base64,([A-Za-z0-9+/=]+)/.exec(moduleText)?.[1] ?? '', 'base64').toString('utf8')).toContain('module-ok');
	});
});

describe('DSH Host：消息桥、写操作与安全', () => {
	it('wispkit.requestSource 返回 Markdown 原文', async () => {
		const res = await request(`/wispkit/api/message?root=${encodeURIComponent(rootA)}`, {
			method: 'POST', body: { type: 'wispkit.requestSource', path: path.join(rootA, 'docs', 'a.md') },
		});
		expect(res.status).toBe(200);
		const data = JSON.parse(res.body) as { type: string; text: string };
		expect(data.type).toBe('wispkit.source');
		expect(data.text).toContain('# Hello');
	});

	it('wispkit.saveText 可写回文件，但拒绝保留目录', async () => {
		const target = path.join(rootA, 'note.txt');
		const ok = await request(`/wispkit/api/message?root=${encodeURIComponent(rootA)}`, {
			method: 'POST', body: { type: 'wispkit.save', path: target, text: 'updated', requestId: 'r1' },
		});
		expect(JSON.parse(ok.body)).toMatchObject({ type: 'wispkit.saveResult', ok: true });
		expect(await fs.readFile(target, 'utf8')).toBe('updated');
		const denied = await request(`/wispkit/api/message?root=${encodeURIComponent(rootA)}`, {
			method: 'POST', body: { type: 'wispkit.save', path: path.join(rootA, '.WispkitView', 'evil.txt'), text: 'x', requestId: 'r2' },
		});
		expect(JSON.parse(denied.body)).toMatchObject({ type: 'wispkit.saveResult', ok: false });
	});

	it('跨站写请求被拒绝（Origin 不同源），同源写请求通过', async () => {
		expect(dshAuthorize({ method: 'POST', headers: { host: '127.0.0.1:3080', origin: 'http://evil.example' } } as never, new URL('http://127.0.0.1:3080/'))).toBeTruthy();
		expect(dshAuthorize({ method: 'POST', headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' } } as never, new URL('http://127.0.0.1:3080/'))).toBeUndefined();
		const res = await request(`/wispkit/api/resource-tree?root=${encodeURIComponent(rootA)}`, {
			method: 'POST', headers: { Origin: 'http://evil.example' }, body: { action: 'addGroup', name: 'Bad' },
		});
		expect(res.status).toBe(403);
	});

	it('资源树持久化到 .WispkitView/resource-tree.json，并支持多根按 root 选择', async () => {
		const res = await request(`/wispkit/api/resource-tree?root=${encodeURIComponent(rootB)}`, {
			method: 'POST', body: { action: 'addGroup', name: 'B组' },
		});
		expect(res.status).toBe(200);
		expect(JSON.parse(res.body).store.roots[0].name).toBe('B组');
		const fileB = path.join(rootB, '.WispkitView', 'resource-tree.json');
		expect(JSON.parse(await fs.readFile(fileB, 'utf8')).roots[0].name).toBe('B组');
		const get = await request(`/wispkit/api/resource-tree?root=${encodeURIComponent(rootA)}`);
		expect(JSON.parse(get.body).file).toBe(path.join(await fs.realpath(rootA), '.WispkitView', 'resource-tree.json'));
		expect(JSON.parse(get.body).store.roots.some((n: { name: string }) => n.name === 'B组')).toBe(false);
	});

	it('WispkitView 清单解析返回入口文件与 openWith', async () => {
		const res = await request(`/wispkit/api/wispkit-view?path=${encodeURIComponent(rootA)}&root=${encodeURIComponent(rootA)}`);
		expect(res.status).toBe(200);
		const data = JSON.parse(res.body) as { ok: boolean; entryPath: string; openWith: string };
		expect(data.ok).toBe(true);
		expect(data.entryPath).toBe(path.join(await fs.realpath(rootA), '.WispkitView', 'demo', 'index.html'));
		expect(data.openWith).toBe('wispkit.html');
	});

	it('lnk 目标解析：根外目标被拒绝，不泄露路径', async () => {
		if (process.platform !== 'win32') {
			return;
		}
		const outside = path.join(os.tmpdir(), `wispkit-lnk-outside-${Date.now()}.txt`);
		await fs.writeFile(outside, 'secret', 'utf8');
		const lnk = path.join(rootA, 'outside-target.lnk');
		const script = `$w = New-Object -ComObject WScript.Shell; $s = $w.CreateShortcut('${lnk.replace(/'/g, "''")}'); $s.TargetPath = '${outside.replace(/'/g, "''")}'; $s.Save()`;
		const made = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: 20000, windowsHide: true });
		if (made.status !== 0 || !existsSync(lnk)) { await fs.rm(outside, { force: true }); return; }
		try {
			const res = await request(`/wispkit/api/message?root=${encodeURIComponent(rootA)}`, {
				method: 'POST', body: { type: 'wispkit.binary.openTarget', path: lnk },
			});
			expect(res.status).toBe(200);
			const data = JSON.parse(res.body) as { type: string; ok: boolean; path?: string; error?: string };
			expect(data.type).toBe('wispkit.binary.target');
			expect(data.ok).toBe(false);
			expect(data.path).toBeUndefined();
			expect(res.body).not.toContain(outside);
			expect(res.body).not.toContain(path.basename(outside));
		} finally {
			await fs.rm(outside, { force: true });
			await fs.rm(lnk, { force: true });
		}
	});
});
