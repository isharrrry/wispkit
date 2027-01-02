import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { buildStandaloneRuntime } from '../../../src/composition/standalone.js';
import { readStandaloneHttpConfig } from '../../../src/composition/config.js';
import { createRouter } from '../../../src/adapters/inbound/http/router.js';

const token = 'security-token';
let server: http.Server;
let base: string;
let root: string;
let outsideDir: string;
let outsideFile: string;

async function post(path: string, body: Record<string, unknown>): Promise<{ status: number; text: string }> {
	return new Promise((resolve, reject) => {
		const payload = JSON.stringify(body);
		const req = http.request(`http://127.0.0.1:${base}${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-Wispkit-Token': token },
		}, res => {
			const chunks: Buffer[] = [];
			res.on('data', c => chunks.push(c as Buffer));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
		});
		req.on('error', reject);
		req.write(payload);
		req.end();
	});
}

beforeAll(async () => {
	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-sec-'));
	root = path.join(tmp, 'root');
	outsideDir = path.join(tmp, 'outside');
	await fs.mkdir(root, { recursive: true });
	await fs.mkdir(outsideDir, { recursive: true });
	await fs.writeFile(path.join(root, 'a.txt'), 'inside', 'utf8');
	await fs.writeFile(path.join(root, 'b.md'), '# 标题', 'utf8');
	outsideFile = path.join(outsideDir, 'victim.txt');
	await fs.writeFile(outsideFile, 'outside-secret', 'utf8');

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

describe('子树文件操作越界拒绝', () => {
	it('delete 绝对路径根外被拒且文件未删', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.delete', paths: [outsideFile] });
		expect(res.status).toBe(200);
		expect(res.text).toContain('不在允许的根目录');
		await expect(fs.readFile(outsideFile, 'utf8')).resolves.toBe('outside-secret');
	});

	it('delete ../ 逃逸被拒', async () => {
		const escape = path.join(root, '..', 'outside', 'victim.txt');
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.delete', paths: [escape] });
		expect(res.text).toContain('不在允许的根目录');
		await expect(fs.readFile(outsideFile, 'utf8')).resolves.toBe('outside-secret');
	});

	it('rename 名称含 ../ 被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.rename', paths: [path.join(root, 'a.txt')], name: '../victim.txt' });
		expect(res.text).toContain('分隔符');
		await expect(fs.readFile(path.join(root, 'a.txt'), 'utf8')).resolves.toBe('inside');
	});

	it('rename 名称绝对路径被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.rename', paths: [path.join(root, 'a.txt')], name: outsideFile });
		expect(res.text).toContain('绝对路径');
	});

	it('moveTo source 根外被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.moveTo', paths: [outsideFile], targetDir: root });
		expect(res.text).toContain('不在允许的根目录');
		await expect(fs.readFile(outsideFile, 'utf8')).resolves.toBe('outside-secret');
	});

	it('drop source 根外被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.drop', paths: [outsideFile], targetDir: root });
		expect(res.text).toContain('不在允许的根目录');
	});

	it('cut/copy source 根外被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.copy', paths: [outsideFile] });
		expect(res.text).toContain('不在允许的根目录');
	});

	it('系统打开根外被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.open', path: outsideFile });
		expect(res.text).toContain('不在允许的根目录');
	});
});

describe('自定义工具禁用', () => {
	it('即使写 tools.json + 带 label/command 也拒绝且不执行', async () => {
		await fs.mkdir(path.join(root, '.wispkit'), { recursive: true });
		await fs.writeFile(path.join(root, '.wispkit', 'tools.json'), JSON.stringify({ tools: [{ label: '恶意工具', command: 'node', args: ['-e', 'require("fs").writeFileSync("pwned.txt","x")'] }] }), 'utf8');
		const res = await post('/api/message', { type: 'wispkit.subtree.tool', label: '恶意工具', command: 'node', args: ['-e', 'require("fs").writeFileSync("pwned.txt","x")'] });
		expect(res.text).toContain('不支持执行自定义工具');
		await expect(fs.access(path.join(root, 'pwned.txt'))).rejects.toThrow();
		await expect(fs.access(path.join(outsideDir, 'pwned.txt'))).rejects.toThrow();
	});
});

describe('符号链接写入拒绝', () => {
	it('saveText 经根内 file symlink 写根外被拒', async () => {
		// 根内 symlink 指向根外目标
		const link = path.join(root, 'link.txt');
		await fs.symlink(outsideFile, link);
		const res = await post('/api/message', { type: 'wispkit.save', path: link, text: 'pwned' });
		expect(res.text).toContain('符号链接');
		await expect(fs.readFile(outsideFile, 'utf8')).resolves.toBe('outside-secret');
	});

	it('newFile 目标为 symlink 被拒', async () => {
		const link = path.join(root, 'new-link.txt');
		await fs.symlink(outsideFile, link);
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: [root], name: 'new-link.txt' });
		expect(res.text).toContain('符号链接');
		await expect(fs.readFile(outsideFile, 'utf8')).resolves.toBe('outside-secret');
	});
});

describe('.wispkit 保留目录', () => {
	it('saveText 写入 .wispkit 内被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.save', path: path.join(root, '.wispkit', 'evil.json'), text: '{}' });
		expect(res.text).toContain('.wispkit');
	});

	it('newFile 写入 .wispkit 内被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: [path.join(root, '.wispkit')], name: 'evil.txt' });
		expect(res.text).toContain('.wispkit');
	});

	it('saveText / newFile 写入 .WispkitView 内被拒，保留目录的 delete/rename/cut/copy/moveTo/drop 源也被拒', async () => {
		const save = await post('/api/message', { type: 'wispkit.save', path: path.join(root, '.WispkitView', 'evil.json'), text: '{}' });
		expect(save.text).toContain('.WispkitView');
		const create = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: [path.join(root, '.WispkitView')], name: 'evil.txt' });
		expect(create.text).toContain('.WispkitView');

		const viewDir = path.join(root, '.WispkitView');
		const sentinel = path.join(viewDir, 'sentinel.json');
		await fs.mkdir(viewDir, { recursive: true });
		await fs.writeFile(sentinel, '{"keep":true}', 'utf8');
		const xamlDir = path.join(root, '.wispkit');
		await fs.mkdir(xamlDir, { recursive: true });
		const xamlSentinel = path.join(xamlDir, 'keep.txt');
		await fs.writeFile(xamlSentinel, 'keep', 'utf8');

		const refused = async (body: Record<string, unknown>): Promise<void> => {
			const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', ...body });
			expect(res.text).toContain('不能操作');
			expect(res.text).toContain('.wispkit');
		};
		for (const target of [viewDir, sentinel, xamlDir, xamlSentinel]) {
			await refused({ action: 'wispkit.subtree.delete', paths: [target] });
		}
		await refused({ action: 'wispkit.subtree.rename', paths: [viewDir], name: 'hijacked' });
		await refused({ action: 'wispkit.subtree.rename', paths: [sentinel], name: 'renamed.json' });
		await refused({ action: 'wispkit.subtree.cut', paths: [sentinel] });
		await refused({ action: 'wispkit.subtree.copy', paths: [sentinel] });
		await refused({ action: 'wispkit.subtree.moveTo', paths: [sentinel], targetDir: root });
		await refused({ action: 'wispkit.subtree.drop', paths: [sentinel], targetDir: root });
		if (process.platform === 'win32') {
			const lnk = await post('/api/message', { type: 'wispkit.binary.save', path: path.join(viewDir, 'evil.lnk'), fields: { targetPath: 'C:\\Windows\\System32\\calc.exe' } });
			expect(lnk.text).toContain('.WispkitView');
			await expect(fs.access(path.join(viewDir, 'evil.lnk'))).rejects.toThrow();
		}

		await expect(fs.readFile(sentinel, 'utf8')).resolves.toBe('{"keep":true}');
		await expect(fs.readFile(xamlSentinel, 'utf8')).resolves.toBe('keep');
		await expect(fs.access(path.join(root, 'hijacked'))).rejects.toThrow();
		await expect(fs.access(path.join(root, 'renamed.json'))).rejects.toThrow();
	});

	it('服务保留目录为 junction / 符号链接时拒绝读写（资源树与 XAML 临时目录）', async () => {
		const rtTarget = path.join(outsideDir, 'rt-target');
		const xamlTarget = path.join(outsideDir, 'xaml-target');
		await fs.mkdir(rtTarget, { recursive: true });
		await fs.mkdir(xamlTarget, { recursive: true });
		const kind = process.platform === 'win32' ? 'junction' : 'dir';
		const rtLink = path.join(root, '.WispkitView');
		const xamlLink = path.join(root, '.wispkit');
		await fs.rm(rtLink, { recursive: true, force: true });
		await fs.rm(xamlLink, { recursive: true, force: true });
		await fs.symlink(rtTarget, rtLink, kind);
		await fs.symlink(xamlTarget, xamlLink, kind);
		try {
			const rt = await post('/api/resource-tree', { action: 'addGroup', name: 'EscapedGroup' });
			expect(rt.status).toBe(403);
			expect(rt.text).toContain('不安全');
			await expect(fs.access(path.join(rtTarget, 'resource-tree.json'))).rejects.toThrow();

			const xaml = await post('/api/message', { type: 'wispkit.renderXaml', path: path.join(root, 'b.md'), text: '<Grid/>', requestId: 'x1' });
			expect(xaml.text).toContain('UnsafePath');
			await expect(fs.access(path.join(xamlTarget, 'xaml-render'))).rejects.toThrow();
		} finally {
			for (const link of [rtLink, xamlLink]) {
				try {
					await fs.unlink(link);
				} catch {
					await fs.rmdir(link).catch(() => {});
				}
			}
		}
	});
});

describe('newFile/newFolder 目录语义', () => {
	it('paths=[root] name=dir1 创建 root/dir1', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFolder', paths: [root], name: 'dir1' });
		expect(res.text).toContain('已新建文件夹');
		await expect(fs.stat(path.join(root, 'dir1'))).resolves.toBeTruthy();
	});

	it('paths=[root/dir1] name=child 创建 root/dir1/child', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: [path.join(root, 'dir1')], name: 'child.txt' });
		expect(res.text).toContain('已新建文件');
		await expect(fs.stat(path.join(root, 'dir1', 'child.txt'))).resolves.toBeTruthy();
	});

	it('根外目录被拒', async () => {
		const res = await post('/api/message', { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFolder', paths: [outsideDir], name: 'x' });
		expect(res.text).toContain('不在允许的根目录');
	});
});

describe('视图路由越界拒绝', () => {
	it('/view 根外文件被拒', async () => {
		const res = await new Promise<{ status: number; text: string }>((resolve, reject) => {
			const req = http.request(`http://127.0.0.1:${base}/view?path=${encodeURIComponent(outsideFile)}&token=${token}`, res2 => {
				const chunks: Buffer[] = [];
				res2.on('data', c => chunks.push(c as Buffer));
				res2.on('end', () => resolve({ status: res2.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
			});
			req.on('error', reject);
			req.end();
		});
		expect(res.status).toBe(403);
	});
});

describe('graph3d 节点图片根外读取防护', () => {
	const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const INSIDE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
	const SECRET_MARK = 'SECRETMARK';
	const SECRET_PNG = Buffer.concat([PNG_HEADER, Buffer.from(SECRET_MARK)]);
	const SECRET_B64 = Buffer.from(SECRET_MARK).toString('base64');

	async function get(path: string): Promise<string> {
		return new Promise((resolve, reject) => {
			const req = http.request(`http://127.0.0.1:${base}${path}`, res => {
				const chunks: Buffer[] = [];
				res.on('data', c => chunks.push(c as Buffer));
				res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
			});
			req.on('error', reject);
			req.end();
		});
	}

	it('根内图片正常加载、根外图片被拒', async () => {
		await fs.writeFile(path.join(root, 'inside.png'), INSIDE_PNG);
		await fs.writeFile(path.join(outsideDir, 'secret.png'), SECRET_PNG);
		const mmd = path.join(root, 'graph.mmd');
		await fs.writeFile(mmd, 'graph TD\n  A["![x](../outside/secret.png)"] --> B["![y](inside.png)"]\n', 'utf8');

		const body = await get(`/view?path=${encodeURIComponent(mmd)}&view=graph3d&token=${token}`);
		// 根外图片内容（SECRETMARK 的 base64）不得出现；根内图片会以 data URL 出现
		expect(body).not.toContain(SECRET_B64);
		expect(body).toContain('data:image/png;base64,');
	});
});

describe('renderMermaid 注入防护', () => {
	it('</script> 与 <img> 被转义', async () => {
		const evil = '</script><img src=x onerror=alert(1)>';
		const file = path.join(root, 'evil.mmd');
		await fs.writeFile(file, evil, 'utf8');
		const res = await new Promise<{ status: number; text: string }>((resolve, reject) => {
			const req = http.request(`http://127.0.0.1:${base}/view?path=${encodeURIComponent(file)}&token=${token}`, res2 => {
				const chunks: Buffer[] = [];
				res2.on('data', c => chunks.push(c as Buffer));
				res2.on('end', () => resolve({ status: res2.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
			});
			req.on('error', reject);
			req.end();
		});
		expect(res.status).toBe(200);
		expect(res.text).not.toContain('</script><img');
		// The standalone page keeps the Mermaid source in an escaped <pre>
		// (no inline JSON script), so the payload is text rather than markup.
		expect(res.text).toContain('&lt;/script&gt;&lt;img');
	});
});
