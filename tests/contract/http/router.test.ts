import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { buildStandaloneRuntime } from '../../../src/composition/standalone.js';
import { readStandaloneHttpConfig } from '../../../src/composition/config.js';
import { createRouter } from '../../../src/adapters/inbound/http/router.js';

const token = 'contract-token';
let server: http.Server;
let base: string;
let root: string;
let outsideFile: string;

function request(urlPath: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
	return new Promise((resolve, reject) => {
		const req = http.request(`http://127.0.0.1:${base}${urlPath}`, { headers }, res => {
			const chunks: Buffer[] = [];
			res.on('data', chunk => chunks.push(chunk as Buffer));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
		});
		req.on('error', reject);
		req.end();
	});
}

beforeAll(async () => {
	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-contract-'));
	root = tmp;
	await fs.writeFile(path.join(tmp, 'a.txt'), 'hello world', 'utf8');
	await fs.writeFile(path.join(tmp, 'b.md'), '# 标题\n\n正文', 'utf8');
	await fs.writeFile(path.join(tmp, 'img.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), 'binary');
	outsideFile = path.join(os.tmpdir(), `wispkit-outside-${Date.now()}.txt`);
	await fs.writeFile(outsideFile, 'secret', 'utf8');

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
	await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('HTTP 鉴权', () => {
	it('无 token 返回 403', async () => {
		const res = await request('/');
		expect(res.status).toBe(403);
	});

	it('错误 token 返回 403', async () => {
		const res = await request('/?token=wrong');
		expect(res.status).toBe(403);
	});

	it('正确 token 返回 shell', async () => {
		const res = await request(`/?token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('Wispkit');
	});
});

describe('转换工作台', () => {
	it('按会话隔离，保留服务前缀之外的认证检查', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'b.md'))}&view=convert&token=${token}`);
		expect(res.status).toBe(303);
		const url = res.headers.location!;
		expect(url).toMatch(/^\/integrations\/[a-f0-9]{48}\/$/);
		expect((await request(url)).status).toBe(403);
		const page = await request(url, { 'x-wispkit-token': token });
		expect(page.body).toContain('md2docx');
		expect(page.body).not.toContain('value="docx2md"');
	});
	it('不允许对非 TreeMD 文件启动树形编辑会话', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'b.md'))}&view=treemd&token=${token}`);
		expect(res.status).toBe(422);
	});
});

describe('路径白名单', () => {
	it('根内文件可读', async () => {
		const res = await request(`/file?path=${encodeURIComponent(path.join(root, 'a.txt'))}&token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toBe('hello world');
	});

	it('根外文件拒绝 403', async () => {
		const res = await request(`/file?path=${encodeURIComponent(outsideFile)}&token=${token}`);
		expect(res.status).toBe(403);
	});
});

describe('Range 流', () => {
	it('视频/图片支持 206 分段', async () => {
		const res = await request(`/file?path=${encodeURIComponent(path.join(root, 'img.png'))}&token=${token}`, { Range: 'bytes=0-3' });
		expect(res.status).toBe(206);
		expect(res.headers['content-range']).toContain('bytes 0-3/11');
	});

	it('非法 Range 返回 416', async () => {
		const res = await request(`/file?path=${encodeURIComponent(path.join(root, 'img.png'))}&token=${token}`, { Range: 'bytes=999-1000' });
		expect(res.status).toBe(416);
	});
});

describe('视图路由', () => {
	it('Markdown 渲染出正文', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'b.md'))}&token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('标题');
	});

	it('只读文本视图', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'a.txt'))}&token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('hello world');
	});

	it('未知视图回退只读', async () => {
		const res = await request(`/view?path=${encodeURIComponent(path.join(root, 'a.txt'))}&view=bogus&token=${token}`);
		expect(res.status).toBe(200);
	});
});

describe('目录列举', () => {
	it('/api/tree 返回条目', async () => {
		const res = await request(`/api/tree?path=${encodeURIComponent(root)}&token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('a.txt');
	});
});

describe('文件 diff', () => {
	it('/api/diff 返回 unified diff', async () => {
		await fs.writeFile(path.join(root, 'left.txt'), 'a\nb\nc', 'utf8');
		await fs.writeFile(path.join(root, 'right.txt'), 'a\nB\nc', 'utf8');
		const res = await request(`/api/diff?left=${encodeURIComponent(path.join(root, 'left.txt'))}&right=${encodeURIComponent(path.join(root, 'right.txt'))}&token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('diff');
		expect(res.body).toContain('b');
	});
});

describe('资源树', () => {
	async function post(body: Record<string, unknown>): Promise<{ status: number; body: string }> {
		return new Promise((resolve, reject) => {
			const payload = JSON.stringify(body);
			const req = http.request(`http://127.0.0.1:${base}/api/resource-tree?token=${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, res => {
				const chunks: Buffer[] = [];
				res.on('data', c => chunks.push(c as Buffer));
				res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
			});
			req.on('error', reject);
			req.write(payload);
			req.end();
		});
	}

	it('GET 初始为空 roots 并返回共享存储路径 .WispkitView/resource-tree.json', async () => {
		const res = await request(`/api/resource-tree?token=${token}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('roots');
		expect(JSON.parse(res.body).file.replace(/\\/g, '/')).toContain('/.WispkitView/resource-tree.json');
	});

	it('/api/health 返回允许根', async () => {
		const res = await request(`/api/health?token=${token}`);
		expect(res.status).toBe(200);
		expect(JSON.parse(res.body)).toMatchObject({ ok: true });
		expect(Array.isArray(JSON.parse(res.body).roots)).toBe(true);
	});

	it('完整 CRUD：addGroup → rename → remove', async () => {
		expect((await post({ action: 'addGroup', name: '测试组' })).status).toBe(200);
		let get = await request(`/api/resource-tree?token=${token}`);
		expect(get.body).toContain('测试组');
		expect((await post({ action: 'rename', id: extractId(get.body), name: '改名组' })).status).toBe(200);
		get = await request(`/api/resource-tree?token=${token}`);
		expect(get.body).toContain('改名组');
		const id = extractId(get.body);
		expect((await post({ action: 'remove', id })).status).toBe(200);
	});

	it('导入导出往返', async () => {
		await post({ action: 'addGroup', name: '源组' });
		const exported = await post({ action: 'export' });
		expect(exported.status).toBe(200);
		expect(exported.body).toContain('源组');
		const imported = await post({ action: 'import', text: JSON.stringify({ version: 1, roots: [{ type: 'group', id: 'g-x', name: '导入组', children: [] }] }), mode: 'replace' });
		expect(imported.status).toBe(200);
		const get = await request(`/api/resource-tree?token=${token}`);
		expect(get.body).toContain('导入组');
	});

	it('非法 JSON 导入被拒绝', async () => {
		const imported = await post({ action: 'import', text: 'not-json', mode: 'replace' });
		expect(imported.status).toBe(400);
	});

	it('root 可以指向允许根内的子目录：资源树按工作区子目录持久化（Android 工作区副本 / 原路径工作区）', async () => {
		const sub = path.join(root, 'workspace-copy');
		await fs.mkdir(sub, { recursive: true });
		const realSub = await fs.realpath(sub);
		const q = encodeURIComponent(sub);
		const postRes = await fetch(`http://127.0.0.1:${base}/api/resource-tree?token=${token}&root=${q}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'addGroup', name: '子目录组' }),
		});
		expect(postRes.status).toBe(200);
		const getRes = await fetch(`http://127.0.0.1:${base}/api/resource-tree?token=${token}&root=${q}`);
		expect(getRes.status).toBe(200);
		const data = await getRes.json() as { store: { roots: Array<{ name: string }> }; file: string };
		expect(data.store.roots.some(node => node.name === '子目录组')).toBe(true);
		expect(path.resolve(data.file)).toBe(path.join(realSub, '.WispkitView', 'resource-tree.json'));
		expect(JSON.parse(await fs.readFile(path.join(realSub, '.WispkitView', 'resource-tree.json'), 'utf8')).roots[0].name).toBe('子目录组');

		// 根级资源树不受子目录工作区影响
		const rootData = await (await fetch(`http://127.0.0.1:${base}/api/resource-tree?token=${token}`)).json() as { store: { roots: Array<{ name: string }> } };
		expect(rootData.store.roots.some(node => node.name === '子目录组')).toBe(false);

		// 允许根外的 root 提示被忽略，回退到默认根
		const outsideData = await (await fetch(`http://127.0.0.1:${base}/api/resource-tree?token=${token}&root=${encodeURIComponent(outsideFile)}`)).json() as { file: string };
		expect(path.resolve(outsideData.file)).not.toContain('workspace-copy');
	});
});

function extractId(body: string): string {
	const match = /"id":"([^"]+)"/.exec(body);
	return match?.[1] ?? '';
}
